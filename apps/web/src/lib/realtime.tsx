'use client';

import { REALTIME_EVENTS, REALTIME_NAMESPACE } from '@wcp/shared';
import type { TimeSyncResponse } from '@wcp/types';
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { toast } from 'sonner';

export interface RealtimeStatus {
  connected: boolean;
  /** Décalage estimé entre l'horloge du serveur et celle de cet appareil (ms, serveur − appareil). */
  clockOffsetMs: number | null;
  roundTripMs: number | null;
}

interface RealtimeContextValue {
  socket: Socket | null;
  status: RealtimeStatus;
}

const RealtimeContext = createContext<RealtimeContextValue>({
  socket: null,
  status: { connected: false, clockOffsetMs: null, roundTripMs: null },
});

/**
 * En production, le temps réel est servi par la même origine que l'interface.
 * En développement, l'interface (port 3000) se connecte au serveur (port 4000).
 */
function realtimeUrl(): string {
  const devPort = process.env.NEXT_PUBLIC_DEV_API_PORT;
  const origin = devPort
    ? `${window.location.protocol}//${window.location.hostname}:${devPort}`
    : window.location.origin;
  return `${origin}${REALTIME_NAMESPACE}`;
}

async function measureClock(socket: Socket): Promise<{ offset: number; rtt: number }> {
  const clientSentAt = Date.now();
  const response = (await socket.timeout(5000).emitWithAck(REALTIME_EVENTS.TIME_SYNC, { clientSentAt })) as TimeSyncResponse;
  const clientReceivedAt = Date.now();
  const rtt = clientReceivedAt - clientSentAt - (response.serverSentAt - response.serverReceivedAt);
  const offset = (response.serverReceivedAt - clientSentAt + (response.serverSentAt - clientReceivedAt)) / 2;
  return { offset: Math.round(offset), rtt: Math.max(0, Math.round(rtt)) };
}

/**
 * Une seule connexion temps réel par onglet, partagée par tous les écrans :
 * état de connexion, mesure du décalage d'horloge, abonnements aux salons.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [status, setStatus] = useState<RealtimeStatus>({ connected: false, clockOffsetMs: null, roundTripMs: null });

  useEffect(() => {
    const s = io(realtimeUrl(), { transports: ['websocket', 'polling'], withCredentials: true });
    let timer: ReturnType<typeof setInterval> | undefined;

    const sync = async () => {
      try {
        const { offset, rtt } = await measureClock(s);
        setStatus({ connected: true, clockOffsetMs: offset, roundTripMs: rtt });
      } catch {
        // Mesure manquée : on garde la précédente.
      }
    };

    s.on('connect', () => {
      setStatus((st) => ({ ...st, connected: true }));
      void sync();
      if (timer) clearInterval(timer);
      timer = setInterval(sync, 30_000);
    });
    s.on('disconnect', () => {
      setStatus((st) => ({ ...st, connected: false }));
      if (timer) clearInterval(timer);
    });
    s.on(REALTIME_EVENTS.SESSION_REVOKED, () => {
      toast.error('Votre session a été fermée. Reconnectez-vous.');
      setTimeout(() => window.location.assign('/login/'), 1200);
    });
    setSocket(s);

    return () => {
      if (timer) clearInterval(timer);
      s.close();
      setSocket(null);
    };
  }, []);

  return <RealtimeContext.Provider value={{ socket, status }}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeStatus {
  return useContext(RealtimeContext).status;
}

export function useRealtimeSocket(): Socket | null {
  return useContext(RealtimeContext).socket;
}

/**
 * Rejoint un salon tant que le composant est affiché, et le rejoint à nouveau
 * après chaque reconnexion (le serveur oublie les salons d'une connexion perdue).
 * `onJoined` est appelé après chaque entrée acceptée : l'écran recharge alors
 * l'état, pour rattraper ce qui a changé pendant la coupure.
 */
export function useRealtimeRoom(
  joinEvent: string,
  leaveEvent: string,
  payload: Record<string, string> | null,
  onJoined?: () => void,
): { joined: boolean; error: string | null } {
  const socket = useRealtimeSocket();
  const [state, setState] = useState<{ joined: boolean; error: string | null }>({ joined: false, error: null });
  const onJoinedRef = useRef(onJoined);
  onJoinedRef.current = onJoined;
  const key = payload ? JSON.stringify(payload) : null;

  useEffect(() => {
    if (!socket || !key) return;
    const body = JSON.parse(key) as Record<string, string>;
    let active = true;
    const join = async () => {
      try {
        const ack = (await socket.timeout(5000).emitWithAck(joinEvent, body)) as { ok: boolean; error?: string };
        if (!active) return;
        setState({ joined: ack.ok, error: ack.ok ? null : (ack.error ?? 'Accès refusé') });
        if (ack.ok) onJoinedRef.current?.();
      } catch {
        if (active) setState({ joined: false, error: 'Le serveur ne répond pas' });
      }
    };
    const onDisconnect = () => setState((s) => ({ ...s, joined: false }));
    if (socket.connected) void join();
    socket.on('connect', join);
    socket.on('disconnect', onDisconnect);
    return () => {
      active = false;
      socket.off('connect', join);
      socket.off('disconnect', onDisconnect);
      if (socket.connected) socket.emit(leaveEvent, body);
    };
  }, [socket, key, joinEvent, leaveEvent]);

  return state;
}

/** Écoute un événement temps réel tant que le composant est affiché. */
export function useRealtimeEvent<T>(event: string, handler: (payload: T) => void): void {
  const socket = useRealtimeSocket();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!socket) return;
    const listener = (payload: T) => ref.current(payload);
    socket.on(event, listener);
    return () => {
      socket.off(event, listener);
    };
  }, [socket, event]);
}

/**
 * Heure du serveur estimée sur cet appareil, rafraîchie à intervalle régulier
 * tant que `ticking` est vrai (chronomètre en marche ou repos).
 */
export function useServerNow(ticking: boolean, intervalMs = 100): number {
  const { clockOffsetMs } = useRealtime();
  const offset = clockOffsetMs ?? 0;
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    setNow(Date.now() + offset);
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now() + offset), intervalMs);
    return () => clearInterval(timer);
  }, [ticking, offset, intervalMs]);
  return now;
}
