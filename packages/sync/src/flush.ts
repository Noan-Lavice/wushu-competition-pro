import type { Outbox, OutboxEntry } from './outbox.js';
import { SyncTransportError, type SyncTransport } from './transport.js';

export type FlushState =
  /** Rien à envoyer. */
  | 'idle'
  /** Envoi terminé (chaque saisie envoyée a reçu une réponse ou sera renvoyée plus tard). */
  | 'done'
  /** Serveur injoignable ou sans réponse : tout reste en file. */
  | 'offline'
  /** Session expirée ou fermée : l'officiel doit se reconnecter. */
  | 'unauthenticated'
  /** Appareil révoqué ou non autorisé. */
  | 'forbidden'
  /** Erreur du serveur (surcharge, panne) : nouvel essai plus tard. */
  | 'server-error';

export interface FlushReport {
  state: FlushState;
  sent: number;
  applied: number;
  duplicates: number;
  conflicts: number;
  rejected: number;
  /** Saisies que le serveur demande de renvoyer plus tard. */
  retried: number;
  error: string | null;
  /** Heure du serveur (ms) lors de la dernière réponse. */
  serverTime: number | null;
}

export interface FlushContext {
  userId: string;
  serverId: string;
  transport: SyncTransport;
}

export interface FlushOptions {
  batchSize?: number;
  /** Délai avant de renvoyer une saisie à laquelle le serveur a répondu RETRY. */
  retryDelayMs?: number;
  now?: () => Date;
}

function emptyReport(): FlushReport {
  return { state: 'idle', sent: 0, applied: 0, duplicates: 0, conflicts: 0, rejected: 0, retried: 0, error: null, serverTime: null };
}

function stateForError(error: SyncTransportError): FlushState {
  if (error.kind !== 'http') return 'offline';
  if (error.status === 401) return 'unauthenticated';
  if (error.status === 403) return 'forbidden';
  return 'server-error';
}

/**
 * Envoie au serveur les saisies en attente de l'officiel connecté.
 *
 * Garanties :
 *  - une saisie ne sort de la file que sur une réponse explicite du serveur ;
 *  - un échec réseau ou une réponse perdue laisse les saisies en file : elles
 *    sont renvoyées avec le même identifiant et le serveur ne les compte qu'une fois ;
 *  - une saisie que le serveur juge invalide est isolée (envoi une par une) pour
 *    ne pas bloquer les autres, puis marquée « refusée » avec le motif.
 */
export async function flushOutbox(outbox: Outbox, context: FlushContext, options: FlushOptions = {}): Promise<FlushReport> {
  const now = options.now ?? (() => new Date());
  const retryDelayMs = options.retryDelayMs ?? 5_000;
  let batchSize = options.batchSize ?? 50;
  const report = emptyReport();

  // Borne de sécurité : la boucle s'arrête de toute façon quand plus rien n'est dû.
  for (let round = 0; round < 1_000; round++) {
    const batch = await outbox.due(context.userId, context.serverId, batchSize);
    if (!batch.length) break;

    let results;
    try {
      const response = await context.transport.send(batch.map((entry) => entry.event));
      results = response.results;
      report.serverTime = response.serverTime;
    } catch (error) {
      if (!(error instanceof SyncTransportError)) throw error;
      if (error.kind === 'http' && error.status === 400) {
        if (batch.length > 1) {
          // Lot refusé en bloc : on renvoie une par une pour isoler la saisie en cause.
          batchSize = 1;
          continue;
        }
        const [only] = batch as [OutboxEntry];
        await outbox.settle(only.clientEventId, 'REJECTED', error.message);
        report.sent += 1;
        report.rejected += 1;
        continue;
      }
      const ids = batch.map((entry) => entry.clientEventId);
      await outbox.noteAttempt(ids, error.message);
      await outbox.log(error.kind === 'http' ? 'error' : 'warning', `Envoi impossible (${batch.length} saisie(s) gardée(s) en file) : ${error.message}`);
      report.state = stateForError(error);
      report.error = error.message;
      return report;
    }

    const byId = new Map(results.map((r) => [r.clientEventId, r]));
    for (const entry of batch) {
      const result = byId.get(entry.clientEventId);
      report.sent += 1;
      if (!result) {
        await outbox.deferRetry(entry.clientEventId, 'Pas de réponse du serveur pour cette saisie', new Date(now().getTime() + retryDelayMs));
        report.retried += 1;
        continue;
      }
      switch (result.status) {
        case 'APPLIED':
          await outbox.settle(entry.clientEventId, 'APPLIED', null);
          report.applied += 1;
          break;
        case 'DUPLICATE':
          await outbox.settle(entry.clientEventId, 'DUPLICATE', null);
          report.duplicates += 1;
          break;
        case 'CONFLICT':
          await outbox.settle(entry.clientEventId, 'CONFLICT', result.message);
          report.conflicts += 1;
          break;
        case 'REJECTED':
          await outbox.settle(entry.clientEventId, 'REJECTED', result.message);
          report.rejected += 1;
          break;
        case 'RETRY':
          await outbox.deferRetry(entry.clientEventId, result.message, new Date(now().getTime() + retryDelayMs));
          report.retried += 1;
          break;
      }
    }
  }

  report.state = report.sent ? 'done' : 'idle';
  return report;
}
