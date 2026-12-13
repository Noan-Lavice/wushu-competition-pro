import { randomBytes } from 'node:crypto';
import { BadRequestException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { Device, Prisma } from '@wcp/database';
import {
  type CreatedPairingSessionDto,
  type DeviceDto,
  type DeviceRegistrationDto,
  type DeviceSelfDto,
  type DeviceSyncEventDto,
  PAIRING_QR_PREFIX,
  type PairingQrPayload,
  type PairingSessionDto,
} from '@wcp/types';
import type { CreatePairingSessionInput, PairDeviceInput, RegisterDeviceInput } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { deviceBySecret } from '../auth/device-auth.js';
import { SessionEvents } from '../auth/session-events.js';
import { hashToken } from '../auth/sessions.service.js';
import type { RequestMeta } from '../common/request-meta.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { listNetworkAddresses } from '../system/network.js';
import { ServerIdentityService } from '../system/server-identity.service.js';

/** En-tête qui porte le secret d'un appareil (requêtes faites avant toute connexion d'un officiel). */
export const DEVICE_SECRET_HEADER = 'x-wcp-device';

type DeviceWithRefs = Device & {
  competition: { name: string } | null;
  arena: { name: string } | null;
  _count?: { sessions: number };
};

function toDto(device: DeviceWithRefs): DeviceDto {
  return {
    id: device.id,
    name: device.name,
    platform: device.platform,
    kind: device.kind,
    status: device.status,
    appVersion: device.appVersion,
    competitionName: device.competition?.name ?? null,
    arenaName: device.arena?.name ?? null,
    paired: device.pairingSessionId !== null,
    activeSessions: device._count?.sessions ?? 0,
    lastSeenAt: device.lastSeenAt?.toISOString() ?? null,
    lastIp: device.lastIp,
    createdAt: device.createdAt.toISOString(),
    authorizedAt: device.authorizedAt?.toISOString() ?? null,
    revokedAt: device.revokedAt?.toISOString() ?? null,
    revokedReason: device.revokedReason,
  };
}

const PAIRING_SELECT = {
  id: true,
  competitionId: true,
  arenaId: true,
  maxUses: true,
  useCount: true,
  createdAt: true,
  expiresAt: true,
  revokedAt: true,
  competition: { select: { name: true } },
  arena: { select: { name: true } },
  createdBy: { select: { displayName: true } },
} satisfies Prisma.PairingSessionSelect;

type PairingRow = Prisma.PairingSessionGetPayload<{ select: typeof PAIRING_SELECT }>;

function pairingState(row: PairingRow, now = Date.now()): PairingSessionDto['state'] {
  if (row.revokedAt) return 'REVOKED';
  if (row.expiresAt.getTime() <= now) return 'EXPIRED';
  if (row.useCount >= row.maxUses) return 'USED';
  return 'ACTIVE';
}

function toPairingDto(row: PairingRow): PairingSessionDto {
  return {
    id: row.id,
    competitionId: row.competitionId,
    competitionName: row.competition?.name ?? null,
    arenaId: row.arenaId,
    arenaName: row.arena?.name ?? null,
    maxUses: row.maxUses,
    useCount: row.useCount,
    createdAt: row.createdAt.toISOString(),
    createdByName: row.createdBy.displayName,
    expiresAt: row.expiresAt.toISOString(),
    revokedAt: row.revokedAt?.toISOString() ?? null,
    state: pairingState(row),
  };
}

const newSecret = () => randomBytes(32).toString('base64url');

/**
 * Appareils autorisés : appairage par QR code (autorisé directement) ou
 * enregistrement manuel (en attente d'un administrateur), autorisation,
 * révocation (qui coupe immédiatement leurs sessions et leur temps réel).
 */
@Injectable()
export class DevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sessionEvents: SessionEvents,
    private readonly identity: ServerIdentityService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async list(): Promise<DeviceDto[]> {
    const devices = await this.prisma.db.device.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: {
        competition: { select: { name: true } },
        arena: { select: { name: true } },
        _count: { select: { sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } } } } },
      },
    });
    return devices.map(toDto);
  }

  async syncEvents(id: string): Promise<DeviceSyncEventDto[]> {
    const device = await this.prisma.db.device.findUnique({ where: { id }, select: { id: true } });
    if (!device) throw new NotFoundException('Appareil introuvable');
    const rows = await this.prisma.db.syncEvent.findMany({
      where: { deviceId: id },
      orderBy: { receivedAt: 'desc' },
      take: 200,
      include: { user: { select: { displayName: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      clientEventId: r.clientEventId,
      kind: r.kind,
      status: r.status,
      error: r.error,
      userName: r.user?.displayName ?? null,
      clientCreatedAt: r.clientCreatedAt.toISOString(),
      receivedAt: r.receivedAt.toISOString(),
    }));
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
      include: { competition: { select: { name: true } }, arena: { select: { name: true } } },
    });
    await this.audit.log({ action: 'device.authorize', actorUserId: auth.user.id, entityType: 'device', entityId: id }, meta);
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
        include: { competition: { select: { name: true } }, arena: { select: { name: true } } },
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

  // ---------------------------------------------------------------------------
  // Appairage
  // ---------------------------------------------------------------------------

  /** Adresses du serveur à mettre dans le QR code (IPv4 du réseau local d'abord). */
  serverUrls(): string[] {
    const addresses = listNetworkAddresses(this.config.port);
    const external = addresses.filter((a) => !a.internal);
    const ordered = [...external.filter((a) => a.family === 'IPv4'), ...external.filter((a) => a.family === 'IPv6')];
    const urls = ordered.map((a) => a.url);
    // Serveur lié à une seule adresse (configuration) : c'est elle qui compte.
    if (this.config.host && !['0.0.0.0', '::', ''].includes(this.config.host)) {
      const bound = `http://${this.config.host.includes(':') ? `[${this.config.host}]` : this.config.host}:${this.config.port}`;
      return [bound, ...urls.filter((u) => u !== bound)].slice(0, 4);
    }
    return urls.slice(0, 4);
  }

  async listPairingSessions(): Promise<PairingSessionDto[]> {
    const rows = await this.prisma.db.pairingSession.findMany({ orderBy: { createdAt: 'desc' }, take: 50, select: PAIRING_SELECT });
    return rows.map(toPairingDto);
  }

  async createPairingSession(auth: AuthContext, input: CreatePairingSessionInput, meta: RequestMeta): Promise<CreatedPairingSessionDto> {
    if (input.competitionId) {
      const competition = await this.prisma.db.competition.findUnique({ where: { id: input.competitionId }, select: { id: true } });
      if (!competition) throw new NotFoundException('Compétition introuvable');
    }
    if (input.arenaId) {
      const arena = await this.prisma.db.arena.findFirst({ where: { id: input.arenaId, competitionId: input.competitionId }, select: { id: true } });
      if (!arena) throw new NotFoundException('Aire introuvable dans cette compétition');
    }
    const urls = this.serverUrls();
    if (urls.length === 0) {
      throw new BadRequestException('Aucune adresse réseau local trouvée sur ce poste : vérifiez qu’il est connecté au Wi-Fi ou au routeur.');
    }
    const token = newSecret();
    const expiresAt = new Date(Date.now() + input.validityMinutes * 60_000);
    const row = await this.prisma.db.pairingSession.create({
      data: {
        tokenHash: hashToken(token),
        createdById: auth.user.id,
        competitionId: input.competitionId ?? null,
        arenaId: input.arenaId ?? null,
        maxUses: input.maxUses,
        expiresAt,
      },
      select: PAIRING_SELECT,
    });
    await this.audit.log(
      {
        action: 'device.pairing_session.create',
        actorUserId: auth.user.id,
        entityType: 'pairing_session',
        entityId: row.id,
        competitionId: input.competitionId ?? null,
        after: { maxUses: input.maxUses, expiresAt: expiresAt.toISOString(), arenaId: input.arenaId ?? null },
      },
      meta,
    );
    const payload: PairingQrPayload = { s: this.identity.serverId, u: urls, t: token, e: expiresAt.toISOString() };
    return { session: toPairingDto(row), payload, qr: PAIRING_QR_PREFIX + JSON.stringify(payload) };
  }

  async revokePairingSession(auth: AuthContext, id: string, meta: RequestMeta): Promise<PairingSessionDto> {
    const row = await this.prisma.db.pairingSession.findUnique({ where: { id }, select: { id: true, revokedAt: true } });
    if (!row) throw new NotFoundException('QR code d’appairage introuvable');
    const updated = await this.prisma.db.pairingSession.update({
      where: { id },
      data: { revokedAt: row.revokedAt ?? new Date() },
      select: PAIRING_SELECT,
    });
    await this.audit.log({ action: 'device.pairing_session.revoke', actorUserId: auth.user.id, entityType: 'pairing_session', entityId: id }, meta);
    return toPairingDto(updated);
  }

  /** Appairage par QR code : le jeton est consommé, l'appareil est autorisé directement. */
  async pair(input: PairDeviceInput, meta: RequestMeta): Promise<DeviceRegistrationDto> {
    const secret = newSecret();
    const now = new Date();
    const device = await this.prisma.db.$transaction(async (tx) => {
      const pairing = await tx.pairingSession.findUnique({ where: { tokenHash: hashToken(input.pairingToken) } });
      if (!pairing) throw new UnauthorizedException('QR code d’appairage inconnu : générez-en un nouveau.');
      if (pairing.revokedAt) throw new UnauthorizedException('Ce QR code d’appairage a été annulé.');
      if (pairing.expiresAt <= now) throw new UnauthorizedException('Ce QR code d’appairage a expiré : générez-en un nouveau.');
      // Consommation atomique : deux appareils simultanés ne dépassent pas le nombre prévu.
      const taken = await tx.pairingSession.updateMany({
        where: { id: pairing.id, useCount: { lt: pairing.maxUses }, revokedAt: null },
        data: { useCount: { increment: 1 } },
      });
      if (taken.count === 0) throw new UnauthorizedException('Ce QR code d’appairage a déjà servi pour le nombre d’appareils prévu.');
      const device = await tx.device.create({
        data: {
          name: input.name,
          platform: input.platform,
          kind: input.kind,
          appVersion: input.appVersion ?? null,
          status: 'AUTHORIZED',
          tokenHash: hashToken(secret),
          competitionId: pairing.competitionId,
          arenaId: pairing.arenaId,
          pairingSessionId: pairing.id,
          authorizedById: pairing.createdById,
          authorizedAt: now,
          lastSeenAt: now,
          lastIp: meta.ip ?? null,
        },
      });
      await this.audit.log(
        {
          action: 'device.pair',
          actorUserId: pairing.createdById,
          entityType: 'device',
          entityId: device.id,
          competitionId: pairing.competitionId,
          after: { name: device.name, platform: device.platform, kind: device.kind, pairingSessionId: pairing.id },
        },
        meta,
        tx,
      );
      return device;
    });
    return this.registration(device, secret);
  }

  /** Enregistrement sans QR code : l'appareil attend l'autorisation d'un administrateur. */
  async register(input: RegisterDeviceInput, meta: RequestMeta): Promise<DeviceRegistrationDto> {
    const secret = newSecret();
    const device = await this.prisma.db.device.create({
      data: {
        name: input.name,
        platform: input.platform,
        kind: input.kind,
        appVersion: input.appVersion ?? null,
        status: 'PENDING',
        tokenHash: hashToken(secret),
        lastSeenAt: new Date(),
        lastIp: meta.ip ?? null,
      },
    });
    await this.audit.log(
      { action: 'device.register', entityType: 'device', entityId: device.id, after: { name: device.name, platform: device.platform, kind: device.kind } },
      meta,
    );
    return this.registration(device, secret);
  }

  /** État de l'appareil vu par lui-même (en attente, autorisé). */
  async self(secret: string | undefined, meta: RequestMeta): Promise<DeviceSelfDto> {
    const device = await deviceBySecret(this.prisma, secret);
    if (!device) throw new UnauthorizedException('Appareil inconnu ou révoqué : appairez-le à nouveau.');
    const updated = await this.prisma.db.device.update({
      where: { id: device.id },
      data: { lastSeenAt: new Date(), lastIp: meta.ip ?? device.lastIp },
      include: { competition: { select: { name: true } }, arena: { select: { name: true } } },
    });
    return {
      deviceId: updated.id,
      name: updated.name,
      status: updated.status,
      serverId: this.identity.serverId,
      competitionId: updated.competitionId,
      competitionName: updated.competition?.name ?? null,
      arenaId: updated.arenaId,
      arenaName: updated.arena?.name ?? null,
    };
  }

  async touch(deviceId: string, ip: string | null | undefined): Promise<void> {
    await this.prisma.db.device.update({ where: { id: deviceId }, data: { lastSeenAt: new Date(), ...(ip ? { lastIp: ip } : {}) } });
  }

  private registration(device: Device, secret: string): DeviceRegistrationDto {
    return {
      deviceId: device.id,
      deviceSecret: secret,
      status: device.status,
      serverId: this.identity.serverId,
      competitionId: device.competitionId,
      arenaId: device.arenaId,
    };
  }
}
