import { useEffect, useRef, useState } from 'react';
import { useAppState } from './app-state';

/**
 * Rejoint un salon temps réel tant que l'écran est affiché, et le rejoint à
 * nouveau après chaque reconnexion. `onJoined` recharge l'état pour rattraper
 * ce qui a changé pendant la coupure.
 */
export function useRealtimeRoom(
  joinEvent: string,
  leaveEvent: string,
  payload: Record<string, string> | null,
  onJoined?: () => void,
): { joined: boolean; error: string | null } {
  const { socket } = useAppState();
  const [state, setState] = useState<{ joined: boolean; error: string | null }>({ joined: false, error: null });
  const onJoinedRef = useRef(onJoined);
  onJoinedRef.current = onJoined;
  const key = payload ? JSON.stringify(payload) : null;

  useEffect(() => {
    if (!socket || !key) {
      setState({ joined: false, error: null });
      return;
    }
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

/** Écoute un événement temps réel tant que l'écran est affiché. */
export function useRealtimeEvent<T>(event: string, handler: (payload: T) => void): void {
  const { socket } = useAppState();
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
 * Heure du serveur estimée sur cet appareil, rafraîchie tant que `ticking`
 * est vrai. L'heure officielle reste celle du serveur : l'appareil ne fait
 * qu'afficher le chronomètre d'après l'état qu'il a reçu.
 */
export function useServerNow(ticking: boolean, intervalMs = 100): number {
  const { realtime } = useAppState();
  const offset = realtime.clockOffsetMs ?? 0;
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    setNow(Date.now() + offset);
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now() + offset), intervalMs);
    return () => clearInterval(timer);
  }, [ticking, offset, intervalMs]);
  return now;
}
