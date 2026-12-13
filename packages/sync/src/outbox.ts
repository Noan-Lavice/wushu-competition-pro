import { syncEventSchema, type SyncEventInput } from '@wcp/validation';
import { migrateOutbox, type SqlDatabase, type SqlValue } from './storage.js';

/**
 * État d'une saisie dans la file locale :
 *  - PENDING : pas encore confirmée par le serveur (elle reste dans la file) ;
 *  - APPLIED / DUPLICATE : confirmée par le serveur (DUPLICATE : déjà reçue lors d'un envoi précédent) ;
 *  - CONFLICT : refusée parce que l'état officiel a changé (round terminé, note validée…) ;
 *  - REJECTED : refusée (droits, données invalides…).
 * Une saisie ne quitte l'état PENDING que sur une réponse du serveur.
 */
export type OutboxStatus = 'PENDING' | 'APPLIED' | 'DUPLICATE' | 'CONFLICT' | 'REJECTED';

export type SyncEventKind = SyncEventInput['kind'];

/** Saisie à mettre en file : sans identifiant ni heure, que la file attribue. */
export type NewSyncEvent = SyncEventInput extends infer E
  ? E extends SyncEventInput
    ? Omit<E, 'clientEventId' | 'clientCreatedAt'> & { clientEventId?: string; clientCreatedAt?: string }
    : never
  : never;

export interface OutboxEntry {
  seq: number;
  clientEventId: string;
  kind: SyncEventKind;
  competitionId: string;
  /** Combat (Sanda) ou passage (Taolu) concerné. */
  targetId: string;
  /** Serveur auquel la saisie est destinée. */
  serverId: string;
  /** Officiel qui a fait la saisie : seule sa session peut l'envoyer. */
  userId: string;
  userName: string;
  /** Libellé lisible (« Coup de poing — rouge »). */
  summary: string;
  event: SyncEventInput;
  status: OutboxStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
  nextAttemptAt: string | null;
  /** Conflit ou refus déjà vu par l'utilisateur. */
  acknowledged: boolean;
}

export interface OutboxCounts {
  /** Saisies en attente pour l'officiel connecté. */
  pending: number;
  /** Saisies en attente faites par d'autres officiels sur cet appareil. */
  pendingOtherUsers: number;
  confirmed: number;
  /** Conflits et refus que l'utilisateur n'a pas encore vus. */
  needsAttention: number;
}

export interface SyncLogEntry {
  id: number;
  at: string;
  level: 'info' | 'warning' | 'error';
  message: string;
  clientEventId: string | null;
}

interface OutboxRow {
  seq: number;
  client_event_id: string;
  kind: string;
  competition_id: string;
  target_id: string;
  server_id: string;
  user_id: string;
  user_name: string;
  summary: string;
  event: string;
  status: string;
  attempts: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
  confirmed_at: string | null;
  next_attempt_at: string | null;
  acknowledged: number;
}

export interface OutboxOptions {
  /** Générateur d'identifiants UUID (expo-crypto sur mobile, crypto.randomUUID ailleurs). */
  newId: () => string;
  now?: () => Date;
}

export interface EnqueueInput {
  event: NewSyncEvent;
  serverId: string;
  userId: string;
  userName: string;
  summary: string;
}

const FINAL_STATUSES: readonly OutboxStatus[] = ['APPLIED', 'DUPLICATE', 'CONFLICT', 'REJECTED'];

function toEntry(row: OutboxRow): OutboxEntry {
  return {
    seq: row.seq,
    clientEventId: row.client_event_id,
    kind: row.kind as SyncEventKind,
    competitionId: row.competition_id,
    targetId: row.target_id,
    serverId: row.server_id,
    userId: row.user_id,
    userName: row.user_name,
    summary: row.summary,
    event: JSON.parse(row.event) as SyncEventInput,
    status: row.status as OutboxStatus,
    attempts: row.attempts,
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    confirmedAt: row.confirmed_at,
    nextAttemptAt: row.next_attempt_at,
    acknowledged: row.acknowledged === 1,
  };
}

function targetOf(event: SyncEventInput): string {
  return event.kind === 'sanda.event' ? event.matchId : event.performanceId;
}

/**
 * File d'attente locale des saisies (table SQLite `outbox`).
 *
 * Une saisie est écrite dans la file AVANT tout envoi : si l'application est
 * fermée, si le réseau tombe ou si la réponse du serveur se perd, elle reste
 * en attente et sera renvoyée avec le même identifiant (le serveur répond alors
 * DUPLICATE sans la compter deux fois).
 */
