import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { defineConfig } from 'prisma/config';

// Le fichier .env est à la racine du monorepo.
const rootEnv = resolve(import.meta.dirname, '../../.env');
if (existsSync(rootEnv)) loadEnv({ path: rootEnv, quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? '',
  },
});
