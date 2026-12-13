import { existsSync } from 'node:fs';
import type { LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { DISPLAY_APP_PATH } from '@wcp/shared';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';
import { maintenanceMiddleware } from './maintenance/maintenance.middleware.js';
import { MaintenanceService } from './maintenance/maintenance.service.js';
import type { AppConfig } from './config/app-config.js';
import { ConfiguredIoAdapter } from './realtime/io-adapter.js';

export interface CreateAppOptions {
  logger?: false | LogLevel[];
  /** Servir l'interface web exportée (désactivé dans les tests). */
  serveWeb?: boolean;
}

/** Construit l'application (utilisé par main.ts et par les tests d'intégration). */
export async function createApp(config: AppConfig, options: CreateAppOptions = {}): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config), {
    logger: options.logger ?? ['log', 'warn', 'error'],
  });

  app.disable('x-powered-by');
  app.setGlobalPrefix('api');
  app.use(maintenanceMiddleware(app.get(MaintenanceService)));
  app.use(cookieParser());
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          // L'export statique Next.js contient des scripts en ligne.
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'", 'ws:', 'wss:'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'self'"],
        },
      },
      // Réseau local en HTTP : pas de HSTS ni de redirection forcée vers HTTPS
      // (le certificat local est traité en phase 7).
      strictTransportSecurity: false,
      crossOriginOpenerPolicy: false,
      originAgentCluster: false,
    }),
  );
  if (config.corsOrigins.length > 0) {
    app.enableCors({ origin: config.corsOrigins, credentials: true });
  }
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useWebSocketAdapter(new ConfiguredIoAdapter(app, config.corsOrigins));
  app.enableShutdownHooks();

  if (options.serveWeb !== false && existsSync(config.displayDistDir)) {
    app.useStaticAssets(config.displayDistDir, { prefix: DISPLAY_APP_PATH, extensions: ['html'], index: 'index.html' });
  }
  if (options.serveWeb !== false && existsSync(config.webDistDir)) {
    app.useStaticAssets(config.webDistDir, { extensions: ['html'], index: 'index.html' });
  }
  return app;
}
