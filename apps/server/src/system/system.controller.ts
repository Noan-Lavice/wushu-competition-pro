import { hostname } from 'node:os';
import { Controller, Get, Inject, NotFoundException, Res } from '@nestjs/common';
import { APP_NAME, APP_VERSION, PERMISSIONS } from '@wcp/shared';
import type { HealthDto, SystemInfoDto, TlsInfoDto } from '@wcp/types';
import type { Response } from 'express';
import { Public, RequirePermissions } from '../auth/decorators.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { TlsService } from '../tls/tls.service.js';
import { firewallStatus } from './firewall.js';
import { listNetworkAddresses } from './network.js';
import { ServerIdentityService } from './server-identity.service.js';

@Controller('system')
export class SystemController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identity: ServerIdentityService,
    private readonly realtime: RealtimeService,
    private readonly tls: TlsService,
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
      hostname: hostname(),
      tls: this.tls.info(),
      firewall: await firewallStatus(),
    };
  }
}

/**
 * Autorité de certification locale, à installer sur les appareils pour que
 * l'adresse HTTPS soit acceptée. Publique : c'est un certificat (pas un
 * secret), et l'appareil n'a pas encore de compte à ce stade.
 */
@Controller('system/certificat')
export class CertificateController {
  constructor(private readonly tls: TlsService) {}

  @Public()
  @Get()
  info(): TlsInfoDto {
    return this.tls.info();
  }

  /** Format PEM (.crt) : Android, iPhone / iPad (profil), navigateurs. */
  @Public()
  @Get('wushu-competition-pro-ac.crt')
  pem(@Res() res: Response): void {
    const authority = this.tls.authority();
    if (!authority) throw new NotFoundException('HTTPS non activé sur ce serveur');
    res.setHeader('Content-Type', 'application/x-x509-ca-cert');
    res.setHeader('Content-Disposition', 'attachment; filename="wushu-competition-pro-ac.crt"');
    res.send(authority.pem);
  }

  /** Format DER (.cer) : Windows (double-clic, magasin « Autorités de certification racines de confiance »). */
  @Public()
  @Get('wushu-competition-pro-ac.cer')
  der(@Res() res: Response): void {
    const authority = this.tls.authority();
    if (!authority) throw new NotFoundException('HTTPS non activé sur ce serveur');
    res.setHeader('Content-Type', 'application/pkix-cert');
    res.setHeader('Content-Disposition', 'attachment; filename="wushu-competition-pro-ac.cer"');
    res.send(authority.der);
  }
}
