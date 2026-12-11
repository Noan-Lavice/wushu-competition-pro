import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { createPrismaClient } from '../index.js';
import { seedDatabase } from './seed.js';

const rootEnv = resolve(import.meta.dirname, '../../../../.env');
if (existsSync(rootEnv)) loadEnv({ path: rootEnv, quiet: true });

const prisma = createPrismaClient({ url: process.env.DATABASE_URL ?? '' });

try {
  const result = await seedDatabase(prisma, {
    adminUsername: process.env.ADMIN_INITIAL_USERNAME || 'admin',
    adminPassword: process.env.ADMIN_INITIAL_PASSWORD || undefined,
  });
  console.log(`✔ ${result.permissions} permissions et ${result.roles} rôles système synchronisés.`);
  if (result.admin.created) {
    console.log(`✔ Compte administrateur créé : « ${result.admin.username} ».`);
    if (result.admin.generatedPassword) {
      console.log('');
      console.log('  Mot de passe initial (affiché une seule fois, à changer à la première connexion) :');
      console.log(`  ${result.admin.generatedPassword}`);
      console.log('');
    } else {
      console.log('  Mot de passe : valeur de ADMIN_INITIAL_PASSWORD (changement imposé à la première connexion).');
    }
  } else {
    console.log(`ℹ ${result.admin.reason}`);
  }
} catch (error) {
  console.error('✖ Échec du seed :', error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
