import { copyFile, readdir, rename, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { devNull } from 'node:os';
import { basename, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  UnprocessableEntityException,
} from '@nestjs/common';
import { type Backup, type BackupType, Prisma, readMigrationFiles } from '@wcp/database';
import { APP_VERSION } from '@wcp/shared';
import type {
  BackupAlertDto,
  BackupDirectoryCheckDto,
  BackupDto,
  BackupSettingsDto,
  BackupStatusSummaryDto,
  BackupTypeDto,
  BackupVerificationDto,
} from '@wcp/types';
import { type BackupSettingsInput, backupSettingsSchema } from '@wcp/validation';
import pg from 'pg';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import type { RequestMeta } from '../common/request-meta.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { MaintenanceService } from '../maintenance/maintenance.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ServerIdentityService } from '../system/server-identity.service.js';
import {
  type BackupManifest,
  checkDirectory,
  competitionExportFileName,
  describeFsError,
  fullBackupFileName,
  MANIFEST_FORMAT,
  MANIFEST_SUFFIX,
  MANIFEST_VERSION,
  manifestPath,
  readManifest,
  removeQuietly,
  sha256File,
  writeFileAtomic,
  writeManifest,
} from './backup-files.js';
import { buildCompetitionExport, COMPETITION_EXPORT_FORMAT } from './competition-export.js';
import { parseDatabaseUrl, parseMigrationsFromCopy, type PgConnection, pgEnv, PgTools, quoteIdent } from './pg-tools.js';

export const BACKUP_SETTINGS_KEY = 'backups';
/** Espace libre minimal pour lancer une sauvegarde. */
const MIN_FREE_BYTES = 50 * 1024 * 1024;
/** Sous ce seuil, une alerte prévient que le disque se remplit. */
const LOW_FREE_BYTES = 1024 * 1024 * 1024;
const DUMP_TIMEOUT_MS = 15 * 60_000;
/** Échecs de sauvegarde automatique gardés dans l'historique. */
const KEEP_AUTOMATIC_FAILURES = 20;

type BackupWithUser = Backup & { createdBy: { id: string; displayName: string } | null };

export interface Actor {
  userId: string | null;
  displayName: string | null;
}

export function actorOf(auth: AuthContext | null): Actor {
  return auth ? { userId: auth.user.id, displayName: auth.user.displayName } : { userId: null, displayName: null };
}

/** Comptes de contrôle lus après une restauration d'essai. */
const TRIAL_COUNT_TABLES = ['competitions', 'athletes', 'clubs', 'registrations', 'matches', 'taolu_performances', 'users'];

/**
 * Sauvegardes de la base locale : complètes (pg_dump, restaurables) et
 * exports par compétition (JSON). Chaque sauvegarde réussie est accompagnée
 * d'un manifeste (empreinte SHA-256, version du schéma) qui permet de la
 * vérifier et de la retrouver même après une restauration ou une copie.
 */
