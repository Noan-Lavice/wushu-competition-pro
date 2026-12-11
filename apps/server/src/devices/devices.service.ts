import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Device } from '@wcp/database';
import type { DeviceDto } from '@wcp/types';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { SessionEvents } from '../auth/session-events.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';

function toDto(device: Device): DeviceDto {
  return {
    id: device.id,
    name: device.name,
    platform: device.platform,
    kind: device.kind,
    status: device.status,
    lastSeenAt: device.lastSeenAt?.toISOString() ?? null,
    lastIp: device.lastIp,
    createdAt: device.createdAt.toISOString(),
    authorizedAt: device.authorizedAt?.toISOString() ?? null,
    revokedAt: device.revokedAt?.toISOString() ?? null,
  };
}

/**
 * Gestion des appareils autorisés. L'enregistrement des appareils par QR code
 * (appairage) est développé en phase 5 ; cette base fournit l'inventaire,
 * l'autorisation et la révocation (qui coupe immédiatement leurs sessions).
 */
@Injectable()
export class DevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sessionEvents: SessionEvents,
  ) {}

  async list(): Promise<DeviceDto[]> {
    const devices = await this.prisma.db.device.findMany({ orderBy: [{ status: 'asc' }, { createdAt: 'desc' }] });
    return devices.map(toDto);
  }

  async authorize(auth: AuthContext, id: string, meta: RequestMeta): Promise<DeviceDto> {
    const device = await this.prisma.db.device.findUnique({ where: { id } });
    if (!device) throw new NotFoundException('Appareil introuvable');
    if (device.status === 'REVOKED') {
      throw new BadRequestException('Un appareil révoqué doit être appairé à nouveau');
    }
    const updated = await this.prisma.db.device.update({
      where: { id },
      data: { status: 'AUTHORIZED', authorizedAt: new Date(), authorizedById: auth.user.id },
    });
    await this.audit.log(
      { action: 'device.authorize', actorUserId: auth.user.id, entityType: 'device', entityId: id },
      meta,
    );
    return toDto(updated);
  }

  async revoke(auth: AuthContext, id: string, reason: string | undefined, meta: RequestMeta): Promise<DeviceDto> {
    const device = await this.prisma.db.device.findUnique({ where: { id } });
    if (!device) throw new NotFoundException('Appareil introuvable');
    const { updated, sessionIds } = await this.prisma.db.$transaction(async (tx) => {
      const updated = await tx.device.update({
        where: { id },
        data: {
          status: 'REVOKED',
          revokedAt: new Date(),
          revokedById: auth.user.id,
          revokedReason: reason ?? null,
          tokenHash: null,
        },
      });
      const sessions = await tx.session.findMany({ where: { deviceId: id, revokedAt: null }, select: { id: true } });
      await tx.session.updateMany({
        where: { deviceId: id, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'DEVICE_REVOKED' },
      });
      await this.audit.log(
        {
          action: 'device.revoke',
          actorUserId: auth.user.id,
          entityType: 'device',
          entityId: id,
          before: { status: device.status },
          metadata: { reason: reason ?? null, sessionsRevoked: sessions.length },
        },
        meta,
        tx,
      );
      return { updated, sessionIds: sessions.map((s) => s.id) };
    });
    this.sessionEvents.emitRevoked({ sessionIds, reason: 'DEVICE_REVOKED' });
    return toDto(updated);
  }
}
