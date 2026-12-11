import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { createPrismaClient, type PrismaClient } from '@wcp/database';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';

/**
 * Accès à la base PostgreSQL locale. Expose le client Prisma via `db`.
 */
@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  readonly db: PrismaClient;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.db = createPrismaClient({ url: config.databaseUrl, logQueries: config.logSql });
  }

  async onModuleInit(): Promise<void> {
    await this.db.$connect();
    this.logger.log('Connecté à PostgreSQL');
  }

  async onModuleDestroy(): Promise<void> {
    await this.db.$disconnect();
  }

  /** Vérifie la base et mesure la latence (diagnostic). */
  async ping(): Promise<{ connected: boolean; latencyMs: number | null; version: string | null }> {
    const started = performance.now();
    try {
      const rows = await this.db.$queryRaw<{ version: string }[]>`SELECT version()`;
      return {
        connected: true,
        latencyMs: Math.round((performance.now() - started) * 10) / 10,
        version: rows[0]?.version.split(' ').slice(0, 2).join(' ') ?? null,
      };
    } catch {
      return { connected: false, latencyMs: null, version: null };
    }
  }
}
