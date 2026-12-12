import { Injectable } from '@nestjs/common';
import type { Namespace } from 'socket.io';

/** Accès au canal temps réel depuis les autres modules (diffusion d'événements). */
@Injectable()
export class RealtimeService {
  private namespace: Namespace | null = null;

  attach(namespace: Namespace): void {
    this.namespace = namespace;
  }

  connectedClients(): number {
    return this.namespace?.sockets.size ?? 0;
  }

  emitToSession(sessionId: string, event: string, payload: unknown): void {
    this.namespace?.to(`session:${sessionId}`).emit(event, payload);
  }

  emitToRoom(room: string, event: string, payload: unknown): void {
    this.namespace?.to(room).emit(event, payload);
  }

  disconnectSession(sessionId: string): void {
    this.namespace?.in(`session:${sessionId}`).disconnectSockets(true);
  }
}
