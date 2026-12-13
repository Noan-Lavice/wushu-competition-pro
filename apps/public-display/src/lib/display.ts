'use client';

import { DISPLAY_TOKEN_HEADER, REALTIME_EVENTS, REALTIME_NAMESPACE } from '@wcp/shared';
import type { DisplayMode, DisplayRevokedPayload, DisplayViewDto, TimeSyncResponse } from '@wcp/types';
import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const STORAGE_KEY = 'wcp-display-token';

/**
 * Jeton de l'écran : pris dans l'adresse (?t=…) puis gardé sur l'appareil,
 * pour qu'un rechargement ou un redémarrage du téléviseur suffise. Le jeton
 * est retiré de l'adresse affichée.
 */
export function readToken(): string | null {
  const url = new URL(window.location.href);
  const fromUrl = url.searchParams.get('t');
  if (fromUrl) {
    try {
      localStorage.setItem(STORAGE_KEY, fromUrl);
    } catch {
      // Stockage indisponible (navigation privée) : le lien reste nécessaire.
      return fromUrl;
    }
    url.searchParams.delete('t');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    return fromUrl;
  }
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function forgetToken(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // rien à faire
  }
}

function origin(): string {
  const devPort = process.env.NEXT_PUBLIC_DEV_API_PORT;
  return devPort ? `${window.location.protocol}//${window.location.hostname}:${devPort}` : window.location.origin;
}

/** Événements qui doivent faire relire la vue, selon le contenu de l'écran. */
export function eventsFor(mode: DisplayMode | null): string[] {
  const always = [REALTIME_EVENTS.DISPLAY_CHANGED, REALTIME_EVENTS.ARENAS_CHANGED];
  if (mode === 'SANDA') return [...always, REALTIME_EVENTS.ARENA_CHANGED];
  if (mode === 'TAOLU') return [...always, REALTIME_EVENTS.ARENA_CHANGED, REALTIME_EVENTS.PERFORMANCES_CHANGED];
  return [...always, REALTIME_EVENTS.MATCHES_CHANGED, REALTIME_EVENTS.PERFORMANCES_CHANGED];
}

/** Délai de regroupement des relectures : court sur une aire, plus long pour l'écran général. */
export function refreshDelay(mode: DisplayMode | null): number {
  return mode === 'GENERAL' ? 1000 : 150;
}

export type DisplayState =
  | { status: 'no-token' }
  | { status: 'loading' }
  | { status: 'revoked'; message: string }
  | { status: 'paused'; message: string }
  | { status: 'ready'; view: DisplayViewDto; connected: boolean; offsetMs: number; updatedAt: number; error: string | null };

/** Nouvel essai d'un écran désactivé, en attendant sa réactivation. */
const PAUSED_RETRY_MS = 10_000;
const PAUSED_MESSAGE = 'Écran désactivé par l’organisation. Il reprendra tout seul dès sa réactivation.';

/**
 * Vue d'un écran public : lecture initiale, connexion temps réel avec le
 * jeton de l'écran, relecture à chaque changement signalé (et toutes les
 * 30 s par sécurité), synchronisation de l'horloge sur celle du serveur.
 * Un lien remplacé ou supprimé est oublié ; un écran simplement désactivé
 * garde son lien et reprend seul quand l'organisation le réactive.
 */
