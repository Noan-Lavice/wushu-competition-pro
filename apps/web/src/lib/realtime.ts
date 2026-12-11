'use client';

import { REALTIME_EVENTS, REALTIME_NAMESPACE } from '@wcp/shared';
import type { TimeSyncResponse } from '@wcp/types';
import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { toast } from 'sonner';

export interface RealtimeStatus {
  connected: boolean;
  /** Décalage estimé entre l'horloge de cet appareil et celle du serveur (ms). */
  clockOffsetMs: number | null;
  roundTripMs: number | null;
}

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

export function useRealtime(enabled: boolean): RealtimeStatus {
  const [status, setStatus] = useState<RealtimeStatus>({ connected: false, clockOffsetMs: null, roundTripMs: null });

  useEffect(() => {
    if (!enabled) return;
    const socket = io(realtimeUrl(), { transports: ['websocket', 'polling'], withCredentials: true });
    let timer: ReturnType<typeof setInterval> | undefined;

    const sync = async () => {
      try {
        const { offset, rtt } = await measureClock(socket);
        setStatus({ connected: true, clockOffsetMs: offset, roundTripMs: rtt });
      } catch {
        // Mesure manquée : on garde la précédente.
      }
    };

    socket.on('connect', () => {
      setStatus((s) => ({ ...s, connected: true }));
      void sync();
      timer = setInterval(sync, 30_000);
    });
    socket.on('disconnect', () => {
      setStatus((s) => ({ ...s, connected: false }));
      if (timer) clearInterval(timer);
    });
    socket.on(REALTIME_EVENTS.SESSION_REVOKED, () => {
      toast.error('Votre session a été fermée. Reconnectez-vous.');
      setTimeout(() => window.location.assign('/login/'), 1200);
    });

    return () => {
      if (timer) clearInterval(timer);
      socket.close();
    };
  }, [enabled]);

  return status;
}
