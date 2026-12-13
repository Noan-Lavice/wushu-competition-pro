import 'reflect-metadata';
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { Logger } from '@nestjs/common';
import { applyMigrations, createPrismaClient, seedDatabase } from '@wcp/database';
import { APP_NAME, APP_VERSION } from '@wcp/shared';
import { createApp } from './app.factory.js';
import { type AppConfig, loadAppConfig } from './config/app-config.js';
import { listNetworkAddresses } from './system/network.js';
import { TlsService } from './tls/tls.service.js';

const logger = new Logger('Démarrage');

/**
 * Paquet Windows : le serveur tourne sans fenêtre, sa sortie est copiée dans
 * un fichier journal (WCP_LOG_FILE). L'ancien journal est gardé (.1) quand il
 * dépasse 10 Mo.
 */
function redirectLogs(path: string | undefined): void {
  if (!path) return;
  mkdirSync(dirname(path), { recursive: true });
  try {
    if (statSync(path).size > 10 * 1024 * 1024) renameSync(path, `${path}.1`);
  } catch {
    // Pas encore de journal.
  }
  const stream = createWriteStream(path, { flags: 'a' });
  for (const target of [process.stdout, process.stderr]) {
    const original = target.write.bind(target);
    target.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
      stream.write(chunk);
      try {
        return (original as (c: string | Uint8Array, ...r: unknown[]) => boolean)(chunk, ...rest);
      } catch {
        return true;
      }
    }) as typeof target.write;
  }
}
redirectLogs(process.env.WCP_LOG_FILE);

async function bootstrap(): Promise<void> {
  // « pnpm start » passe --production : pas besoin de définir NODE_ENV à la
  // main, ce qui n'est pas portable entre Windows et Linux.
  if (process.argv.includes('--production') && !process.env.NODE_ENV) process.env.NODE_ENV = 'production';
  const config = loadAppConfig();
  if (config.migrateOnStart) await migrate(config);
  const app = await createApp(config);
  await app.listen(config.port, config.host);
  const https = await app.get(TlsService).listen(app.getHttpServer(), config.host);

  logger.log(`${APP_NAME} ${APP_VERSION} démarré (${config.env})`);
  if (https) logger.log(`HTTPS (certificat local) sur le port ${config.tls.port}`);
  const lan = listNetworkAddresses(config.port).filter((a) => !a.internal && a.family === 'IPv4');
  logger.log(`Sur cet ordinateur : http://localhost:${config.port}`);
  for (const address of lan) {
    logger.log(`Sur le réseau local (${address.interfaceName}) : ${address.url}`);
  }
  if (lan.length === 0) {
    logger.warn("Aucune adresse réseau local détectée : vérifiez la connexion Wi-Fi ou Ethernet de l'ordinateur.");
  }
  if (!existsSync(config.webDistDir)) {
    logger.warn(
      `Interface web non construite (${config.webDistDir}). En développement, utilisez « pnpm dev » ; sinon « pnpm build ».`,
    );
  }
}

/**
 * Paquet installé : met la base à jour avant de démarrer, puis synchronise
 * permissions et rôles système (nouvelle version du logiciel).
 */
async function migrate(config: AppConfig): Promise<void> {
  const result = await applyMigrations(config.databaseUrl, { log: (message) => logger.log(message) });
  logger.log(`Base à jour (${result.status.latestApplied ?? 'vide'}) ; ${result.applied.length} migration(s) appliquée(s).`);
  const prisma = createPrismaClient({ url: config.databaseUrl });
  try {
    const seed = await seedDatabase(prisma, {
      adminUsername: process.env.ADMIN_INITIAL_USERNAME || 'admin',
      adminPassword: process.env.ADMIN_INITIAL_PASSWORD || undefined,
    });
    if (seed.admin.created && seed.admin.generatedPassword) {
      logger.warn(`Compte administrateur « ${seed.admin.username} » créé. Mot de passe initial : ${seed.admin.generatedPassword}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

bootstrap().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
