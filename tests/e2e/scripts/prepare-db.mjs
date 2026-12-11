// Prépare une base dédiée aux tests de bout en bout : recréée à chaque
// exécution, migrée avec les vraies migrations puis initialisée par le seed.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import pg from 'pg';

const ROOT = resolve(import.meta.dirname, '../../..');
const envFile = resolve(ROOT, '.env');
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const baseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
if (!baseUrl) throw new Error('DATABASE_URL requis');
const DB_NAME = 'wcp_e2e';
const adminUrl = new URL(baseUrl);
adminUrl.pathname = '/postgres';
const e2eUrl = new URL(baseUrl);
e2eUrl.pathname = `/${DB_NAME}`;

const client = new pg.Client({ connectionString: adminUrl.toString() });
await client.connect();
await client.query(`DROP DATABASE IF EXISTS "${DB_NAME}" WITH (FORCE)`);
await client.query(`CREATE DATABASE "${DB_NAME}"`);
await client.end();

const dbPkg = resolve(ROOT, 'packages/database');
const env = {
  ...process.env,
  DATABASE_URL: e2eUrl.toString(),
  ADMIN_INITIAL_USERNAME: 'admin',
  ADMIN_INITIAL_PASSWORD: 'AdminInitial2026',
};
execFileSync(resolve(dbPkg, 'node_modules/.bin/prisma'), ['migrate', 'deploy'], { cwd: dbPkg, env, stdio: 'inherit' });
execFileSync(process.execPath, ['dist/seed/run.js'], { cwd: dbPkg, env, stdio: 'inherit' });
console.log(`Base de test prête : ${DB_NAME}`);