export function useDisplay(): DisplayState {
  const [state, setState] = useState<DisplayState>({ status: 'loading' });
  const modeRef = useRef<DisplayMode | null>(null);

  useEffect(() => {
    const token = readToken();
    if (!token) {
      setState({ status: 'no-token' });
      return;
    }
    let stopped = false;
    let offsetMs = 0;
    let connected = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;
    let again = false;
    let subscribed: string[] = [];

    let paused = false;
    let pausedRetry: ReturnType<typeof setInterval> | null = null;

    const revoke = (message: string) => {
      stopped = true;
      forgetToken();
      if (pausedRetry) clearInterval(pausedRetry);
      socket.close();
      setState({ status: 'revoked', message });
    };

    const pause = (message: string) => {
      paused = true;
      socket.disconnect();
      setState({ status: 'paused', message });
      pausedRetry ??= setInterval(() => void load(), PAUSED_RETRY_MS);
    };

    const resume = () => {
      if (!paused) return;
      paused = false;
      if (pausedRetry) clearInterval(pausedRetry);
      pausedRetry = null;
      if (!socket.connected) socket.connect();
    };

    const load = async () => {
      if (stopped) return;
      if (inFlight) {
        again = true;
        return;
      }
      inFlight = true;
      try {
        const res = await fetch(`${origin()}/api/display/view`, { headers: { [DISPLAY_TOKEN_HEADER]: token }, cache: 'no-store' });
        if (res.status === 401) return revoke('Ce lien d’écran n’est plus valable (remplacé ou supprimé). Demandez le nouveau lien à l’organisation.');
        if (res.status === 403) return pause(PAUSED_MESSAGE);
        if (!res.ok) throw new Error(`Erreur ${res.status}`);
        const view = (await res.json()) as DisplayViewDto;
        if (stopped) return;
        resume();
        modeRef.current = view.display.mode;
        resubscribe();
        setState({ status: 'ready', view, connected, offsetMs, updatedAt: Date.now(), error: null });
      } catch (error) {
        setState((s) => (s.status === 'ready' ? { ...s, error: error instanceof Error ? error.message : 'Serveur injoignable' } : s));
      } finally {
        inFlight = false;
        if (again) {
          again = false;
          void load();
        }
      }
    };

    const schedule = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void load();
      }, refreshDelay(modeRef.current));
    };

    const socket = io(`${origin()}${REALTIME_NAMESPACE}`, { transports: ['websocket', 'polling'], auth: { displayToken: token } });

    const resubscribe = () => {
      const wanted = eventsFor(modeRef.current);
      for (const event of subscribed.filter((e) => !wanted.includes(e))) socket.off(event, schedule);
      for (const event of wanted.filter((e) => !subscribed.includes(e))) socket.on(event, schedule);
      subscribed = wanted;
    };

    const syncClock = async () => {
      try {
        const clientSentAt = Date.now();
        const r = (await socket.timeout(5000).emitWithAck(REALTIME_EVENTS.TIME_SYNC, { clientSentAt })) as TimeSyncResponse;
        const clientReceivedAt = Date.now();
        offsetMs = Math.round((r.serverReceivedAt - clientSentAt + (r.serverSentAt - clientReceivedAt)) / 2);
        setState((s) => (s.status === 'ready' ? { ...s, offsetMs } : s));
      } catch {
        // Mesure manquée : on garde la précédente.
      }
    };

    socket.on('connect', () => {
      connected = true;
      setState((s) => (s.status === 'ready' ? { ...s, connected: true } : s));
      void syncClock();
      // Rattrape ce qui a changé pendant une coupure.
      void load();
    });
    socket.on('disconnect', () => {
      connected = false;
      setState((s) => (s.status === 'ready' ? { ...s, connected: false } : s));
    });
    socket.on('connect_error', (error) => {
      if (error.message === 'DISPLAY_UNAUTHORIZED') revoke('Ce lien d’écran n’est plus valable. Demandez le nouveau lien à l’organisation.');
      if (error.message === 'DISPLAY_INACTIVE') pause(PAUSED_MESSAGE);
    });
    socket.on(REALTIME_EVENTS.DISPLAY_REVOKED, (payload: Partial<DisplayRevokedPayload> | undefined) => {
      if (payload?.code === 'DEACTIVATED') pause(PAUSED_MESSAGE);
      else revoke(payload?.reason ?? 'Ce lien d’écran n’est plus valable.');
    });

    void load();
    const poll = setInterval(() => void load(), 30_000);
    const clockSync = setInterval(() => void syncClock(), 60_000);

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      clearInterval(poll);
      clearInterval(clockSync);
      if (pausedRetry) clearInterval(pausedRetry);
      socket.close();
    };
  }, []);

  return state;
}

/** Heure du serveur estimée, rafraîchie régulièrement. */
export function useServerNow(offsetMs: number, intervalMs = 200): number {
  const [now, setNow] = useState(() => Date.now() + offsetMs);
  useEffect(() => {
    setNow(Date.now() + offsetMs);
    const timer = setInterval(() => setNow(Date.now() + offsetMs), intervalMs);
    return () => clearInterval(timer);
  }, [offsetMs, intervalMs]);
  return now;
}

/** « 9.15 » → « 9,15 » ; avec `decimals`, complète : (« 9 », 2) → « 9,00 ». */
export function frenchNumber(value: string | null | undefined, decimals?: number | null): string {
  if (!value) return '—';
  const negative = value.startsWith('-');
  const [int = '0', frac = ''] = (negative ? value.slice(1) : value).split('.');
  const digits = decimals === undefined || decimals === null ? frac : frac.padEnd(decimals, '0');
  return `${negative ? '-' : ''}${int}${digits ? `,${digits}` : ''}`;
}
