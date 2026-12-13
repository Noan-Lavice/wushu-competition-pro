import { randomUUID } from 'node:crypto';
import type { SyncBatchResultDto, SyncEventResultDto, SyncResultStatus } from '@wcp/types';
import type { SyncEventInput } from '@wcp/validation';
import { openNodeSqlite } from './node-sqlite.js';
import { Outbox, type NewSyncEvent } from './outbox.js';
import { SyncTransportError, type SyncTransport } from './transport.js';

export const COMPETITION = randomUUID();
export const MATCH = randomUUID();
export const PERFORMANCE = randomUUID();
export const SERVER = 'server-1';
export const USER = randomUUID();

export function sandaEvent(type = 'P1', corner: 'RED' | 'BLUE' = 'RED', roundNumber = 1): NewSyncEvent {
  return { kind: 'sanda.event', competitionId: COMPETITION, matchId: MATCH, payload: { type, corner, roundNumber } };
}

export function taoluScore(score = '8.5'): NewSyncEvent {
  return { kind: 'taolu.score', competitionId: COMPETITION, performanceId: PERFORMANCE, payload: { score } };
}

export async function newOutbox(now?: () => Date) {
  const db = openNodeSqlite();
  const outbox = new Outbox(db, { newId: randomUUID, now });
  await outbox.init();
  return { db, outbox };
}

export async function enqueue(outbox: Outbox, event: NewSyncEvent, userId = USER, summary = 'Saisie') {
  return outbox.enqueue({ event, serverId: SERVER, userId, userName: 'Juge 1', summary });
}

/**
 * Faux serveur : applique chaque identifiant une seule fois, comme le vrai.
 * Des pannes peuvent être programmées pour les prochains envois.
 */
export class FakeServer implements SyncTransport {
  readonly applied: SyncEventInput[] = [];
  readonly batches: number[] = [];
  private readonly seen = new Map<string, SyncResultStatus>();
  /** Pannes à appliquer aux prochains envois, dans l'ordre. */
  faults: Array<'network' | 'timeout' | 'lose-response' | 'http-500' | 'http-401' | 'http-403' | 'http-400'> = [];
  /** Réponse forcée pour certains identifiants. */
  forced = new Map<string, { status: SyncResultStatus; message: string | null }>();
  /** Identifiants qui provoquent un refus du lot entier (400). */
  poisoned = new Set<string>();
  /** Ne répond pas pour ces identifiants. */
  omitted = new Set<string>();

  async send(events: SyncEventInput[]): Promise<SyncBatchResultDto> {
    this.batches.push(events.length);
    const fault = this.faults.shift();
    if (fault === 'network') throw new SyncTransportError('network', 'Serveur injoignable : ECONNREFUSED');
    if (fault === 'timeout') throw new SyncTransportError('timeout', 'Le serveur ne répond pas (délai dépassé).');
    if (fault === 'http-500') throw new SyncTransportError('http', 'Erreur interne', 500);
    if (fault === 'http-401') throw new SyncTransportError('http', 'Session expirée', 401);
    if (fault === 'http-403') throw new SyncTransportError('http', 'Appareil révoqué', 403);
    if (fault === 'http-400' || events.some((e) => this.poisoned.has(e.clientEventId))) {
      throw new SyncTransportError('http', 'Données invalides', 400);
    }
    const results: SyncEventResultDto[] = [];
    for (const event of events) {
      const forced = this.forced.get(event.clientEventId);
      let result: SyncEventResultDto;
      if (forced) {
        result = { clientEventId: event.clientEventId, ...forced };
        if (forced.status === 'APPLIED') this.applied.push(event);
        if (forced.status !== 'RETRY') {
          this.seen.set(event.clientEventId, forced.status);
          this.forced.delete(event.clientEventId);
        }
      } else if (this.seen.has(event.clientEventId)) {
        const previous = this.seen.get(event.clientEventId)!;
        result = {
          clientEventId: event.clientEventId,
          status: previous === 'APPLIED' ? 'DUPLICATE' : previous,
          message: null,
        };
      } else {
        this.seen.set(event.clientEventId, 'APPLIED');
        this.applied.push(event);
        result = { clientEventId: event.clientEventId, status: 'APPLIED', message: null };
      }
      if (!this.omitted.has(event.clientEventId)) results.push(result);
    }
    if (fault === 'lose-response') throw new SyncTransportError('network', 'Connexion coupée pendant la réponse');
    return { results, serverTime: 1_700_000_000_000 };
  }
}
