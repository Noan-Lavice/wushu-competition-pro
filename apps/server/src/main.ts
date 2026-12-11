import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { Logger } from '@nestjs/common';
import { APP_NAME, APP_VERSION } from '@wcp/shared';
import { createApp } from './app.factory.js';
import { loadAppConfig } from './config/app-config.js';
import { listNetworkAddresses } from './system/network.js';

const logger = new Logger('Démarrage');

async function bootstrap(): Promise<void> {
  // « pnpm start » passe --production : pas besoin de définir NODE_ENV à la
  // main, ce qui n'est pas portable entre Windows et Linux.
  if (process.argv.includes('--production') && !process.env.NODE_ENV) process.env.NODE_ENV = 'production';
  const config = loadAppConfig();
  const app = await createApp(config);
  await app.listen(config.port, config.host);

  logger.log(`${APP_NAME} ${APP_VERSION} démarré (${config.env})`);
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

bootstrap().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
