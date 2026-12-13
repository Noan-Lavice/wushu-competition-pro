import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { MaintenanceService } from '../maintenance/maintenance.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BackupsService } from './backups.service.js';

/** Contrôle toutes les minutes s'il est temps de faire une sauvegarde automatique. */
const TICK_MS = 60_000;
/** Après un échec, attendre avant de réessayer (évite d'enchaîner les échecs). */
const RETRY_AFTER_FAILURE_MS = 5 * 60_000;

/**
 * Sauvegardes automatiques à intervalle régulier, tant que le serveur tourne.
 * Désactivé dans les tests (BACKUP_SCHEDULER=false).
 */
@Injectable()
export class BackupSchedulerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(BackupSchedulerService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private ticking = false;

  constructor(
    private readonly backups: BackupsService,
    private readonly prisma: PrismaService,
    private readonly maintenance: MaintenanceService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.backups.schedulerEnabled) return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref?.();
    this.logger.log('Sauvegardes automatiques actives (contrôle chaque minute)');
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Exposé pour les tests : une sauvegarde est-elle due maintenant ? */
  async isDue(now = new Date()): Promise<boolean> {
    const settings = await this.backups.getSettings();
    if (!settings.automatic.enabled) return false;
    const failureAt = this.backups.automaticFailureAt;
    if (failureAt && now.getTime() - failureAt.getTime() < RETRY_AFTER_FAILURE_MS) return false;
    const last = await this.prisma.db.backup.findFirst({
      where: { type: 'AUTOMATIC', scope: 'FULL', status: { in: ['SUCCEEDED', 'VERIFIED'] } },
      orderBy: { startedAt: 'desc' },
      select: { startedAt: true },
    });
    if (!last) return true;
    return now.getTime() - last.startedAt.getTime() >= settings.automatic.intervalMinutes * 60_000;
  }

  async tick(): Promise<void> {
    if (this.ticking || this.maintenance.active || this.backups.currentOperation) return;
    this.ticking = true;
    try {
      if (!(await this.isDue())) return;
      await this.backups.createFull('AUTOMATIC', { userId: null, displayName: null });
    } catch (error) {
      // L'échec est enregistré dans l'historique et signalé sur la page Sauvegardes.
      this.logger.error(`Sauvegarde automatique : ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.ticking = false;
    }
  }
}
