import { Injectable } from '@nestjs/common';
import type { Namespace } from 'socket.io';

/** Écran public authentifié par son jeton : salons qu'il peut suivre. */
export interface DisplaySocketGrant {
  displayId: string;
  rooms: string[];
}
export type DisplayAuthenticator = (token: string) => Promise<DisplaySocketGrant | null>;

/** Accès au canal temps réel depuis les autres modules (diffusion d'événements). */
@Injectable()
export class RealtimeService {
  private namespace: Namespace | null = null;
  private displayAuthenticator: DisplayAuthenticator | null = null;

  /** Le module des écrans publics fournit la vérification des jetons d'écran. */
  setDisplayAuthenticator(authenticator: DisplayAuthenticator): void {
    this.displayAuthenticator = authenticator;
  }

  authenticateDisplay(token: string): Promise<DisplaySocketGrant | null> {
    return this.displayAuthenticator ? this.displayAuthenticator(token) : Promise.resolve(null);
  }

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

  /** Nombre de connexions dans un salon (ex. écrans ouverts avec un même lien). */
  roomSize(room: string): number {
    return this.namespace?.adapter.rooms.get(room)?.size ?? 0;
  }

  disconnectRoom(room: string): void {
    this.namespace?.in(room).disconnectSockets(true);
  }

  disconnectSession(sessionId: string): void {
    this.namespace?.in(`session:${sessionId}`).disconnectSockets(true);
  }
}
