import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import pg from 'pg';

/**
 * Application des migrations SQL versionnées (dossier prisma/migrations) sans
 * l'outil en ligne de commande Prisma : le paquet installé sous Windows n'a
 * ainsi ni moteur de migration ni téléchargement à embarquer.
 *
 * Le suivi utilise la même table `_prisma_migrations` et la même empreinte
 * (SHA-256 du fichier migration.sql) que `prisma migrate deploy` : les deux
 * outils voient le même état et peuvent être utilisés l'un après l'autre.
 * Chaque migration est appliquée dans une transaction : en cas d'erreur, la
 * base reste dans l'état précédent.
 */

/** Dossier des migrations livré avec le paquet (dist/ → ../prisma/migrations). */
export const MIGRATIONS_DIR = resolve(import.meta.dirname, '../prisma/migrations');

/** Même verrou consultatif que Prisma Migrate : un seul migrateur à la fois. */
const ADVISORY_LOCK_ID = 72707369;

export interface MigrationFile {
  name: string;
  checksum: string;
  sql: string;
}

export interface AppliedMigration {
  name: string;
  checksum: string;
  finishedAt: Date | null;
  rolledBackAt: Date | null;
}

export interface MigrationStatus {
  /** Migrations connues du logiciel, dans l'ordre. */
  local: string[];
  /** Migrations terminées dans la base. */
  applied: string[];
  /** Migrations du logiciel pas encore appliquées. */
  pending: string[];
  /** Migrations présentes dans la base mais inconnues du logiciel (base plus récente). */
  unknown: string[];
  /** Migrations commencées puis restées en échec dans la base. */
  failed: string[];
  /** Migrations appliquées dont le fichier a changé depuis. */
  modified: string[];
  /** Dernière migration terminée (version du schéma), ou null si base vide. */
  latestApplied: string | null;
}

export interface ApplyMigrationsResult {
  applied: string[];
  status: MigrationStatus;
}

export class MigrationError extends Error {
  constructor(
    message: string,
    readonly code: 'DATABASE_NEWER' | 'FAILED_MIGRATION' | 'MIGRATION_ERROR',
  ) {
    super(message);
    this.name = 'MigrationError';
  }
}

/** Empreinte identique à celle de Prisma : SHA-256 hexadécimal du fichier. */
export function migrationChecksum(content: Buffer | string): string {
  return createHash('sha256').update(content).digest('hex');
}

/** Lit les migrations du dossier, triées par nom (horodatage en préfixe). */
export function readMigrationFiles(dir: string = MIGRATIONS_DIR): MigrationFile[] {
  if (!existsSync(dir)) throw new Error(`Dossier des migrations introuvable : ${dir}`);
  return readdirSync(dir)
    .filter((name) => statSync(join(dir, name)).isDirectory() && existsSync(join(dir, name, 'migration.sql')))
    .sort()
    .map((name) => {
      const content = readFileSync(join(dir, name, 'migration.sql'));
      return { name, checksum: migrationChecksum(content), sql: content.toString('utf8') };
    });
}

type Queryable = Pick<pg.Client, 'query'>;

