import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Inject, Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import { applyMigrations, readMigrationFiles } from '@wcp/database';
import type { RestoreResultDto } from '@wcp/types';
import pg from 'pg';
import { AuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../common/request-meta.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { MaintenanceService } from '../maintenance/maintenance.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { sha256File } from './backup-files.js';
import { type Actor, BACKUP_SETTINGS_KEY, BackupsService } from './backups.service.js';
import { pgEnv, quoteIdent } from './pg-tools.js';

/** Réglages propres à cette installation, conservés quand on restaure une sauvegarde. */
const PRESERVED_SETTINGS = ['server.id', BACKUP_SETTINGS_KEY];

/**
 * Restauration d'une sauvegarde complète, en remplaçant toutes les données.
 *
 * 1. Contrôles : empreinte, lecture du fichier, version du schéma compatible.
 * 2. Sauvegarde de sécurité de l'état actuel (pour revenir en arrière).
 * 3. Mode maintenance : l'API répond 503, les requêtes en cours se terminent.
 * 4. Le schéma actuel est renommé (pas supprimé), la sauvegarde est restaurée
 *    dans une seule transaction. En cas d'échec, le schéma d'origine est remis
 *    en place : la base n'est jamais laissée à moitié restaurée.
 * 5. Mise à jour du schéma si la sauvegarde vient d'une version précédente.
 * 6. Toutes les sessions sont fermées (chacun se reconnecte), les écrans
 *    publics relisent leur vue, les chronomètres en cours sont mis en pause.
 */
@Injectable()
export class RestoreService {
  private readonly logger = new Logger(RestoreService.name);

  constructor(
    private readonly backups: BackupsService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly maintenance: MaintenanceService,
    private readonly realtime: RealtimeService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  restore(id: string, actor: Actor, meta?: RequestMeta): Promise<RestoreResultDto> {
    return this.backups.runExclusive('restauration', () => this.restoreUnlocked(id, actor, meta));
  }

  private async restoreUnlocked(id: string, actor: Actor, meta?: RequestMeta): Promise<RestoreResultDto> {
    const started = performance.now();
    const row = await this.backups.findRow(id);
    const dto = await this.backups.toDto(row);
    if (!dto.restorable) throw new UnprocessableEntityException(`Restauration impossible : ${dto.restoreBlockedReason}`);
    const path = join(row.directory, row.fileName);
    if (!existsSync(path)) throw new UnprocessableEntityException('Fichier de sauvegarde absent du dossier.');

    // 1. Contrôles du fichier.
    if (row.checksumSha256 && (await sha256File(path)) !== row.checksumSha256) {
      await this.prisma.db.backup.update({
        where: { id },
        data: { status: 'CORRUPTED', verifiedAt: new Date(), error: 'Empreinte SHA-256 différente au moment de la restauration' },
      });
      throw new UnprocessableEntityException('Restauration refusée : le fichier a été modifié ou abîmé (empreinte différente).');
    }
    let dumpMigrations: string[];
    try {
      dumpMigrations = await this.backups.dumpMigrations(path);
    } catch (error) {
      throw new UnprocessableEntityException(
        `Restauration refusée : fichier illisible (${error instanceof Error ? error.message : String(error)}).`,
      );
    }
    const local = readMigrationFiles().map((m) => m.name);
    const unknown = dumpMigrations.filter((name) => !local.includes(name));
    if (dumpMigrations.length === 0) throw new UnprocessableEntityException('Restauration refusée : version du schéma introuvable dans la sauvegarde.');
    if (unknown.length > 0) {
      throw new UnprocessableEntityException(
        'Restauration refusée : la sauvegarde vient d’une version plus récente du logiciel. Installez cette version pour la restaurer.',
      );
    }

    // 2. Sauvegarde de sécurité (échec → pas de restauration).
    const safety = await this.backups.createFullUnlocked('PRE_RESTORE', actor, meta);
    const preserved = await this.prisma.db.systemSetting.findMany({ where: { key: { in: PRESERVED_SETTINGS } } });

    // 3. Maintenance.
    this.maintenance.enter('restauration d’une sauvegarde');
    const schema = this.backups.connection.schema;
    const parked = `wcp_avant_restauration_${Date.now()}`;
    const client = new pg.Client(this.backups.clientConfig());
    let migrationsApplied: string[] = [];
    try {
      await this.maintenance.drain(1);
      // Les connexions de l'application sont fermées puis renouvelées après la restauration.
      await this.prisma.db.$disconnect().catch(() => undefined);
      await client.connect();
      await client.query(`SET lock_timeout = '30s'`);
      await client.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
         WHERE datname = current_database() AND pid <> pg_backend_pid() AND usename = current_user
           AND application_name <> 'wushu-competition-pro-sauvegarde'`,
      );

      // 4. Remplacement du schéma.
      await client.query(`ALTER SCHEMA ${quoteIdent(schema)} RENAME TO ${quoteIdent(parked)}`);
      try {
        await this.backups.tools.run(
          'pg_restore',
          ['--no-owner', '--no-privileges', '--single-transaction', '--exit-on-error', `--dbname=${this.backups.connection.database}`, path],
          { env: pgEnv(this.backups.connection), timeoutMs: 30 * 60_000 },
        );
      } catch (error) {
        await client.query(`DROP SCHEMA IF EXISTS ${quoteIdent(schema)} CASCADE`).catch(() => undefined);
        await client.query(`ALTER SCHEMA ${quoteIdent(parked)} RENAME TO ${quoteIdent(schema)}`);
        throw new UnprocessableEntityException(
          `La restauration a échoué et les données d’origine ont été remises en place : ${error instanceof Error ? error.message : String(error)}`,
        );
      }

      // 5. Mise à jour du schéma (sauvegarde d'une version précédente).
      try {
        const result = await applyMigrations(this.config.databaseUrl, { log: (message) => this.logger.log(message) });
        migrationsApplied = result.applied;
      } catch (error) {
        await client.query(`DROP SCHEMA IF EXISTS ${quoteIdent(schema)} CASCADE`).catch(() => undefined);
        await client.query(`ALTER SCHEMA ${quoteIdent(parked)} RENAME TO ${quoteIdent(schema)}`);
        throw new UnprocessableEntityException(
          `Mise à jour de la base restaurée impossible ; les données d’origine ont été remises en place : ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      await client.query(`DROP SCHEMA ${quoteIdent(parked)} CASCADE`).catch((error: unknown) =>
        // Sans conséquence pour les données : l'ancien schéma sera supprimé au prochain démarrage.
        this.logger.warn(`Ancien schéma ${parked} non supprimé : ${String(error)}`),
      );

      // 6. Réglages propres à cette installation et sessions.
      for (const setting of preserved) {
        await client.query(
          `INSERT INTO ${quoteIdent(schema)}.system_settings (key, value, updated_at) VALUES ($1, $2::jsonb, now())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
          [setting.key, JSON.stringify(setting.value)],
        );
      }
      await client.query(
        `UPDATE ${quoteIdent(schema)}.sessions SET revoked_at = now(), revoked_reason = 'RESTORE' WHERE revoked_at IS NULL`,
      );
    } finally {
      await client.end().catch(() => undefined);
      await this.prisma.reconnect().catch((error: unknown) => this.logger.error(`Reconnexion à la base : ${String(error)}`));
    }

    try {
      // Les sauvegardes faites après l'instantané (dont celle de sécurité) réapparaissent.
      await this.backups.rescan().catch((error: unknown) => this.logger.warn(`Relecture du dossier : ${String(error)}`));
      await this.prisma.db.backup.updateMany({
        where: { status: 'RUNNING' },
        data: { status: 'FAILED', finishedAt: new Date(), error: 'Interrompue (état antérieur à la restauration)' },
      });
      await this.prisma.db.backup.updateMany({ where: { id }, data: { verifiedAt: new Date() } });
      const hookErrors = await this.maintenance.runRestoredHooks();
      const actorExists = actor.userId ? (await this.prisma.db.user.count({ where: { id: actor.userId } })) > 0 : false;
      await this.audit.log(
        {
          action: 'backup.restore',
          actorUserId: actorExists ? actor.userId : null,
          entityType: 'backup',
          entityId: id,
          metadata: {
            fileName: row.fileName,
            schemaVersion: row.schemaVersion,
            safetyBackup: safety.fileName,
            migrationsApplied,
            actor: actor.userId ? { id: actor.userId, displayName: actor.displayName } : null,
            hookErrors,
          },
        },
        meta,
      );
    } finally {
      this.maintenance.leave();
    }
    this.realtime.notifyRestored();
    const durationMs = Math.round(performance.now() - started);
    this.logger.warn(`Sauvegarde ${row.fileName} restaurée en ${durationMs} ms (sécurité : ${safety.fileName})`);
    return {
      restoredBackupId: id,
      safetyBackupId: safety.id,
      migrationsApplied,
      durationMs,
      restoredAt: new Date().toISOString(),
    };
  }
}
