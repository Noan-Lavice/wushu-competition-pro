import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';
import { config as loadEnv } from 'dotenv';

const ROOT = resolve(import.meta.dirname, '../..');
if (existsSync(resolve(ROOT, '.env'))) loadEnv({ path: resolve(ROOT, '.env'), quiet: true });

const PORT = 4100;
const baseDb = new URL(process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? 'postgresql://localhost/wcp');
baseDb.pathname = '/wcp_e2e';

// Navigateur : Chrome installé sur la machine si présent, sinon Chromium de Playwright.
const chromePath = process.env.PLAYWRIGHT_CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);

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
  webServer: {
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
      CORS_ORIGINS: '',
    },
  },
});
