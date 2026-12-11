import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import pg from 'pg';
import type { TestProject } from 'vitest/node';

const ROOT = resolve(import.meta.dirname, '../../..');
const DATABASE_PKG = resolve(ROOT, 'packages/database');

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

/**
 * Crée une base PostgreSQL temporaire, y applique les migrations réelles puis
 * le seed, et la supprime à la fin. Les tests n'utilisent jamais la base de
 * développement.
 */
export default async function setup(project: TestProject) {
  const envFile = resolve(ROOT, '.env');
  if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });
  const baseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!baseUrl) throw new Error('DATABASE_URL (ou TEST_DATABASE_URL) requis pour les tests d’intégration');

  const dbName = `wcp_it_${randomBytes(4).toString('hex')}`;
  const adminUrl = new URL(baseUrl);
  adminUrl.pathname = '/postgres';
  const testUrl = new URL(baseUrl);
  testUrl.pathname = `/${dbName}`;

  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${dbName}"`);
  await admin.end();

  execFileSync(resolve(DATABASE_PKG, 'node_modules/.bin/prisma'), ['migrate', 'deploy'], {
    cwd: DATABASE_PKG,
    env: { ...process.env, DATABASE_URL: testUrl.toString() },
    stdio: 'pipe',
  });

  const { createPrismaClient, seedDatabase } = await import('@wcp/database');
  const prisma = createPrismaClient({ url: testUrl.toString() });
  await seedDatabase(prisma, { adminUsername: 'admin', adminPassword: 'AdminInitial2026' });
  await prisma.$disconnect();

  project.provide('databaseUrl', testUrl.toString());

  return async () => {
    const client = new pg.Client({ connectionString: adminUrl.toString() });
    await client.connect();
    await client.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await client.end();
  };
}