@Injectable()
export class BackupsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(BackupsService.name);
  readonly tools: PgTools;
  readonly connection: PgConnection;
  private busy: string | null = null;
  private lastAutomaticFailureAt: Date | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly identity: ServerIdentityService,
    private readonly maintenance: MaintenanceService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.tools = new PgTools(config.backups.pgBinDir);
    this.connection = parseDatabaseUrl(config.databaseUrl);
  }

  async onApplicationBootstrap(): Promise<void> {
    // Sauvegardes restées « en cours » : le serveur s'est arrêté pendant l'opération.
    const interrupted = await this.prisma.db.backup.updateMany({
      where: { status: 'RUNNING' },
      data: { status: 'FAILED', finishedAt: new Date(), error: 'Interrompue (arrêt du serveur pendant la sauvegarde)' },
    });
    if (interrupted.count > 0) this.logger.warn(`${interrupted.count} sauvegarde(s) interrompue(s) marquée(s) en échec`);
    // Ancien schéma laissé par une restauration (suppression qui n'a pas pu se faire).
    const parked = await this.prisma.db.$queryRaw<{ name: string }[]>`
      SELECT nspname AS name FROM pg_namespace WHERE nspname LIKE 'wcp\_avant\_restauration\_%'`;
    for (const { name } of parked) {
      await this.prisma.db.$executeRawUnsafe(`DROP SCHEMA ${quoteIdent(name)} CASCADE`).catch(() => undefined);
    }
  }

  get currentOperation(): string | null {
    return this.busy;
  }

  /** Une seule opération de sauvegarde ou de restauration à la fois. */
  async runExclusive<T>(label: string, fn: () => Promise<T>): Promise<T> {
    if (this.busy) {
      throw new ConflictException(`Opération déjà en cours : ${this.busy}. Réessayez quand elle sera terminée.`);
    }
    this.busy = label;
    try {
      return await fn();
    } finally {
      this.busy = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Réglages
  // ---------------------------------------------------------------------------

  defaultSettings(): BackupSettingsDto {
    return {
      directory: this.config.backups.defaultDirectory,
      defaultDirectory: this.config.backups.defaultDirectory,
      copyDirectory: null,
      automatic: { enabled: true, intervalMinutes: 30, keep: 48 },
    };
  }

  async getSettings(): Promise<BackupSettingsDto> {
    const row = await this.prisma.db.systemSetting.findUnique({ where: { key: BACKUP_SETTINGS_KEY } });
    const defaults = this.defaultSettings();
    if (!row) return defaults;
    const parsed = backupSettingsSchema.safeParse(row.value);
    if (!parsed.success) {
      this.logger.warn('Réglages des sauvegardes illisibles : valeurs par défaut utilisées');
      return defaults;
    }
    return { ...parsed.data, defaultDirectory: defaults.defaultDirectory };
  }

  async updateSettings(auth: AuthContext, input: BackupSettingsInput, meta: RequestMeta): Promise<BackupSettingsDto> {
    const check = await checkDirectory(input.directory);
    if (!check.writable) {
      throw new UnprocessableEntityException(`Dossier de sauvegarde inutilisable. ${check.error ?? ''}`.trim());
    }
    if (input.copyDirectory) {
      if (samePath(input.copyDirectory, input.directory)) {
        throw new UnprocessableEntityException('Le dossier de copie doit être différent du dossier principal.');
      }
      const copy = await checkDirectory(input.copyDirectory);
      if (!copy.writable) {
        throw new UnprocessableEntityException(`Dossier de copie inutilisable. ${copy.error ?? ''}`.trim());
      }
    }
    const before = await this.getSettings();
    const value = { directory: input.directory, copyDirectory: input.copyDirectory, automatic: input.automatic };
    await this.prisma.db.systemSetting.upsert({
      where: { key: BACKUP_SETTINGS_KEY },
      create: { key: BACKUP_SETTINGS_KEY, value },
      update: { value },
    });
    await this.audit.log(
      {
        action: 'backup.settings.update',
        actorUserId: auth.user.id,
        entityType: 'system_setting',
        entityId: BACKUP_SETTINGS_KEY,
        before: { directory: before.directory, copyDirectory: before.copyDirectory, automatic: before.automatic },
        after: value,
      },
      meta,
    );
    // Les sauvegardes déjà présentes dans le nouveau dossier apparaissent dans l'historique.
    await this.rescan(value.directory).catch(() => undefined);
    return this.getSettings();
  }

  checkDirectory(path: string): Promise<BackupDirectoryCheckDto> {
    return checkDirectory(path);
  }

  // ---------------------------------------------------------------------------
  // Lecture
  // ---------------------------------------------------------------------------

  private localMigrations(): string[] {
    return readMigrationFiles().map((m) => m.name);
  }

  async toDto(row: BackupWithUser, localMigrations = this.localMigrations()): Promise<BackupDto> {
    const path = join(row.directory, row.fileName);
    const fileExists = existsSync(path);
    let restoreBlockedReason: string | null = null;
    if (row.scope !== 'FULL') restoreBlockedReason = 'Un export de compétition ne se restaure pas (consultation et archive).';
    else if (row.status === 'RUNNING') restoreBlockedReason = 'Sauvegarde en cours.';
    else if (row.status === 'FAILED') restoreBlockedReason = 'Sauvegarde en échec.';
    else if (row.status === 'CORRUPTED') restoreBlockedReason = 'Fichier abîmé (vérification échouée).';
    else if (!fileExists) restoreBlockedReason = 'Fichier absent du dossier.';
    else if (!row.schemaVersion) restoreBlockedReason = 'Version de la base inconnue : vérifiez la sauvegarde d’abord.';
    else if (!localMigrations.includes(row.schemaVersion))
      restoreBlockedReason = 'Sauvegarde produite par une version plus récente du logiciel : installez cette version pour la restaurer.';
    return {
      id: row.id,
      type: row.type,
      scope: row.scope,
      competitionId: row.competitionId,
      competitionName: row.competitionName,
      status: row.status,
      directory: row.directory,
      fileName: row.fileName,
      sizeBytes: row.sizeBytes === null ? null : Number(row.sizeBytes),
      checksumSha256: row.checksumSha256,
      schemaVersion: row.schemaVersion,
      appVersion: row.appVersion,
      startedAt: row.startedAt.toISOString(),
      finishedAt: row.finishedAt?.toISOString() ?? null,
      verifiedAt: row.verifiedAt?.toISOString() ?? null,
      error: row.error,
      copiedTo: row.copiedTo,
      copyError: row.copyError,
      createdBy: row.createdBy,
      fileExists,
      restorable: restoreBlockedReason === null,
      restoreBlockedReason,
    };
  }

  private readonly include = { createdBy: { select: { id: true, displayName: true } } } as const;

  async list(): Promise<BackupDto[]> {
    const rows = await this.prisma.db.backup.findMany({ include: this.include, orderBy: { startedAt: 'desc' }, take: 500 });
    const local = this.localMigrations();
    return Promise.all(rows.map((row) => this.toDto(row, local)));
  }

  async findRow(id: string): Promise<BackupWithUser> {
    const row = await this.prisma.db.backup.findUnique({ where: { id }, include: this.include });
    if (!row) throw new NotFoundException('Sauvegarde introuvable');
    return row;
  }

  async get(id: string): Promise<BackupDto> {
    return this.toDto(await this.findRow(id));
  }

  async schemaVersion(): Promise<string | null> {
    try {
      const rows = await this.prisma.db.$queryRaw<{ name: string }[]>`
        SELECT migration_name AS name FROM "_prisma_migrations"
        WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
        ORDER BY migration_name DESC LIMIT 1`;
      return rows[0]?.name ?? null;
    } catch {
      return null;
    }
  }

  /** État général affiché sur la page Sauvegardes et dans l'alerte de l'en-tête. */
  async status(): Promise<BackupStatusSummaryDto> {
    const settings = await this.getSettings();
    const [directory, copyDirectory, tools, running, lastSuccess, lastFailure, schemaVersion] = await Promise.all([
      checkDirectory(settings.directory),
      settings.copyDirectory ? checkDirectory(settings.copyDirectory, false) : Promise.resolve(null),
      this.tools.version(),
      this.prisma.db.backup.findFirst({ where: { status: 'RUNNING' }, include: this.include, orderBy: { startedAt: 'desc' } }),
      this.prisma.db.backup.findFirst({
        where: { scope: 'FULL', status: { in: ['SUCCEEDED', 'VERIFIED'] } },
        include: this.include,
        orderBy: { startedAt: 'desc' },
      }),
      this.prisma.db.backup.findFirst({ where: { status: 'FAILED' }, include: this.include, orderBy: { startedAt: 'desc' } }),
      this.schemaVersion(),
    ]);
    const local = this.localMigrations();
    const lastSuccessDto = lastSuccess ? await this.toDto(lastSuccess, local) : null;
    const lastFailureDto = lastFailure ? await this.toDto(lastFailure, local) : null;

    const lastAutomatic = await this.prisma.db.backup.findFirst({
      where: { type: 'AUTOMATIC', scope: 'FULL' },
      orderBy: { startedAt: 'desc' },
      select: { startedAt: true },
    });
    const nextAutomaticAt = settings.automatic.enabled && this.config.backups.schedulerEnabled
      ? new Date(Math.max(Date.now(), (lastAutomatic?.startedAt.getTime() ?? 0) + settings.automatic.intervalMinutes * 60_000))
      : null;

    const alerts = buildAlerts({
      settings,
      directory,
      copyDirectory,
      toolsError: tools.available ? null : tools.error,
      lastSuccess: lastSuccessDto,
      lastFailure: lastFailureDto,
      schedulerEnabled: this.config.backups.schedulerEnabled,
      serverStartedAt: this.identity.startedAt,
      now: new Date(),
    });

    return {
      settings,
      directory,
      copyDirectory,
      tools,
      running: running ? await this.toDto(running, local) : null,
      lastSuccess: lastSuccessDto,
      lastFailure: lastFailureDto,
      nextAutomaticAt: nextAutomaticAt?.toISOString() ?? null,
      schemaVersion,
      alerts,
      maintenance: this.maintenance.active,
    };
  }

  // ---------------------------------------------------------------------------
  // Sauvegarde complète
  // ---------------------------------------------------------------------------

  createFull(type: BackupTypeDto, actor: Actor, meta?: RequestMeta): Promise<BackupDto> {
    return this.runExclusive(type === 'AUTOMATIC' ? 'sauvegarde automatique' : 'sauvegarde', () =>
      this.createFullUnlocked(type, actor, meta),
    );
  }

  /** À n'appeler que sous runExclusive (la restauration enchaîne sa sauvegarde de sécurité). */
  async createFullUnlocked(type: BackupTypeDto, actor: Actor, meta?: RequestMeta): Promise<BackupDto> {
    const settings = await this.getSettings();
    const directory = settings.directory;
    const startedAt = new Date();
    const fileName = fullBackupFileName(type, startedAt);
    const schemaVersion = await this.schemaVersion();
    const row = await this.prisma.db.backup.create({
      data: {
        type: type as BackupType,
        scope: 'FULL',
        status: 'RUNNING',
        directory,
        fileName,
        schemaVersion,
        appVersion: APP_VERSION,
        startedAt,
        createdById: actor.userId,
      },
    });
    const finalPath = join(directory, fileName);
    const partialPath = `${finalPath}.partial`;
    try {
      const check = await checkDirectory(directory);
      if (!check.writable) throw new Error(check.error ?? `Dossier ${directory} inutilisable`);
      if (check.freeBytes !== null && check.freeBytes < MIN_FREE_BYTES) {
        throw new Error(`Espace disque insuffisant dans ${directory} (moins de 50 Mo libres)`);
      }
      const env = pgEnv(this.connection);
      await this.tools.run(
        'pg_dump',
        ['--format=custom', '--no-owner', '--no-privileges', `--schema=${this.connection.schema}`, `--file=${partialPath}`],
        { env, timeoutMs: DUMP_TIMEOUT_MS },
      );
      // Relecture immédiate du sommaire : le fichier est complet et lisible.
      await this.tools.run('pg_restore', ['--list', partialPath], { env, timeoutMs: 120_000 });
      await rename(partialPath, finalPath);
      const size = (await stat(finalPath)).size;
      const checksum = await sha256File(finalPath);
      const finishedAt = new Date();
      const manifest: BackupManifest = {
        format: MANIFEST_FORMAT,
        formatVersion: MANIFEST_VERSION,
        id: row.id,
        type,
        scope: 'FULL',
        competitionId: null,
        competitionName: null,
        fileName,
        sizeBytes: size,
        checksumSha256: checksum,
        schemaVersion,
        appVersion: APP_VERSION,
        serverId: this.identity.serverId || null,
        startedAt: startedAt.toISOString(),
        finishedAt: finishedAt.toISOString(),
        createdBy: actor.userId ? { id: actor.userId, displayName: actor.displayName ?? '' } : null,
        pgDumpVersion: (await this.tools.version()).version,
      };
      await writeManifest(directory, manifest);
      const copy = await this.copyToSecondary(settings.copyDirectory, directory, fileName);
      await this.prisma.db.backup.update({
        where: { id: row.id },
        data: {
          status: 'SUCCEEDED',
          finishedAt,
          sizeBytes: BigInt(size),
          checksumSha256: checksum,
          copiedTo: copy.copiedTo,
          copyError: copy.error,
        },
      });
      await this.audit.log(
        {
          action: 'backup.create',
          actorUserId: actor.userId,
          entityType: 'backup',
          entityId: row.id,
          after: { type, fileName, directory, sizeBytes: size, schemaVersion, copiedTo: copy.copiedTo, copyError: copy.error },
        },
        meta,
      );
      if (type === 'AUTOMATIC') await this.pruneAutomatic(settings.automatic.keep, settings.copyDirectory);
      this.logger.log(`Sauvegarde ${type} réussie : ${finalPath} (${size} octets)`);
      return this.get(row.id);
    } catch (error) {
      await removeQuietly(partialPath);
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.db.backup
        .update({ where: { id: row.id }, data: { status: 'FAILED', finishedAt: new Date(), error: message.slice(0, 2000) } })
        .catch(() => undefined);
      await this.audit
        .log({ action: 'backup.failed', actorUserId: actor.userId, entityType: 'backup', entityId: row.id, metadata: { type, error: message } }, meta)
        .catch(() => undefined);
      this.logger.error(`Échec de la sauvegarde ${type} : ${message}`);
      if (type === 'AUTOMATIC') this.lastAutomaticFailureAt = new Date();
      throw new UnprocessableEntityException(`La sauvegarde a échoué : ${message}`);
    }
  }

  private async copyToSecondary(
    copyDirectory: string | null,
    directory: string,
    fileName: string,
  ): Promise<{ copiedTo: string | null; error: string | null }> {
    if (!copyDirectory) return { copiedTo: null, error: null };
    try {
      const check = await checkDirectory(copyDirectory);
      if (!check.writable) throw new Error(check.error ?? `Dossier ${copyDirectory} inutilisable`);
      const target = join(copyDirectory, fileName);
      const partial = `${target}.${randomBytes(3).toString('hex')}.partial`;
      await copyFile(join(directory, fileName), partial);
      await rename(partial, target);
      await copyFile(manifestPath(directory, fileName), manifestPath(copyDirectory, fileName));
      return { copiedTo: target, error: null };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Copie de la sauvegarde vers ${copyDirectory} impossible : ${message}`);
      return { copiedTo: null, error: `Copie vers ${copyDirectory} impossible : ${message}` };
    }
  }

  /** Ne garde que les N dernières sauvegardes automatiques (jamais les manuelles). */
  private async pruneAutomatic(keep: number, copyDirectory: string | null): Promise<void> {
    const automatic = await this.prisma.db.backup.findMany({
      where: { type: 'AUTOMATIC', scope: 'FULL', status: { in: ['SUCCEEDED', 'VERIFIED', 'CORRUPTED'] } },
      orderBy: { startedAt: 'desc' },
    });
    for (const old of automatic.slice(keep)) {
      await this.deleteFiles(old.directory, old.fileName);
      if (copyDirectory) await this.deleteFiles(copyDirectory, old.fileName);
      await this.prisma.db.backup.delete({ where: { id: old.id } }).catch(() => undefined);
    }
    const failures = await this.prisma.db.backup.findMany({
      where: { type: 'AUTOMATIC', status: 'FAILED' },
      orderBy: { startedAt: 'desc' },
      select: { id: true },
    });
    const stale = failures.slice(KEEP_AUTOMATIC_FAILURES).map((f) => f.id);
    if (stale.length > 0) await this.prisma.db.backup.deleteMany({ where: { id: { in: stale } } });
  }

  private async deleteFiles(directory: string, fileName: string): Promise<void> {
    await removeQuietly(join(directory, fileName));
    await removeQuietly(manifestPath(directory, fileName));
  }

  // ---------------------------------------------------------------------------
  // Export d'une compétition
  // ---------------------------------------------------------------------------

  exportCompetition(competitionId: string, actor: Actor, meta?: RequestMeta): Promise<BackupDto> {
    return this.runExclusive('export de compétition', async () => {
      const competition = await this.prisma.db.competition.findUnique({ where: { id: competitionId }, select: { id: true, name: true } });
      if (!competition) throw new NotFoundException('Compétition introuvable');
      const settings = await this.getSettings();
      const directory = settings.directory;
      const startedAt = new Date();
      const fileName = competitionExportFileName(competition.name, startedAt);
      const schemaVersion = await this.schemaVersion();
      const row = await this.prisma.db.backup.create({
        data: {
          type: 'MANUAL',
          scope: 'COMPETITION',
          status: 'RUNNING',
          competitionId,
          competitionName: competition.name,
          directory,
          fileName,
          schemaVersion,
          appVersion: APP_VERSION,
          startedAt,
          createdById: actor.userId,
        },
      });
      try {
        const check = await checkDirectory(directory);
        if (!check.writable) throw new Error(check.error ?? `Dossier ${directory} inutilisable`);
        const { json, counts } = await buildCompetitionExport(this.prisma.db, competitionId, {
          exportedAt: startedAt.toISOString(),
          appVersion: APP_VERSION,
          schemaVersion,
          serverId: this.identity.serverId || null,
          competition: { id: competition.id, name: competition.name },
        });
        const path = join(directory, fileName);
        await writeFileAtomic(path, json);
        const size = (await stat(path)).size;
        const checksum = await sha256File(path);
        const finishedAt = new Date();
        await writeManifest(directory, {
          format: MANIFEST_FORMAT,
          formatVersion: MANIFEST_VERSION,
          id: row.id,
          type: 'MANUAL',
          scope: 'COMPETITION',
          competitionId,
          competitionName: competition.name,
          fileName,
          sizeBytes: size,
          checksumSha256: checksum,
          schemaVersion,
          appVersion: APP_VERSION,
          serverId: this.identity.serverId || null,
          startedAt: startedAt.toISOString(),
          finishedAt: finishedAt.toISOString(),
          createdBy: actor.userId ? { id: actor.userId, displayName: actor.displayName ?? '' } : null,
          pgDumpVersion: null,
        });
        const copy = await this.copyToSecondary(settings.copyDirectory, directory, fileName);
        await this.prisma.db.backup.update({
          where: { id: row.id },
          data: { status: 'SUCCEEDED', finishedAt, sizeBytes: BigInt(size), checksumSha256: checksum, copiedTo: copy.copiedTo, copyError: copy.error },
        });
        await this.audit.log(
          {
            action: 'backup.competition_export',
            actorUserId: actor.userId,
            entityType: 'backup',
            entityId: row.id,
            competitionId,
            after: { fileName, directory, sizeBytes: size, counts },
          },
          meta,
        );
        return this.get(row.id);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await removeQuietly(join(directory, fileName));
        await this.prisma.db.backup
          .update({ where: { id: row.id }, data: { status: 'FAILED', finishedAt: new Date(), error: message.slice(0, 2000) } })
          .catch(() => undefined);
        await this.audit
          .log({ action: 'backup.failed', actorUserId: actor.userId, entityType: 'backup', entityId: row.id, competitionId, metadata: { scope: 'COMPETITION', error: message } }, meta)
          .catch(() => undefined);
        throw new UnprocessableEntityException(`L'export a échoué : ${message}`);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Vérification
  // ---------------------------------------------------------------------------

  /** Migrations enregistrées dans un fichier de sauvegarde complète. */
  async dumpMigrations(path: string): Promise<string[]> {
    const result = await this.tools.run(
      'pg_restore',
      ['--data-only', '--table=_prisma_migrations', '--file=-', path],
      { env: pgEnv(this.connection), timeoutMs: 120_000 },
    );
    return parseMigrationsFromCopy(result.stdout);
  }

  verify(id: string, trialRestore: boolean, actor: Actor, meta?: RequestMeta): Promise<BackupVerificationDto> {
    return this.runExclusive('vérification', () => this.verifyUnlocked(id, trialRestore, actor, meta));
  }

  async verifyUnlocked(id: string, trialRestore: boolean, actor: Actor, meta?: RequestMeta): Promise<BackupVerificationDto> {
    const row = await this.findRow(id);
    if (row.status === 'RUNNING') throw new ConflictException('Sauvegarde en cours : attendez la fin avant de la vérifier.');
    if (row.status === 'FAILED') throw new UnprocessableEntityException('Cette sauvegarde a échoué : il n’y a rien à vérifier.');
    const path = join(row.directory, row.fileName);
    const problems: string[] = [];
    let checksumOk: boolean | null = null;
    let entries: number | null = null;
    let trial: BackupVerificationDto['trialRestore'] = null;
    let damaged = false;
    let schemaVersion = row.schemaVersion;

    if (!existsSync(path)) {
      problems.push(`Fichier absent : ${path}`);
      damaged = true;
    } else {
      const checksum = await sha256File(path);
      checksumOk = row.checksumSha256 ? checksum === row.checksumSha256 : null;
      if (checksumOk === false) {
        problems.push('Empreinte SHA-256 différente : le fichier a été modifié ou abîmé depuis la sauvegarde.');
        damaged = true;
      }
      if (row.scope === 'FULL') {
        const env = pgEnv(this.connection);
        try {
          const list = await this.tools.run('pg_restore', ['--list', path], { env, timeoutMs: 120_000 });
          entries = list.stdout.split(/\r?\n/).filter((line) => /^\d+;/.test(line)).length;
          // Lecture complète des données (décompression de chaque bloc).
          await this.tools.run('pg_restore', [`--file=${devNull}`, path], { env, timeoutMs: DUMP_TIMEOUT_MS });
          const migrations = await this.dumpMigrations(path);
          const dumpVersion = migrations.at(-1) ?? null;
          if (dumpVersion && dumpVersion !== schemaVersion) schemaVersion = dumpVersion;
          if (!dumpVersion) problems.push('Aucune version de schéma trouvée dans la sauvegarde.');
        } catch (error) {
          problems.push(`Lecture du fichier impossible : ${error instanceof Error ? error.message : String(error)}`);
          damaged = true;
        }
        if (!damaged && trialRestore) {
          trial = await this.trialRestore(path);
          if (!trial.ok) {
            problems.push(`Restauration d'essai échouée : ${trial.error ?? 'erreur inconnue'}`);
            if (!trial.error?.includes('CREATEDB')) damaged = true;
          }
        }
      } else {
        try {
          const { readFile } = await import('node:fs/promises');
          const parsed = JSON.parse(await readFile(path, 'utf8')) as { format?: string; tables?: Record<string, unknown[]> };
          if (parsed.format !== COMPETITION_EXPORT_FORMAT || !parsed.tables) throw new Error('format inattendu');
          entries = Object.values(parsed.tables).reduce((sum, rows) => sum + (Array.isArray(rows) ? rows.length : 0), 0);
        } catch (error) {
          problems.push(`Export illisible : ${error instanceof Error ? error.message : String(error)}`);
          damaged = true;
        }
      }
    }

    await this.prisma.db.backup.update({
      where: { id },
      data: {
        status: damaged ? 'CORRUPTED' : 'VERIFIED',
        verifiedAt: new Date(),
        schemaVersion,
        error: damaged ? problems.join(' ').slice(0, 2000) : row.error,
      },
    });
    await this.audit.log(
      {
        action: damaged ? 'backup.verify_failed' : 'backup.verify',
        actorUserId: actor.userId,
        entityType: 'backup',
        entityId: id,
        metadata: { fileName: row.fileName, checksumOk, entries, trialRestore: trial ? { ok: trial.ok, durationMs: trial.durationMs } : null, problems },
      },
      meta,
    );
    return { backup: await this.get(id), checksumOk, entries, trialRestore: trial, problems };
  }

  /**
   * Restauration d'essai dans une base temporaire, supprimée ensuite : prouve
   * que la sauvegarde se restaure, sans toucher aux données en service.
   */
  async trialRestore(path: string): Promise<NonNullable<BackupVerificationDto['trialRestore']>> {
    const started = performance.now();
    const database = `wcp_essai_${randomBytes(5).toString('hex')}`;
    const admin = new pg.Client({ ...this.clientConfig(), database: this.connection.database });
    await admin.connect();
    try {
      try {
        await admin.query(`CREATE DATABASE ${quoteIdent(database)}`);
      } catch (error) {
        return {
          ok: false,
          durationMs: Math.round(performance.now() - started),
          counts: {},
          error: `Base temporaire impossible à créer (droit CREATEDB de l'utilisateur PostgreSQL ?) : ${error instanceof Error ? error.message : String(error)}`,
        };
      }
      try {
        // La base neuve contient déjà un schéma public vide : la sauvegarde le recrée.
        const trial = new pg.Client({ ...this.clientConfig(), database });
        await trial.connect();
        await trial.query(`DROP SCHEMA IF EXISTS ${quoteIdent(this.connection.schema)} CASCADE`);
        await trial.end();
        await this.tools.run(
          'pg_restore',
          ['--no-owner', '--no-privileges', '--single-transaction', '--exit-on-error', `--dbname=${database}`, path],
          { env: pgEnv(this.connection, database), timeoutMs: DUMP_TIMEOUT_MS },
        );
        const check = new pg.Client({ ...this.clientConfig(), database });
        await check.connect();
        const counts: Record<string, number> = {};
        try {
          for (const table of TRIAL_COUNT_TABLES) {
            const result = await check.query<{ n: number }>(
              `SELECT COUNT(*)::int AS n FROM ${quoteIdent(this.connection.schema)}.${quoteIdent(table)}`,
            );
            counts[table] = result.rows[0]?.n ?? 0;
          }
        } finally {
          await check.end();
        }
        return { ok: true, durationMs: Math.round(performance.now() - started), counts, error: null };
      } catch (error) {
        return {
          ok: false,
          durationMs: Math.round(performance.now() - started),
          counts: {},
          error: error instanceof Error ? error.message : String(error),
        };
      } finally {
        await admin.query(`DROP DATABASE IF EXISTS ${quoteIdent(database)} WITH (FORCE)`).catch((error: unknown) =>
          this.logger.warn(`Base d'essai ${database} non supprimée : ${String(error)}`),
        );
      }
    } finally {
      await admin.end();
    }
  }

  clientConfig(): pg.ClientConfig {
    return {
      host: this.connection.host,
      port: Number(this.connection.port),
      user: this.connection.user,
      password: this.connection.password,
      database: this.connection.database,
      application_name: 'wushu-competition-pro-sauvegarde',
    };
  }

  // ---------------------------------------------------------------------------
  // Historique : dossier ↔ base
  // ---------------------------------------------------------------------------

  /**
   * Relit les manifestes du dossier : les sauvegardes copiées depuis ailleurs
   * ou faites après la sauvegarde restaurée réapparaissent dans l'historique.
   * Les fichiers .dump sans manifeste (copiés à la main) sont inspectés et
   * ajoutés comme « importés ».
   */
  async rescan(directory?: string): Promise<{ added: number; updated: number; imported: number }> {
    const dir = directory ?? (await this.getSettings()).directory;
    let names: string[];
    try {
      names = await readdir(dir);
    } catch (error) {
      throw new UnprocessableEntityException(describeFsError(error, dir));
    }
    let added = 0;
    let updated = 0;
    let imported = 0;
    const manifests = names.filter((name) => name.endsWith(MANIFEST_SUFFIX));
    for (const name of manifests) {
      const manifest = await readManifest(join(dir, name));
      if (!manifest || !existsSync(join(dir, manifest.fileName))) continue;
      const result = await this.upsertFromManifest(dir, manifest);
      if (result === 'added') added += 1;
      if (result === 'updated') updated += 1;
    }
    const withManifest = new Set(manifests.map((name) => name.slice(0, -MANIFEST_SUFFIX.length)));
    for (const name of names.filter((n) => n.endsWith('.dump') && !withManifest.has(n))) {
      const known = await this.prisma.db.backup.findUnique({ where: { directory_fileName: { directory: dir, fileName: name } } });
      if (known) continue;
      if (await this.importDump(dir, name).catch(() => false)) imported += 1;
    }
    return { added, updated, imported };
  }

  private async upsertFromManifest(directory: string, manifest: BackupManifest): Promise<'added' | 'updated' | 'unchanged'> {
    const existing = await this.prisma.db.backup.findUnique({
      where: { directory_fileName: { directory, fileName: manifest.fileName } },
    });
    const competitionExists = manifest.competitionId
      ? (await this.prisma.db.competition.count({ where: { id: manifest.competitionId } })) > 0
      : false;
    const userExists = manifest.createdBy
      ? (await this.prisma.db.user.count({ where: { id: manifest.createdBy.id } })) > 0
      : false;
    if (existing) {
      if (existing.status === 'RUNNING' || existing.status === 'FAILED') {
        // Ligne restaurée « en cours » (la sauvegarde s'est terminée après l'instantané).
        await this.prisma.db.backup.update({
          where: { id: existing.id },
          data: {
            status: 'SUCCEEDED',
            finishedAt: new Date(manifest.finishedAt),
            sizeBytes: BigInt(manifest.sizeBytes),
            checksumSha256: manifest.checksumSha256,
            error: null,
          },
        });
        return 'updated';
      }
      return 'unchanged';
    }
    const idTaken = (await this.prisma.db.backup.count({ where: { id: manifest.id } })) > 0;
    await this.prisma.db.backup.create({
      data: {
        ...(idTaken ? {} : { id: manifest.id }),
        type: manifest.type as BackupType,
        scope: manifest.scope,
        status: 'SUCCEEDED',
        competitionId: competitionExists ? manifest.competitionId : null,
        competitionName: manifest.competitionName,
        directory,
        fileName: manifest.fileName,
        sizeBytes: BigInt(manifest.sizeBytes),
        checksumSha256: manifest.checksumSha256,
        schemaVersion: manifest.schemaVersion,
        appVersion: manifest.appVersion,
        startedAt: new Date(manifest.startedAt),
        finishedAt: new Date(manifest.finishedAt),
        createdById: userExists ? manifest.createdBy?.id : null,
      },
    });
    return 'added';
  }

  /** Inspecte un fichier .dump sans manifeste et l'ajoute à l'historique. */
  async importDump(directory: string, fileName: string, actor: Actor = { userId: null, displayName: null }): Promise<boolean> {
    const path = join(directory, fileName);
    const env = pgEnv(this.connection);
    await this.tools.run('pg_restore', ['--list', path], { env, timeoutMs: 120_000 });
    const migrations = await this.dumpMigrations(path);
    const size = (await stat(path)).size;
    const checksum = await sha256File(path);
    const fileDate = (await stat(path)).mtime;
    const id = await this.prisma.db.$transaction(async (tx) => {
      const created = await tx.backup.create({
        data: {
          type: 'IMPORTED',
          scope: 'FULL',
          status: 'SUCCEEDED',
          directory,
          fileName,
          sizeBytes: BigInt(size),
          checksumSha256: checksum,
          schemaVersion: migrations.at(-1) ?? null,
          appVersion: null,
          startedAt: fileDate,
          finishedAt: fileDate,
          createdById: actor.userId,
        },
      });
      return created.id;
    });
    await writeManifest(directory, {
      format: MANIFEST_FORMAT,
      formatVersion: MANIFEST_VERSION,
      id,
      type: 'IMPORTED',
      scope: 'FULL',
      competitionId: null,
      competitionName: null,
      fileName,
      sizeBytes: size,
      checksumSha256: checksum,
      schemaVersion: migrations.at(-1) ?? null,
      appVersion: 'inconnue',
      serverId: null,
      startedAt: fileDate.toISOString(),
      finishedAt: fileDate.toISOString(),
      createdBy: actor.userId ? { id: actor.userId, displayName: actor.displayName ?? '' } : null,
      pgDumpVersion: null,
    }).catch(() => undefined);
    return true;
  }

  /** Fichier envoyé depuis le navigateur (clé USB d'un autre poste, par exemple). */
  async importUploaded(tmpPath: string, originalName: string, actor: Actor, meta?: RequestMeta): Promise<BackupDto> {
    return this.runExclusive('import de sauvegarde', async () => {
      const settings = await this.getSettings();
      const safeName = basename(originalName).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+/, '') || 'sauvegarde.dump';
      const fileName = safeName.endsWith('.dump') ? safeName : `${safeName}.dump`;
      const target = join(settings.directory, existsSync(join(settings.directory, fileName)) ? `${Date.now()}-${fileName}` : fileName);
      try {
        await copyFile(tmpPath, target);
      } finally {
        await removeQuietly(tmpPath);
      }
      try {
        await this.importDump(settings.directory, basename(target), actor);
      } catch (error) {
        await removeQuietly(target);
        throw new UnprocessableEntityException(
          `Ce fichier n'est pas une sauvegarde complète lisible : ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      const row = await this.prisma.db.backup.findUniqueOrThrow({
        where: { directory_fileName: { directory: settings.directory, fileName: basename(target) } },
      });
      await this.audit.log(
        { action: 'backup.import', actorUserId: actor.userId, entityType: 'backup', entityId: row.id, after: { fileName: row.fileName, schemaVersion: row.schemaVersion } },
        meta,
      );
      return this.get(row.id);
    });
  }

  async remove(id: string, auth: AuthContext, meta: RequestMeta): Promise<void> {
    await this.runExclusive('suppression', async () => {
      const row = await this.findRow(id);
      if (row.status === 'RUNNING') throw new ConflictException('Sauvegarde en cours : impossible de la supprimer.');
      await this.deleteFiles(row.directory, row.fileName);
      await this.prisma.db.backup.delete({ where: { id } });
      await this.audit.log(
        { action: 'backup.delete', actorUserId: auth.user.id, entityType: 'backup', entityId: id, before: { fileName: row.fileName, directory: row.directory, type: row.type } },
        meta,
      );
    });
  }

  async filePath(id: string): Promise<{ path: string; fileName: string; contentType: string }> {
    const row = await this.findRow(id);
    const path = join(row.directory, row.fileName);
    if (!existsSync(path)) throw new NotFoundException('Fichier de sauvegarde absent du dossier');
    return {
      path,
      fileName: row.fileName,
      contentType: row.scope === 'COMPETITION' ? 'application/json' : 'application/octet-stream',
    };
  }

  /** Utilisé par le planificateur : délai depuis le dernier échec automatique. */
  get automaticFailureAt(): Date | null {
    return this.lastAutomaticFailureAt;
  }

  internalError(message: string): never {
    throw new InternalServerErrorException(message);
  }
}

function samePath(a: string, b: string): boolean {
  const norm = (p: string) => p.replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();
  return norm(a) === norm(b);
}

export interface AlertInput {
  settings: BackupSettingsDto;
  directory: BackupDirectoryCheckDto;
  copyDirectory: BackupDirectoryCheckDto | null;
  toolsError: string | null;
  lastSuccess: BackupDto | null;
  lastFailure: BackupDto | null;
  schedulerEnabled: boolean;
  serverStartedAt: Date;
  now: Date;
}

/** Alertes de la page Sauvegardes (fonction pure, testée unitairement). */
export function buildAlerts(input: AlertInput): BackupAlertDto[] {
  const alerts: BackupAlertDto[] = [];
  if (input.toolsError) alerts.push({ level: 'error', message: `Sauvegarde impossible : ${input.toolsError}` });
  if (!input.directory.writable) {
    alerts.push({ level: 'error', message: `Dossier de sauvegarde inutilisable : ${input.directory.error ?? input.directory.path}` });
  } else if (input.directory.freeBytes !== null && input.directory.freeBytes < LOW_FREE_BYTES) {
    alerts.push({
      level: 'warning',
      message: `Peu d'espace libre dans le dossier de sauvegarde (${Math.round(input.directory.freeBytes / (1024 * 1024))} Mo).`,
    });
  }
  if (input.copyDirectory && !input.copyDirectory.writable) {
    alerts.push({
      level: 'warning',
      message: `Dossier de copie indisponible (clé USB ou dossier réseau) : ${input.copyDirectory.error ?? input.copyDirectory.path}`,
    });
  }
  const failureAt = input.lastFailure ? new Date(input.lastFailure.startedAt).getTime() : 0;
  const successAt = input.lastSuccess ? new Date(input.lastSuccess.startedAt).getTime() : 0;
  if (input.lastFailure && failureAt > successAt) {
    alerts.push({ level: 'error', message: `La dernière sauvegarde a échoué : ${input.lastFailure.error ?? 'erreur inconnue'}` });
  }
  if (input.lastSuccess?.copyError) {
    alerts.push({ level: 'warning', message: input.lastSuccess.copyError });
  }
  if (!input.settings.automatic.enabled || !input.schedulerEnabled) {
    alerts.push({ level: 'info', message: 'Sauvegardes automatiques désactivées.' });
  } else {
    const intervalMs = input.settings.automatic.intervalMinutes * 60_000;
    const reference = Math.max(successAt, input.serverStartedAt.getTime());
    if (input.now.getTime() - reference > 2 * intervalMs + 60_000) {
      alerts.push({
        level: 'warning',
        message: input.lastSuccess
          ? `Aucune sauvegarde réussie depuis le ${new Date(successAt).toLocaleString('fr-FR')}.`
          : 'Aucune sauvegarde réussie pour l’instant.',
      });
    }
  }
  return alerts;
}

export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
