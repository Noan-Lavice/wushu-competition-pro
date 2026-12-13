import { flushOutbox, type FlushContext, type FlushReport, type FlushState } from './flush.js';
import type { Outbox } from './outbox.js';

export type SyncEngineStatus = FlushState | 'syncing' | 'stopped' | 'no-session';

export interface SyncEngineState {
  status: SyncEngineStatus;
  /** Dernier envoi réussi (ISO). */
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  lastError: string | null;
  /** Prochain essai automatique prévu (ISO), ou null. */
  nextAttemptAt: string | null;
  consecutiveFailures: number;
  lastReport: FlushReport | null;
}

export interface SyncEngineOptions {
  outbox: Outbox;
  /** Officiel connecté, serveur et moyen d'envoi ; null si personne n'est connecté. */
  getContext: () => FlushContext | null;
  /** Premier délai de nouvel essai après un échec (doublé à chaque échec). */
  minDelayMs?: number;
  /** Délai maximal entre deux essais. */
  maxDelayMs?: number;
  /** Délai de relance des saisies auxquelles le serveur a répondu RETRY. */
  retryDelayMs?: number;
  batchSize?: number;
  now?: () => Date;
  onChange?: (state: SyncEngineState) => void;
  onReport?: (report: FlushReport) => void;
}

/** Délai avant le prochain essai : 1 s, 2 s, 4 s… jusqu'au maximum. */
export function backoffDelay(failures: number, minDelayMs: number, maxDelayMs: number): number {
  if (failures <= 0) return minDelayMs;
  return Math.min(maxDelayMs, minDelayMs * 2 ** Math.min(failures - 1, 20));
}

/**
 * Envoi automatique de la file : un seul envoi à la fois, nouvel essai avec un
 * délai croissant tant que le serveur est injoignable, arrêt (sans perte) quand
 * la session ou l'appareil n'est plus valable.
 */
export class SyncEngine {
  private readonly minDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly now: () => Date;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private started = false;
  private state: SyncEngineState = {
    status: 'stopped',
    lastSuccessAt: null,
    lastAttemptAt: null,
    lastError: null,
    nextAttemptAt: null,
    consecutiveFailures: 0,
    lastReport: null,
  };

  constructor(private readonly options: SyncEngineOptions) {
    this.minDelayMs = options.minDelayMs ?? 1_000;
    this.maxDelayMs = options.maxDelayMs ?? 30_000;
    this.now = options.now ?? (() => new Date());
  }

  getState(): SyncEngineState {
    return this.state;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.update({ status: 'idle' });
    this.trigger();
  }

  stop(): void {
    this.started = false;
    this.clearTimer();
    this.update({ status: 'stopped', nextAttemptAt: null });
  }

  /** Demande un envoi dès que possible (nouvelle saisie, retour du réseau, reconnexion…). */
  trigger(): void {
    if (!this.started) return;
    this.clearTimer();
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.again && this.started) {
        this.again = false;
        this.trigger();
      }
    });
  }

  /** Attend la fin de l'envoi en cours (tests, déconnexion). */
  async idle(): Promise<void> {
    while (this.running) await this.running;
  }

  private async run(): Promise<void> {
    const context = this.options.getContext();
    if (!context) {
      this.update({ status: 'no-session', nextAttemptAt: null });
      return;
    }
    this.update({ status: 'syncing', lastAttemptAt: this.now().toISOString() });
    let report: FlushReport;
    try {
      report = await flushOutbox(this.options.outbox, context, {
        batchSize: this.options.batchSize,
        retryDelayMs: this.options.retryDelayMs,
        now: this.now,
      });
    } catch (error) {
      // Erreur inattendue (base locale…) : rien n'est perdu, on réessaie plus tard.
      const message = error instanceof Error ? error.message : String(error);
      await this.options.outbox.log('error', `Erreur pendant l'envoi : ${message}`).catch(() => undefined);
      this.failed('server-error', message);
      return;
    }
    this.options.onReport?.(report);
    if (!this.started) return;

    switch (report.state) {
      case 'idle':
      case 'done': {
        const counts = await this.options.outbox.counts(context.userId);
        const success = report.state === 'done' ? { lastSuccessAt: this.now().toISOString() } : {};
        this.update({ status: report.state, lastError: null, consecutiveFailures: 0, lastReport: report, nextAttemptAt: null, ...success });
        // Des saisies attendent un nouvel essai demandé par le serveur : on repasse plus tard.
        if (counts.pending > 0) this.schedule(this.options.retryDelayMs ?? 5_000);
        return;
      }
      case 'offline':
      case 'server-error':
        this.failed(report.state, report.error, report);
        return;
      case 'unauthenticated':
      case 'forbidden':
        // Pas de relance automatique : il faut une reconnexion ou une autorisation.
        this.update({ status: report.state, lastError: report.error, lastReport: report, nextAttemptAt: null });
        return;
    }
  }

  private failed(status: SyncEngineStatus, error: string | null, report: FlushReport | null = null): void {
    const failures = this.state.consecutiveFailures + 1;
    const delay = backoffDelay(failures, this.minDelayMs, this.maxDelayMs);
    this.update({ status, lastError: error, consecutiveFailures: failures, lastReport: report ?? this.state.lastReport });
    this.schedule(delay);
  }

  private schedule(delayMs: number): void {
    if (!this.started) return;
    this.clearTimer();
    this.update({ nextAttemptAt: new Date(this.now().getTime() + delayMs).toISOString() });
    this.timer = setTimeout(() => {
      this.timer = null;
      this.trigger();
    }, delayMs);
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private update(patch: Partial<SyncEngineState>): void {
    this.state = { ...this.state, ...patch };
    this.options.onChange?.(this.state);
  }
}