async function migrationsTableExists(client: Queryable): Promise<boolean> {
  const { rows } = await client.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = current_schema() AND table_name = '_prisma_migrations'
     ) AS "exists"`,
  );
  return rows[0]?.exists ?? false;
}

async function readApplied(client: Queryable): Promise<AppliedMigration[]> {
  if (!(await migrationsTableExists(client))) return [];
  const { rows } = await client.query<{
    migration_name: string;
    checksum: string;
    finished_at: Date | null;
    rolled_back_at: Date | null;
  }>(`SELECT migration_name, checksum, finished_at, rolled_back_at FROM "_prisma_migrations" ORDER BY started_at, migration_name`);
  return rows.map((row) => ({
    name: row.migration_name,
    checksum: row.checksum,
    finishedAt: row.finished_at,
    rolledBackAt: row.rolled_back_at,
  }));
}

export function compareMigrations(local: MigrationFile[], applied: AppliedMigration[]): MigrationStatus {
  const live = applied.filter((m) => m.rolledBackAt === null);
  const done = live.filter((m) => m.finishedAt !== null);
  const doneNames = new Set(done.map((m) => m.name));
  const localNames = new Set(local.map((m) => m.name));
  const sortedDone = [...doneNames].sort();
  return {
    local: local.map((m) => m.name),
    applied: sortedDone,
    pending: local.filter((m) => !doneNames.has(m.name)).map((m) => m.name),
    unknown: sortedDone.filter((name) => !localNames.has(name)),
    failed: live.filter((m) => m.finishedAt === null).map((m) => m.name),
    modified: local
      .filter((m) => done.some((d) => d.name === m.name && d.checksum !== m.checksum))
      .map((m) => m.name),
    latestApplied: sortedDone.at(-1) ?? null,
  };
}

/** État des migrations d'une base, sans rien modifier. */
export async function migrationStatus(
  connectionString: string,
  dir: string = MIGRATIONS_DIR,
): Promise<MigrationStatus> {
  const client = new pg.Client({ connectionString: stripPrismaParams(connectionString) });
  await client.connect();
  try {
    return compareMigrations(readMigrationFiles(dir), await readApplied(client));
  } finally {
    await client.end();
  }
}

/**
 * Applique les migrations manquantes. Refuse une base créée par une version
 * plus récente du logiciel (migrations inconnues) ou portant une migration en
 * échec, plutôt que de risquer d'abîmer les données.
 */
export async function applyMigrations(
  connectionString: string,
  options: { dir?: string; log?: (message: string) => void } = {},
): Promise<ApplyMigrationsResult> {
  const dir = options.dir ?? MIGRATIONS_DIR;
  const log = options.log ?? (() => undefined);
  const local = readMigrationFiles(dir);
  const client = new pg.Client({ connectionString: stripPrismaParams(connectionString) });
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [ADVISORY_LOCK_ID]);
    await client.query(`CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      "id" VARCHAR(36) PRIMARY KEY NOT NULL,
      "checksum" VARCHAR(64) NOT NULL,
      "finished_at" TIMESTAMPTZ,
      "migration_name" VARCHAR(255) NOT NULL,
      "logs" TEXT,
      "rolled_back_at" TIMESTAMPTZ,
      "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
      "applied_steps_count" INTEGER NOT NULL DEFAULT 0
    )`);
    const before = compareMigrations(local, await readApplied(client));
    if (before.unknown.length > 0) {
      throw new MigrationError(
        `La base a été créée ou mise à jour par une version plus récente du logiciel (migrations inconnues : ${before.unknown.join(', ')}). Installez cette version plus récente.`,
        'DATABASE_NEWER',
      );
    }
    if (before.failed.length > 0) {
      throw new MigrationError(
        `Une mise à jour précédente de la base a échoué (${before.failed.join(', ')}). Restaurez une sauvegarde avant de continuer.`,
        'FAILED_MIGRATION',
      );
    }
    for (const name of before.modified) {
      log(`Attention : la migration ${name} a été modifiée depuis son application.`);
    }
    const appliedNow: string[] = [];
    for (const migration of local.filter((m) => before.pending.includes(m.name))) {
      log(`Application de la migration ${migration.name}…`);
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO "_prisma_migrations" (id, checksum, migration_name, started_at, applied_steps_count)
           VALUES ($1, $2, $3, now(), 0)`,
          [randomUUID(), migration.checksum, migration.name],
        );
        await client.query(migration.sql);
        await client.query(
          `UPDATE "_prisma_migrations" SET finished_at = now(), applied_steps_count = 1
           WHERE migration_name = $1 AND finished_at IS NULL AND rolled_back_at IS NULL`,
          [migration.name],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        const reason = error instanceof Error ? error.message : String(error);
        throw new MigrationError(
          `Échec de la migration ${migration.name} : ${reason}. La base est restée dans son état précédent.`,
          'MIGRATION_ERROR',
        );
      }
      appliedNow.push(migration.name);
    }
    const status = compareMigrations(local, await readApplied(client));
    return { applied: appliedNow, status };
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [ADVISORY_LOCK_ID]).catch(() => undefined);
    await client.end();
  }
}

/**
 * Retire les paramètres propres à Prisma (`schema=`) que le pilote pg ne
 * comprend pas. Le schéma reste celui de l'utilisateur (public par défaut).
 */
export function stripPrismaParams(connectionString: string): string {
  try {
    const url = new URL(connectionString);
    url.searchParams.delete('schema');
    return url.toString();
  } catch {
    return connectionString;
  }
}