export class Outbox {
  private readonly now: () => Date;

  constructor(
    private readonly db: SqlDatabase,
    private readonly options: OutboxOptions,
  ) {
    this.now = options.now ?? (() => new Date());
  }

  async init(): Promise<void> {
    await migrateOutbox(this.db);
  }

  /**
   * Ajoute une saisie à la file. Elle est validée avec le même schéma que le
   * serveur : une saisie invalide est refusée tout de suite, pas mise en file.
   */
  async enqueue(input: EnqueueInput): Promise<OutboxEntry> {
    const nowIso = this.now().toISOString();
    const candidate = {
      ...input.event,
      clientEventId: input.event.clientEventId ?? this.options.newId(),
      clientCreatedAt: input.event.clientCreatedAt ?? nowIso,
    };
    const parsed = syncEventSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new Error(`Saisie invalide : ${parsed.error.issues.map((i) => i.message).join(', ')}`);
    }
    const event = parsed.data;
    const result = await this.db.run(
      `INSERT OR IGNORE INTO outbox
        (client_event_id, kind, competition_id, target_id, server_id, user_id, user_name, summary, event, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
      [
        event.clientEventId,
        event.kind,
        event.competitionId,
        targetOf(event),
        input.serverId,
        input.userId,
        input.userName,
        input.summary,
        JSON.stringify(event),
        nowIso,
        nowIso,
      ],
    );
    if (result.changes === 0) {
      await this.log('warning', 'Saisie déjà présente dans la file : ignorée (doublon).', event.clientEventId);
    }
    const entry = await this.get(event.clientEventId);
    if (!entry) throw new Error('Saisie introuvable après son ajout à la file');
    return entry;
  }

  async get(clientEventId: string): Promise<OutboxEntry | null> {
    const rows = await this.db.all<OutboxRow>('SELECT * FROM outbox WHERE client_event_id = ?', [clientEventId]);
    return rows[0] ? toEntry(rows[0]) : null;
  }

  /** Saisies à envoyer pour cet officiel et ce serveur, dans l'ordre de saisie. */
  async due(userId: string, serverId: string, limit = 100): Promise<OutboxEntry[]> {
    const nowIso = this.now().toISOString();
    const rows = await this.db.all<OutboxRow>(
      `SELECT * FROM outbox
        WHERE status = 'PENDING' AND user_id = ? AND server_id = ?
          AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
        ORDER BY seq LIMIT ?`,
      [userId, serverId, nowIso, limit],
    );
    return rows.map(toEntry);
  }

  /** Toutes les saisies encore en attente (tous officiels), les plus anciennes d'abord. */
  async pending(): Promise<OutboxEntry[]> {
    const rows = await this.db.all<OutboxRow>(`SELECT * FROM outbox WHERE status = 'PENDING' ORDER BY seq`);
    return rows.map(toEntry);
  }

  /** Historique des saisies de l'appareil, les plus récentes d'abord. */
  async history(options: { limit?: number; targetId?: string; userId?: string } = {}): Promise<OutboxEntry[]> {
    const where: string[] = [];
    const params: SqlValue[] = [];
    if (options.targetId) {
      where.push('target_id = ?');
      params.push(options.targetId);
    }
    if (options.userId) {
      where.push('user_id = ?');
      params.push(options.userId);
    }
    params.push(options.limit ?? 200);
    const rows = await this.db.all<OutboxRow>(
      `SELECT * FROM outbox ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY seq DESC LIMIT ?`,
      params,
    );
    return rows.map(toEntry);
  }

  async counts(userId: string | null): Promise<OutboxCounts> {
    const rows = await this.db.all<{ status: string; mine: number; acknowledged: number; n: number }>(
      `SELECT status, CASE WHEN user_id = ? THEN 1 ELSE 0 END AS mine, acknowledged, COUNT(*) AS n
         FROM outbox GROUP BY status, mine, acknowledged`,
      [userId ?? ''],
    );
    const counts: OutboxCounts = { pending: 0, pendingOtherUsers: 0, confirmed: 0, needsAttention: 0 };
    for (const row of rows) {
      if (row.status === 'PENDING') {
        if (row.mine === 1) counts.pending += row.n;
        else counts.pendingOtherUsers += row.n;
      } else if (row.status === 'APPLIED' || row.status === 'DUPLICATE') {
        counts.confirmed += row.n;
      } else if (row.acknowledged === 0) {
        counts.needsAttention += row.n;
      }
    }
    return counts;
  }

  /** Réponse définitive du serveur : la saisie sort de la file d'attente. */
  async settle(clientEventId: string, status: Exclude<OutboxStatus, 'PENDING'>, message: string | null): Promise<void> {
    if (!FINAL_STATUSES.includes(status)) throw new Error(`Statut final inconnu : ${status}`);
    const nowIso = this.now().toISOString();
    const confirmed = status === 'APPLIED' || status === 'DUPLICATE';
    await this.db.run(
      `UPDATE outbox SET status = ?, last_error = ?, updated_at = ?, confirmed_at = ?, next_attempt_at = NULL,
              attempts = attempts + 1, acknowledged = ?
        WHERE client_event_id = ? AND status = 'PENDING'`,
      [status, confirmed ? null : message, nowIso, nowIso, confirmed ? 1 : 0, clientEventId],
    );
    if (!confirmed) {
      await this.log(
        status === 'CONFLICT' ? 'warning' : 'error',
        `${status === 'CONFLICT' ? 'Conflit' : 'Refus'} : ${message ?? 'sans motif'}`,
        clientEventId,
      );
    }
  }

  /** La saisie reste en file ; nouvel essai au plus tôt à `retryAt`. */
  async deferRetry(clientEventId: string, message: string | null, retryAt: Date): Promise<void> {
    await this.db.run(
      `UPDATE outbox SET attempts = attempts + 1, last_error = ?, updated_at = ?, next_attempt_at = ?
        WHERE client_event_id = ? AND status = 'PENDING'`,
      [message, this.now().toISOString(), retryAt.toISOString(), clientEventId],
    );
  }

  /** Compte un essai d'envoi qui n'a pas abouti (réseau), sans changer l'état. */
  async noteAttempt(clientEventIds: readonly string[], message: string): Promise<void> {
    if (!clientEventIds.length) return;
    const nowIso = this.now().toISOString();
    for (const id of clientEventIds) {
      await this.db.run(
        `UPDATE outbox SET attempts = attempts + 1, last_error = ?, updated_at = ? WHERE client_event_id = ? AND status = 'PENDING'`,
        [message, nowIso, id],
      );
    }
  }

  /** Rend immédiatement envoyables les saisies mises en attente après un RETRY. */
  async retryNow(): Promise<void> {
    await this.db.run(`UPDATE outbox SET next_attempt_at = NULL WHERE status = 'PENDING'`);
  }

  /** Marque les conflits et refus comme vus. */
  async acknowledge(clientEventIds?: readonly string[]): Promise<void> {
    if (!clientEventIds) {
      await this.db.run(`UPDATE outbox SET acknowledged = 1 WHERE status IN ('CONFLICT', 'REJECTED')`);
      return;
    }
    for (const id of clientEventIds) {
      await this.db.run(`UPDATE outbox SET acknowledged = 1 WHERE client_event_id = ?`, [id]);
    }
  }

  /**
   * Efface l'historique confirmé plus ancien que `olderThan`. Les saisies en
   * attente, les conflits et les refus non vus ne sont jamais effacés.
   */
  async prune(olderThan: Date): Promise<number> {
    const result = await this.db.run(
      `DELETE FROM outbox
        WHERE updated_at < ? AND (status IN ('APPLIED', 'DUPLICATE') OR (status IN ('CONFLICT', 'REJECTED') AND acknowledged = 1))`,
      [olderThan.toISOString()],
    );
    await this.db.run(`DELETE FROM sync_log WHERE at < ?`, [olderThan.toISOString()]);
    return result.changes;
  }

  async log(level: SyncLogEntry['level'], message: string, clientEventId: string | null = null): Promise<void> {
    await this.db.run(`INSERT INTO sync_log (at, level, message, client_event_id) VALUES (?, ?, ?, ?)`, [
      this.now().toISOString(),
      level,
      message,
      clientEventId,
    ]);
  }

  async logEntries(limit = 100): Promise<SyncLogEntry[]> {
    const rows = await this.db.all<{ id: number; at: string; level: string; message: string; client_event_id: string | null }>(
      `SELECT * FROM sync_log ORDER BY id DESC LIMIT ?`,
      [limit],
    );
    return rows.map((r) => ({
      id: r.id,
      at: r.at,
      level: r.level as SyncLogEntry['level'],
      message: r.message,
      clientEventId: r.client_event_id,
    }));
  }
}
