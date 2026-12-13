import { Injectable, Logger } from '@nestjs/common';
import type { MaintenanceStatusDto } from '@wcp/types';

type RestoredHook = () => Promise<void> | void;

/**
 * Mode maintenance du serveur (pendant une restauration) : l'API répond 503
 * sauf les routes d'état, pour qu'aucune écriture n'arrive pendant que la
 * base est remplacée. Les modules qui gardent un état en mémoire s'inscrivent
 * pour être prévenus une fois la restauration terminée.
 */
@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);
  private reason: string | null = null;
  private since: Date | null = null;
  private inFlight = 0;
  private readonly hooks: { name: string; hook: RestoredHook }[] = [];

  get active(): boolean {
    return this.reason !== null;
  }

  status(): MaintenanceStatusDto {
    return { active: this.active, reason: this.reason, since: this.since?.toISOString() ?? null };
  }

  enter(reason: string): void {
    this.reason = reason;
    this.since = new Date();
    this.logger.warn(`Mode maintenance : ${reason}`);
  }

  leave(): void {
    if (!this.active) return;
    this.logger.log('Fin du mode maintenance');
    this.reason = null;
    this.since = null;
  }

  /** Requêtes API en cours (attendues avant de remplacer la base). */
  requestStarted(): void {
    this.inFlight += 1;
  }

  requestFinished(): void {
    this.inFlight = Math.max(0, this.inFlight - 1);
  }

  /** Attend la fin des requêtes en cours (hors celle qui lance la restauration). */
  async drain(own = 1, timeoutMs = 15_000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (this.inFlight > own) {
      if (Date.now() > deadline) return false;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return true;
  }

  onRestored(name: string, hook: RestoredHook): void {
    this.hooks.push({ name, hook });
  }

  async runRestoredHooks(): Promise<string[]> {
    const errors: string[] = [];
    for (const { name, hook } of this.hooks) {
      try {
        await hook();
      } catch (error) {
        const message = `${name} : ${error instanceof Error ? error.message : String(error)}`;
        this.logger.error(`Après restauration, ${message}`);
        errors.push(message);
      }
    }
    return errors;
  }
}
