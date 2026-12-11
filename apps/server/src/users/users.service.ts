import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hashPassword, type Prisma } from '@wcp/database';
import {
  isSystemAdmin,
  missingPermissionsToGrant,
  type RoleScope,
  scopeOfGrant,
  SYSTEM_ROLE_CODES,
} from '@wcp/shared';
import type { Paginated, SessionDto, UserSummaryDto } from '@wcp/types';
import type {
  AssignRoleInput,
  CreateUserInput,
  ListUsersQuery,
  ResetPasswordInput,
  UpdateUserInput,
} from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { GrantsService } from '../auth/grants.service.js';
import { SessionsService } from '../auth/sessions.service.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';

const USER_SELECT = {
  id: true,
  username: true,
  displayName: true,
  email: true,
  isActive: true,
  mustChangePassword: true,
  lastLoginAt: true,
  lockedUntil: true,
  createdAt: true,
} as const;

type UserRow = Prisma.UserGetPayload<{ select: typeof USER_SELECT }>;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly grants: GrantsService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
  ) {}

  private async toDto(user: UserRow): Promise<UserSummaryDto> {
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      email: user.email,
      isActive: user.isActive,
      mustChangePassword: user.mustChangePassword,
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      lockedUntil:
        user.lockedUntil && user.lockedUntil.getTime() > Date.now() ? user.lockedUntil.toISOString() : null,
      createdAt: user.createdAt.toISOString(),
      roles: await this.grants.forUser(user.id),
    };
  }

  async list(query: ListUsersQuery): Promise<Paginated<UserSummaryDto>> {
    const where: Prisma.UserWhereInput = {
      anonymizedAt: null,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.search
        ? {
            OR: [
              { username: { contains: query.search.toLowerCase() } },
              { displayName: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [total, users] = await this.prisma.db.$transaction([
      this.prisma.db.user.count({ where }),
      this.prisma.db.user.findMany({
        where,
        select: USER_SELECT,
        orderBy: [{ isActive: 'desc' }, { username: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return {
      total,
      page: query.page,
      pageSize: query.pageSize,
      items: await Promise.all(users.map((u) => this.toDto(u))),
    };
  }

  async get(id: string): Promise<UserSummaryDto> {
    const user = await this.prisma.db.user.findUnique({ where: { id }, select: USER_SELECT });
    if (!user) throw new NotFoundException('Utilisateur introuvable');
    return this.toDto(user);
  }

  async create(auth: AuthContext, input: CreateUserInput, meta: RequestMeta): Promise<UserSummaryDto> {
    const existing = await this.prisma.db.user.findUnique({ where: { username: input.username } });
    if (existing) throw new ConflictException(`L'identifiant « ${input.username} » est déjà utilisé`);

    const user = await this.prisma.db.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          username: input.username,
          displayName: input.displayName,
          email: input.email ?? null,
          passwordHash: await hashPassword(input.password),
          mustChangePassword: input.mustChangePassword,
          createdById: auth.user.id,
        },
        select: USER_SELECT,
      });
      await this.audit.log(
        {
          action: 'user.create',
          actorUserId: auth.user.id,
          entityType: 'user',
          entityId: created.id,
          after: { username: created.username, displayName: created.displayName, email: created.email },
        },
        meta,
        tx,
      );
      return created;
    });
    return this.toDto(user);
  }

  /** Seul un administrateur général peut agir sur le compte d'un administrateur général. */
  private async assertCanManage(auth: AuthContext, targetId: string): Promise<void> {
    const targetGrants = await this.grants.forUser(targetId);
    if (isSystemAdmin(targetGrants) && !isSystemAdmin(auth.grants)) {
      throw new ForbiddenException('Seul un administrateur général peut modifier ce compte');
    }
  }

  private async countActiveSystemAdmins(excludingUserId?: string): Promise<number> {
    return this.prisma.db.userRole.count({
      where: {
        role: { code: SYSTEM_ROLE_CODES.ADMIN },
        competitionId: null,
        arenaId: null,
        user: { isActive: true, ...(excludingUserId ? { id: { not: excludingUserId } } : {}) },
      },
    });
  }

  async update(auth: AuthContext, id: string, input: UpdateUserInput, meta: RequestMeta): Promise<UserSummaryDto> {
    const before = await this.prisma.db.user.findUnique({ where: { id }, select: USER_SELECT });
    if (!before) throw new NotFoundException('Utilisateur introuvable');
    await this.assertCanManage(auth, id);

    if (input.isActive === false && before.isActive) {
      if (id === auth.user.id) throw new BadRequestException('Vous ne pouvez pas désactiver votre propre compte');
      const targetGrants = await this.grants.forUser(id);
      if (isSystemAdmin(targetGrants) && (await this.countActiveSystemAdmins(id)) === 0) {
        throw new BadRequestException('Impossible de désactiver le dernier administrateur général actif');
      }
    }

    const after = await this.prisma.db.user.update({
      where: { id },
      data: {
        ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
        ...(input.email !== undefined ? { email: input.email ?? null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      select: USER_SELECT,
    });

    if (input.isActive === false && before.isActive) {
      await this.sessions.revokeAllForUser(id, 'USER_DEACTIVATED');
    }
    await this.audit.log(
      {
        action: input.isActive === false && before.isActive ? 'user.deactivate' : input.isActive === true && !before.isActive ? 'user.activate' : 'user.update',
        actorUserId: auth.user.id,
        entityType: 'user',
        entityId: id,
        before: { displayName: before.displayName, email: before.email, isActive: before.isActive },
        after: { displayName: after.displayName, email: after.email, isActive: after.isActive },
      },
      meta,
    );
    return this.toDto(after);
  }

  async resetPassword(auth: AuthContext, id: string, input: ResetPasswordInput, meta: RequestMeta): Promise<void> {
    const user = await this.prisma.db.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Utilisateur introuvable');
    await this.assertCanManage(auth, id);
    await this.prisma.db.user.update({
      where: { id },
      data: {
        passwordHash: await hashPassword(input.newPassword),
        mustChangePassword: input.mustChangePassword,
        passwordChangedAt: new Date(),
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    const revoked = await this.sessions.revokeAllForUser(id, 'PASSWORD_RESET');
    await this.audit.log(
      {
        action: 'user.password_reset',
        actorUserId: auth.user.id,
        entityType: 'user',
        entityId: id,
        metadata: { mustChangePassword: input.mustChangePassword, sessionsRevoked: revoked },
      },
      meta,
    );
  }

  async unlock(auth: AuthContext, id: string, meta: RequestMeta): Promise<UserSummaryDto> {
    const user = await this.prisma.db.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Utilisateur introuvable');
    await this.assertCanManage(auth, id);
    const after = await this.prisma.db.user.update({
      where: { id },
      data: { failedLoginAttempts: 0, lockedUntil: null },
      select: USER_SELECT,
    });
    await this.audit.log(
      { action: 'user.unlock', actorUserId: auth.user.id, entityType: 'user', entityId: id },
      meta,
    );
    return this.toDto(after);
  }

  async assignRole(auth: AuthContext, userId: string, input: AssignRoleInput, meta: RequestMeta): Promise<UserSummaryDto> {
    const user = await this.prisma.db.user.findUnique({ where: { id: userId }, select: USER_SELECT });
    if (!user) throw new NotFoundException('Utilisateur introuvable');

    const role = await this.prisma.db.role.findUnique({
      where: { code: input.roleCode },
      include: { permissions: { include: { permission: true } } },
    });
    if (!role) throw new NotFoundException(`Rôle inconnu : ${input.roleCode}`);

    const competitionId = input.competitionId ?? null;
    const arenaId = input.arenaId ?? null;
    const scope: RoleScope = scopeOfGrant({ competitionId, arenaId });
    if (!role.allowedScopes.includes(scope)) {
      throw new BadRequestException(
        `Le rôle « ${role.label} » ne peut pas être attribué avec le périmètre ${scope}`,
      );
    }
    if (competitionId) {
      const competition = await this.prisma.db.competition.findUnique({ where: { id: competitionId } });
      if (!competition) throw new NotFoundException('Compétition introuvable');
    }
    if (arenaId) {
      const arena = await this.prisma.db.arena.findUnique({ where: { id: arenaId } });
      if (!arena || arena.competitionId !== competitionId) {
        throw new BadRequestException("L'aire n'appartient pas à la compétition indiquée");
      }
    }

    const rolePermissions = role.permissions.map((rp) => rp.permission.code);
    const missing = missingPermissionsToGrant(auth.grants, rolePermissions, { competitionId, arenaId });
    if (missing.length > 0) {
      throw new ForbiddenException(
        `Vous ne pouvez pas attribuer ce rôle dans ce périmètre (permissions manquantes : ${missing.join(', ')})`,
      );
    }

    const duplicate = await this.prisma.db.userRole.findFirst({
      where: { userId, roleId: role.id, competitionId, arenaId },
    });
    if (duplicate) throw new ConflictException('Ce rôle est déjà attribué dans ce périmètre');

    const grant = await this.prisma.db.userRole.create({
      data: { userId, roleId: role.id, competitionId, arenaId, grantedById: auth.user.id },
    });
    await this.audit.log(
      {
        action: 'user.role_assign',
        actorUserId: auth.user.id,
        entityType: 'user',
        entityId: userId,
        competitionId,
        after: { grantId: grant.id, roleCode: role.code, scope, competitionId, arenaId },
      },
      meta,
    );
    return this.toDto(user);
  }

  async removeRole(auth: AuthContext, userId: string, grantId: string, meta: RequestMeta): Promise<UserSummaryDto> {
    const grant = await this.prisma.db.userRole.findFirst({
      where: { id: grantId, userId },
      include: { role: { include: { permissions: { include: { permission: true } } } } },
    });
    if (!grant) throw new NotFoundException('Attribution introuvable');

    const target = { competitionId: grant.competitionId, arenaId: grant.arenaId };
    const missing = missingPermissionsToGrant(
      auth.grants,
      grant.role.permissions.map((rp) => rp.permission.code),
      target,
    );
    if (missing.length > 0) {
      throw new ForbiddenException('Vous ne pouvez pas retirer ce rôle dans ce périmètre');
    }

    if (grant.role.code === SYSTEM_ROLE_CODES.ADMIN && !grant.competitionId && !grant.arenaId) {
      if ((await this.countActiveSystemAdmins(userId)) === 0) {
        throw new BadRequestException('Impossible de retirer le dernier administrateur général actif');
      }
    }

    await this.prisma.db.userRole.delete({ where: { id: grantId } });
    await this.audit.log(
      {
        action: 'user.role_remove',
        actorUserId: auth.user.id,
        entityType: 'user',
        entityId: userId,
        competitionId: grant.competitionId,
        before: {
          grantId,
          roleCode: grant.role.code,
          scope: scopeOfGrant(grant),
          competitionId: grant.competitionId,
          arenaId: grant.arenaId,
        },
      },
      meta,
    );
    return this.get(userId);
  }

  async listSessions(userId: string): Promise<SessionDto[]> {
    return this.sessions.listActiveForUser(userId);
  }

  async revokeSessions(auth: AuthContext, userId: string, meta: RequestMeta): Promise<{ revoked: number }> {
    await this.assertCanManage(auth, userId);
    const revoked = await this.sessions.revokeAllForUser(
      userId,
      'REVOKED_BY_ADMIN',
      userId === auth.user.id ? auth.session.id : undefined,
    );
    await this.audit.log(
      {
        action: 'user.sessions_revoke',
        actorUserId: auth.user.id,
        entityType: 'user',
        entityId: userId,
        metadata: { revoked },
      },
      meta,
    );
    return { revoked };
  }
}
