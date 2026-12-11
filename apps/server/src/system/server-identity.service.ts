import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { PrismaService } from '../prisma/prisma.service.js';

const SERVER_ID_KEY = 'server.id';

/**
 * Identifiant stable du serveur. Il figurera dans le QR code d'appairage
 * (phase 5) : un appareil vérifie ainsi qu'il se reconnecte au bon serveur.
 */
@Injectable()
export class ServerIdentityService implements OnModuleInit {
  private readonly logger = new Logger(ServerIdentityService.name);
  private id = '';
  readonly startedAt = new Date();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onModuleInit(): Promise<void> {
    const existing = await this.prisma.db.systemSetting.findUnique({ where: { key: SERVER_ID_KEY } });
    if (existing && typeof existing.value === 'string') {
      this.id = existing.value;
      return;
    }
    this.id = this.config.serverId ?? randomUUID();
    await this.prisma.db.systemSetting.upsert({
      where: { key: SERVER_ID_KEY },
      create: { key: SERVER_ID_KEY, value: this.id },
      update: { value: this.id },
    });
    this.logger.log(`Identifiant serveur créé : ${this.id}`);
  }

  get serverId(): string {
    return this.id;
  }
}
