import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

export * from './generated/prisma/client.js';
export { hashPassword, verifyPassword, needsRehash } from './password.js';
export { seedDatabase, type SeedOptions, type SeedResult } from './seed/seed.js';

export interface CreatePrismaClientOptions {
  url: string;
  /** Journalise les requêtes SQL (développement uniquement). */
  logQueries?: boolean;
}

/**
 * Crée un client Prisma connecté à la base PostgreSQL locale via le pilote
 * `pg` (adaptateur Prisma 7). Aucun service externe n'est utilisé.
 */
export function createPrismaClient(options: CreatePrismaClientOptions): PrismaClient {
  if (!options.url) {
    throw new Error('DATABASE_URL manquante : configurez le fichier .env à la racine du projet.');
  }
  const adapter = new PrismaPg({ connectionString: options.url });
  return new PrismaClient({
    adapter,
    log: options.logQueries ? ['query', 'warn', 'error'] : ['warn', 'error'],
  });
}
export {
  applyMigrations,
  compareMigrations,
  migrationChecksum,
  migrationStatus,
  MigrationError,
  MIGRATIONS_DIR,
  readMigrationFiles,
  stripPrismaParams,
  type ApplyMigrationsResult,
  type MigrationStatus,
} from './migrate.js';
