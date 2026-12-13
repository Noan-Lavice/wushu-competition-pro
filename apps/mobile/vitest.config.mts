import { defineConfig } from 'vitest/config';

// Logique pure de l'application (formatage, pavé de saisie, client REST).
// Les écrans sont vérifiés par les tests navigateur (tests/e2e/specs/phase5.spec.ts).
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
