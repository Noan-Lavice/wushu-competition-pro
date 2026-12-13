import { Controller, Get, Inject } from '@nestjs/common';
import { APP_NAME, APP_VERSION, PERMISSIONS } from '@wcp/shared';
import type { HealthDto, SystemInfoDto } from '@wcp/types';
import { Public, RequirePermissions } from '../auth/decorators.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { listNetworkAddresses } from './network.js';
import { ServerIdentityService } from './server-identity.service.js';

@Controller('system')
export class SystemController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identity: ServerIdentityService,
    private readonly realtime: RealtimeService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * Point de contrôle public : utilisé par le diagnostic réseau des appareils
   * (« le serveur est-il joignable ? ») sans exiger de connexion.
   */
  @Public()
  @Get('health')
  async health(): Promise<HealthDto> {
    const db = await this.prisma.ping();
    return {
      status: db.connected ? 'ok' : 'degraded',
      serverTime: new Date().toISOString(),
      database: db.connected ? 'up' : 'down',
      serverId: this.identity.serverId,
      appName: APP_NAME,
      version: APP_VERSION,
    };
  }

  /** Heure du serveur (référence pour le chronomètre officiel). */
  @Public()
  @Get('time')
  time(): { serverTime: number } {
    return { serverTime: Date.now() };
  }

  @Get('info')
  @RequirePermissions(PERMISSIONS.SYSTEM_SETTINGS)
  async info(): Promise<SystemInfoDto> {
    return {
      appName: APP_NAME,
      version: APP_VERSION,
      serverId: this.identity.serverId,
      host: this.config.host,
      port: this.config.port,
      startedAt: this.identity.startedAt.toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      platform: `${process.platform} ${process.arch}`,
      database: await this.prisma.ping(),
      addresses: listNetworkAddresses(this.config.port),
      realtime: { connectedClients: this.realtime.connectedClients() },
    };
  }
}
