import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';
import { config as loadEnv } from 'dotenv';

const ROOT = resolve(import.meta.dirname, '../..');
if (existsSync(resolve(ROOT, '.env'))) loadEnv({ path: resolve(ROOT, '.env'), quiet: true });

const PORT = 4100;
export const HTTPS_PORT = 4143;
export const MOBILE_WEB_PORT = 4200;
// Sauvegardes et certificats de la suite : dossier temporaire propre à chaque lancement.
const E2E_DATA_DIR = resolve(tmpdir(), `wcp-e2e-${process.pid}`);
const baseDb = new URL(
  process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? 'postgresql://localhost/wcp',
);
baseDb.pathname = '/wcp_e2e';

// Navigateur : Chrome installé sur la machine si présent, sinon Chromium de Playwright.
const chromePath =
  process.env.PLAYWRIGHT_CHROME_PATH ??
  (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);

export default defineConfig({
  testDir: './specs',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'fr-FR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: chromePath ? { executablePath: chromePath } : {},
  },
  webServer: [
    {
      // Le vrai serveur de production : API + interface exportée, même port.
      command: 'node --enable-source-maps ../../apps/server/dist/main.js',
      url: `http://127.0.0.1:${PORT}/api/system/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: 'production',
        DATABASE_URL: baseDb.toString(),
        SERVER_HOST: '127.0.0.1',
        SERVER_PORT: String(PORT),
        // L'application mobile dans sa version navigateur de test est servie sur
        // une autre origine : elle doit être autorisée (l'application installée
        // n'est pas concernée par CORS).
        CORS_ORIGINS: `http://127.0.0.1:${MOBILE_WEB_PORT}`,
        // Tous les « appareils » simulés partagent l'adresse 127.0.0.1 : la limite
        // de connexions par minute (30 par défaut) est relevée pour la suite complète.
        // La limite elle-même est couverte par les tests d'intégration du serveur.
        LOGIN_RATE_LIMIT_PER_MINUTE: '300',
        // Phase 7 : HTTPS local (autorité créée au premier démarrage) et sauvegardes.
        HTTPS_ENABLED: 'true',
        HTTPS_PORT: String(HTTPS_PORT),
        DATA_DIR: E2E_DATA_DIR,
        BACKUP_SCHEDULER: 'false',
      },
    },
    {
      // Application mobile (version navigateur de test, construite par « pnpm --filter @wcp/mobile build:web »).
      command: 'node scripts/serve-mobile-web.mjs',
      url: `http://127.0.0.1:${MOBILE_WEB_PORT}/`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: { MOBILE_WEB_PORT: String(MOBILE_WEB_PORT) },
    },
  ],
});
