import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Prisma, SessionClient } from '@wcp/database';
import type { SessionDto } from '@wcp/types';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SessionEvents } from './session-events.js';

/** Fréquence maximale de mise à jour de last_seen_at (évite une écriture par requête). */
const TOUCH_INTERVAL_MS = 60_000;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

const USER_SELECT = {
  id: true,
  username: true,
  displayName: true,
  email: true,
  isActive: true,
  mustChangePassword: true,
  lastLoginAt: true,
} as const;

/**
 * Sessions opaques : le jeton (256 bits aléatoires) n'est connu que du client ;
 * seule son empreinte SHA-256 est stockée. Révocation immédiate possible,
 * contrairement à un JWT.
 */
@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: SessionEvents,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async create(
    userId: string,
    client: SessionClient,
    meta: RequestMeta,
    tx?: Prisma.TransactionClient,
    deviceId: string | null = null,
  ): Promise<{ token: string; session: { id: string; expiresAt: Date } }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.config.session.absoluteTimeoutMs);
    const session = await (tx ?? this.prisma.db).session.create({
      data: {
        userId,
        tokenHash: hashToken(token),
        client,
        deviceId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        expiresAt,
      },
      select: { id: true, expiresAt: true },
    });
    return { token, session };
  }

  /** Valide un jeton et renvoie la session et l'utilisateur, ou null. */
  async validate(token: string) {
    if (!token || token.length > 200) return null;
    const session = await this.prisma.db.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: { select: USER_SELECT } },
    });
    if (!session || session.revokedAt) return null;

    const now = Date.now();
    if (session.expiresAt.getTime() <= now) return null;
    if (session.lastSeenAt.getTime() + this.config.session.idleTimeoutMs <= now) return null;
    if (!session.user.isActive) return null;

    if (now - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
      await this.prisma.db.session.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date(now) },
      });
    }
    return session;
  }

  async revoke(sessionId: string, reason: string): Promise<boolean> {
    const result = await this.prisma.db.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    if (result.count > 0) this.events.emitRevoked({ sessionIds: [sessionId], reason });
    return result.count > 0;
  }

  /** Révoque toutes les sessions actives d'un utilisateur (sauf éventuellement une). */
  async revokeAllForUser(userId: string, reason: string, exceptSessionId?: string): Promise<number> {
    const active = await this.prisma.db.session.findMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      select: { id: true },
    });
    if (active.length === 0) return 0;
    const ids = active.map((s) => s.id);
    await this.prisma.db.session.updateMany({
      where: { id: { in: ids } },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    this.events.emitRevoked({ sessionIds: ids, reason });
    return ids.length;
  }

  async listActiveForUser(userId: string, currentSessionId?: string): Promise<SessionDto[]> {
    const now = new Date();
    const idleLimit = new Date(now.getTime() - this.config.session.idleTimeoutMs);
    const sessions = await this.prisma.db.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: now }, lastSeenAt: { gt: idleLimit } },
      orderBy: { lastSeenAt: 'desc' },
    });
    return sessions.map((s) => ({
      id: s.id,
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      ip: s.ip,
      userAgent: s.userAgent,
      client: s.client === 'DEVICE' ? 'device' : 'web',
      current: s.id === currentSessionId,
      revokedAt: s.revokedAt?.toISOString() ?? null,
    }));
  }

  async countActive(): Promise<number> {
    const now = new Date();
    return this.prisma.db.session.count({
      where: {
        revokedAt: null,
        expiresAt: { gt: now },
        lastSeenAt: { gt: new Date(now.getTime() - this.config.session.idleTimeoutMs) },
      },
    });
  }
}
