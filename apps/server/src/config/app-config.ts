import { existsSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

/** Racine du monorepo (apps/server/{src|dist}/config → ../../../..). */
export const REPO_ROOT = resolve(import.meta.dirname, '../../../..');

const booleanFromEnv = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((value) => value === 'true' || value === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL est obligatoire'),
  SERVER_HOST: z.string().default('0.0.0.0'),
  SERVER_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  SERVER_ID: z.string().optional(),
  SESSION_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().min(5).default(480),
  SESSION_ABSOLUTE_TIMEOUT_MINUTES: z.coerce.number().int().min(15).default(1440),
  LOGIN_MAX_FAILED_ATTEMPTS: z.coerce.number().int().min(3).max(50).default(5),
  LOGIN_LOCK_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  LOGIN_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(5).max(1000).default(30),
  SESSION_COOKIE_SECURE: booleanFromEnv,
  CORS_ORIGINS: z
    .string()
    .optional()
    .transform((value) =>
      (value ?? '')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  DATA_DIR: z.string().default('./data'),
  WEB_DIST_DIR: z.string().optional(),
  DISPLAY_DIST_DIR: z.string().optional(),
  /** Dossier des sauvegardes par défaut (modifiable ensuite depuis la page Sauvegardes). */
  BACKUP_DIR: z.string().optional(),
  /** Dossier des outils PostgreSQL (pg_dump, pg_restore). Vide : recherche dans le PATH. */
  PG_BIN_DIR: z.string().optional(),
  /** Sauvegardes automatiques : « false » pour couper le planificateur (désactivé en test). */
  BACKUP_SCHEDULER: z.enum(['true', 'false', '1', '0', '']).optional(),
  /** Applique les migrations manquantes au démarrage (paquet installé). */
  MIGRATE_ON_START: booleanFromEnv,
  /** HTTPS avec l'autorité de certification locale (en plus de HTTP). */
  HTTPS_ENABLED: booleanFromEnv,
  // 0 : port choisi par le système (tests).
  HTTPS_PORT: z.coerce.number().int().min(0).max(65535).default(4443),
  /** Dossier des certificats (autorité locale, certificat serveur). */
  TLS_DIR: z.string().optional(),
  LOG_SQL: booleanFromEnv,
});

export interface AppConfig {
  env: 'development' | 'production' | 'test';
  databaseUrl: string;
  host: string;
  port: number;
  serverId?: string;
  session: {
    idleTimeoutMs: number;
    absoluteTimeoutMs: number;
    cookieSecure: boolean;
  };
  login: {
    maxFailedAttempts: number;
    lockDurationMs: number;
    rateLimitPerMinute: number;
  };
  corsOrigins: string[];
  dataDir: string;
  /** Dossier de l'interface web exportée (servie par le serveur en production). */
  webDistDir: string;
  /** Dossier de l'application des écrans publics exportée (servie sous /ecran). */
  displayDistDir: string;
  backups: {
    /** Dossier par défaut, avant tout réglage depuis l'interface. */
    defaultDirectory: string;
    /** Dossier des outils PostgreSQL, ou null pour le PATH. */
    pgBinDir: string | null;
    schedulerEnabled: boolean;
  };
  migrateOnStart: boolean;
  tls: {
    enabled: boolean;
    port: number;
    directory: string;
  };
  logSql: boolean;
}

export const APP_CONFIG = Symbol('APP_CONFIG');

function resolveFromRoot(path: string): string {
  return isAbsolute(path) ? path : resolve(REPO_ROOT, path);
}

/**
 * Charge la configuration depuis l'environnement (et le fichier .env à la
 * racine s'il existe). Les valeurs passées en paramètre priment : utile pour
 * les tests d'intégration.
 */
export function loadAppConfig(overrides: Record<string, string | undefined> = {}): AppConfig {
  // Paquet installé : la configuration est dans le dossier des données
  // (WCP_ENV_FILE), pas à côté du programme.
  const envFile = process.env.WCP_ENV_FILE ? resolve(process.env.WCP_ENV_FILE) : resolve(REPO_ROOT, '.env');
  if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

  const parsed = envSchema.safeParse({ ...process.env, ...overrides });
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Configuration invalide :\n${details}`);
  }
  const env = parsed.data;
  return {
    env: env.NODE_ENV,
    databaseUrl: env.DATABASE_URL,
    host: env.SERVER_HOST,
    port: env.SERVER_PORT,
    serverId: env.SERVER_ID || undefined,
    session: {
      idleTimeoutMs: env.SESSION_IDLE_TIMEOUT_MINUTES * 60_000,
      absoluteTimeoutMs: env.SESSION_ABSOLUTE_TIMEOUT_MINUTES * 60_000,
      cookieSecure: env.SESSION_COOKIE_SECURE,
    },
    login: {
      maxFailedAttempts: env.LOGIN_MAX_FAILED_ATTEMPTS,
      lockDurationMs: env.LOGIN_LOCK_WINDOW_MINUTES * 60_000,
      rateLimitPerMinute: env.LOGIN_RATE_LIMIT_PER_MINUTE,
    },
    corsOrigins: env.CORS_ORIGINS,
    dataDir: resolveFromRoot(env.DATA_DIR),
    webDistDir: resolveFromRoot(env.WEB_DIST_DIR ?? 'apps/web/out'),
    displayDistDir: resolveFromRoot(env.DISPLAY_DIST_DIR ?? 'apps/public-display/out'),
    backups: {
      defaultDirectory: env.BACKUP_DIR
        ? resolveFromRoot(env.BACKUP_DIR)
        : resolve(resolveFromRoot(env.DATA_DIR), 'sauvegardes'),
      pgBinDir: env.PG_BIN_DIR ? resolveFromRoot(env.PG_BIN_DIR) : null,
      schedulerEnabled:
        env.BACKUP_SCHEDULER === undefined || env.BACKUP_SCHEDULER === ''
          ? env.NODE_ENV !== 'test'
          : env.BACKUP_SCHEDULER === 'true' || env.BACKUP_SCHEDULER === '1',
    },
    migrateOnStart: env.MIGRATE_ON_START,
    tls: {
      enabled: env.HTTPS_ENABLED,
      port: env.HTTPS_PORT,
      directory: env.TLS_DIR ? resolveFromRoot(env.TLS_DIR) : resolve(resolveFromRoot(env.DATA_DIR), 'certificats'),
    },
    logSql: env.LOG_SQL,
  };
}
