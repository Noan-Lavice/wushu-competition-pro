import { Injectable } from '@nestjs/common';
import { REALTIME_EVENTS } from '@wcp/shared';
import type { Namespace } from 'socket.io';

/** Écran public authentifié par son jeton : salons qu'il peut suivre. */
export interface DisplaySocketGrant {
  displayId: string;
  rooms: string[];
}
/** Écran reconnu mais désactivé : la connexion est refusée sans oublier le lien. */
export const DISPLAY_INACTIVE = 'DISPLAY_INACTIVE';
export type DisplayAuthenticator = (token: string) => Promise<DisplaySocketGrant | typeof DISPLAY_INACTIVE | null>;

/** Accès au canal temps réel depuis les autres modules (diffusion d'événements). */
@Injectable()
export class RealtimeService {
  private namespace: Namespace | null = null;
  private displayAuthenticator: DisplayAuthenticator | null = null;

  /** Le module des écrans publics fournit la vérification des jetons d'écran. */
  setDisplayAuthenticator(authenticator: DisplayAuthenticator): void {
    this.displayAuthenticator = authenticator;
  }

  authenticateDisplay(token: string): Promise<DisplaySocketGrant | typeof DISPLAY_INACTIVE | null> {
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

  /** Fait quitter et rejoindre des salons à toutes les connexions d'un salon (écran public changé d'aire). */
  moveRoomMembers(room: string, leave: string[], join: string[]): void {
    if (!this.namespace) return;
    if (leave.length > 0) this.namespace.in(room).socketsLeave(leave);
    if (join.length > 0) this.namespace.in(room).socketsJoin(join);
  }

  /**
   * Après une restauration : toutes les sessions ont été fermées (chacun se
   * reconnecte) et les écrans publics relisent leur vue.
   */
  notifyRestored(): void {
    if (!this.namespace) return;
    for (const socket of this.namespace.sockets.values()) {
      const data = socket.data as { displayId?: string; userId?: string };
      if (data.displayId) {
        socket.emit(REALTIME_EVENTS.DISPLAY_CHANGED, { reason: 'RESTORE' });
      } else {
        socket.emit(REALTIME_EVENTS.SESSION_REVOKED, { reason: 'RESTORE' });
        socket.disconnect(true);
      }
    }
  }

  disconnectSession(sessionId: string): void {
    this.namespace?.in(`session:${sessionId}`).disconnectSockets(true);
  }
}
