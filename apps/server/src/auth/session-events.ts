import { EventEmitter } from 'node:events';
import { Injectable } from '@nestjs/common';

export interface SessionsRevokedEvent {
  sessionIds: string[];
  reason: string;
}

/**
 * Bus d'événements interne : permet au module temps réel de déconnecter
 * immédiatement les sockets d'une session révoquée, sans dépendance circulaire.
 */
@Injectable()
export class SessionEvents {
  private readonly emitter = new EventEmitter();

  emitRevoked(event: SessionsRevokedEvent): void {
    if (event.sessionIds.length > 0) this.emitter.emit('revoked', event);
  }

  onRevoked(listener: (event: SessionsRevokedEvent) => void): () => void {
    this.emitter.on('revoked', listener);
    return () => this.emitter.off('revoked', listener);
  }
}
