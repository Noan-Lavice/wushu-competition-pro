import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { applyMigrations, MigrationError, migrationStatus } from './migrate.js';

/**
 * Met la base à jour (ou affiche son état avec --status) sans l'outil Prisma.
 * Utilisé par le paquet Windows au démarrage et par l'installateur.
 */
const rootEnv = resolve(import.meta.dirname, '../../../.env');
if (!process.env.DATABASE_URL && existsSync(rootEnv)) loadEnv({ path: rootEnv, quiet: true });
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('✖ DATABASE_URL manquante.');
  process.exit(1);
}

try {
  if (process.argv.includes('--status')) {
    const status = await migrationStatus(url);
    console.log(JSON.stringify(status, null, 2));
  } else {
    const result = await applyMigrations(url, { log: (message) => console.log(message) });
    console.log(
      result.applied.length > 0
        ? `✔ ${result.applied.length} migration(s) appliquée(s). Version du schéma : ${result.status.latestApplied}.`
        : `✔ Base déjà à jour. Version du schéma : ${result.status.latestApplied}.`,
    );
  }
} catch (error) {
  console.error(`✖ ${error instanceof MigrationError ? error.message : String(error)}`);
  process.exitCode = 1;
}
