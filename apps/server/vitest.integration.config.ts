import { defineConfig } from 'vitest/config';

/**
 * Tests d'intégration : application NestJS complète + vraie base PostgreSQL.
 * Une base temporaire est créée puis supprimée par test/global-setup.ts.
 */
export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
