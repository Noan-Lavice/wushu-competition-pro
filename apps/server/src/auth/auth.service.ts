import { randomBytes } from 'node:crypto';
import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  type OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { hashPassword, needsRehash, verifyPassword } from '@wcp/database';
import { hasPermission, isSystemAdmin, PERMISSIONS, type PermissionCode } from '@wcp/shared';
import type { AuthUserDto, GrantDto, LoginResponseDto } from '@wcp/types';
import type { ChangePasswordInput, LoginInput } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthContext, AuthenticatedUser } from './auth.types.js';
import { deviceForLogin } from './device-auth.js';
import { GrantsService } from './grants.service.js';
import { SessionsService } from './sessions.service.js';

const INVALID_CREDENTIALS = 'Identifiant ou mot de passe incorrect';

export function toAuthUserDto(user: AuthenticatedUser, grants: GrantDto[]): AuthUserDto {
  const globalPermissions = (Object.values(PERMISSIONS) as PermissionCode[]).filter((code) =>
    hasPermission(grants, code),
  );
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    email: user.email,
    mustChangePassword: user.mustChangePassword,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    grants,
    globalPermissions,
    isSystemAdmin: isSystemAdmin(grants),
  };
}

@Injectable()
export class AuthService implements OnModuleInit {
  /** Hash factice : égalise le temps de réponse quand l'identifiant n'existe pas. */
  private dummyHash = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    private readonly grants: GrantsService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await hashPassword(randomBytes(16).toString('hex'));
  }

  async login(input: LoginInput, meta: RequestMeta): Promise<{ response: LoginResponseDto; token: string }> {
    const username = input.username;
    // Application mobile : seul un appareil appairé et autorisé reçoit un jeton.
    const device = input.client === 'device' ? await deviceForLogin(this.prisma, input.deviceSecret) : null;
    const deviceId = device?.id ?? null;
    const user = await this.prisma.db.user.findUnique({ where: { username } });

    const fail = async (reason: string, userId: string | null, status = HttpStatus.UNAUTHORIZED, message = INVALID_CREDENTIALS) => {
      await this.prisma.db.loginEvent.create({
        data: { username, userId, success: false, reason, ip: meta.ip, userAgent: meta.userAgent, deviceId },
      });
      throw new HttpException(message, status);
    };

    if (!user) {
      await verifyPassword(this.dummyHash, input.password);
      return fail('UNKNOWN_USER', null);
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
      return fail(
        'LOCKED',
        user.id,
        HttpStatus.TOO_MANY_REQUESTS,
        `Trop de tentatives échouées. Compte verrouillé pendant encore ${minutes} min, ou jusqu'au déverrouillage par un administrateur.`,
      );
    }

    const passwordOk = await verifyPassword(user.passwordHash, input.password);
    if (!passwordOk) {
      const attempts = user.failedLoginAttempts + 1;
      const lock = attempts >= this.config.login.maxFailedAttempts;
      await this.prisma.db.user.update({
        where: { id: user.id },
        data: lock
          ? { failedLoginAttempts: 0, lockedUntil: new Date(Date.now() + this.config.login.lockDurationMs) }
          : { failedLoginAttempts: attempts },
      });
      if (lock) {
        await this.audit.log(
          { action: 'auth.account_locked', entityType: 'user', entityId: user.id, metadata: { attempts } },
          meta,
        );
      }
      return fail(lock ? 'BAD_PASSWORD_LOCKED' : 'BAD_PASSWORD', user.id);
    }

    if (!user.isActive) {
      return fail('INACTIVE', user.id);
    }

    const now = new Date();
    const newHash = needsRehash(user.passwordHash) ? await hashPassword(input.password) : undefined;
    const client = input.client === 'device' ? 'DEVICE' : 'WEB';

    const { token, session, updatedUser } = await this.prisma.db.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: now,
          ...(newHash ? { passwordHash: newHash } : {}),
        },
      });
      const created = await this.sessions.create(user.id, client, meta, tx, deviceId);
      await tx.loginEvent.create({
        data: { username, userId: user.id, success: true, ip: meta.ip, userAgent: meta.userAgent, deviceId },
      });
      if (deviceId) {
        await tx.device.update({ where: { id: deviceId }, data: { lastSeenAt: now, ...(meta.ip ? { lastIp: meta.ip } : {}) } });
      }
      return { ...created, updatedUser };
    });

    const grants = await this.grants.forUser(user.id);
    // lastLoginAt renvoyé = connexion précédente (utile pour détecter un accès inattendu)
    const dto = toAuthUserDto({ ...updatedUser, lastLoginAt: user.lastLoginAt }, grants);
    return {
      token,
      response: {
        user: dto,
        session: { id: session.id, expiresAt: session.expiresAt.toISOString() },
        ...(input.client === 'device' ? { token } : {}),
      },
    };
  }

  async logout(auth: AuthContext, meta: RequestMeta): Promise<void> {
    await this.sessions.revoke(auth.session.id, 'LOGOUT');
    await this.audit.log(
      { action: 'auth.logout', actorUserId: auth.user.id, entityType: 'session', entityId: auth.session.id },
      meta,
    );
  }

  async changePassword(auth: AuthContext, input: ChangePasswordInput, meta: RequestMeta): Promise<void> {
    const user = await this.prisma.db.user.findUniqueOrThrow({ where: { id: auth.user.id } });
    if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
      await this.audit.log(
        { action: 'auth.password_change_failed', actorUserId: user.id, entityType: 'user', entityId: user.id },
        meta,
      );
      throw new UnauthorizedException('Mot de passe actuel incorrect');
    }
    await this.prisma.db.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(input.newPassword),
        mustChangePassword: false,
        passwordChangedAt: new Date(),
      },
    });
    const revoked = await this.sessions.revokeAllForUser(user.id, 'PASSWORD_CHANGED', auth.session.id);
    await this.audit.log(
      {
        action: 'auth.password_changed',
        actorUserId: user.id,
        entityType: 'user',
        entityId: user.id,
        metadata: { otherSessionsRevoked: revoked },
      },
      meta,
    );
  }

  async me(auth: AuthContext): Promise<AuthUserDto> {
    return toAuthUserDto(auth.user, auth.grants);
  }
}
