import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { getSystemRole, PERMISSION_DEFINITIONS } from '@wcp/shared';
import { hasPermission, type PermissionCode } from '@wcp/shared';
import type { PermissionDto, RoleDto } from '@wcp/types';
import type { CreateRoleInput, UpdateRoleInput } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';

const ROLE_INCLUDE = {
  permissions: { include: { permission: { select: { code: true } } } },
  _count: { select: { userRoles: true } },
} as const;

const SENSITIVE = new Set<string>(PERMISSION_DEFINITIONS.filter((p) => p.sensitive).map((p) => p.code));

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listPermissions(): Promise<PermissionDto[]> {
    const rows = await this.prisma.db.permission.findMany({ orderBy: [{ module: 'asc' }, { code: 'asc' }] });
    return rows.map(({ code, module, label, description, sensitive }) => ({
      code,
      module,
      label,
      description,
      sensitive,
    }));
  }

  async list(): Promise<RoleDto[]> {
    const roles = await this.prisma.db.role.findMany({
      include: ROLE_INCLUDE,
      orderBy: [{ isSystem: 'desc' }, { createdAt: 'asc' }],
    });
    // Rôles système dans l'ordre du cahier des charges, puis rôles personnalisés.
    const order = (code: string) => {
      const index = ['ADMIN', 'ORGANIZER', 'COMPETITION_DIRECTOR', 'ARENA_MANAGER', 'WEIGHIN_OFFICER', 'CENTRAL_REFEREE', 'TAOLU_JUDGE', 'SANDA_JUDGE', 'TABLE_SECRETARY', 'RESULTS_MANAGER', 'DISPLAY_MANAGER', 'VIEWER'].indexOf(code);
      return index === -1 ? 100 : index;
    };
    return roles
      .sort((a, b) => order(a.code) - order(b.code))
      .map((role) => ({
        id: role.id,
        code: role.code,
        label: role.label,
        description: role.description,
        isSystem: role.isSystem,
        allowedScopes: role.allowedScopes,
        permissions: role.permissions.map((rp) => rp.permission.code).sort(),
        assignmentCount: role._count.userRoles,
      }));
  }

  /** On ne peut pas créer un rôle contenant une permission sensible qu'on ne détient pas. */
  private assertCanDefine(auth: AuthContext, permissions: string[]): void {
    const missing = permissions.filter(
      (code) => SENSITIVE.has(code) && !hasPermission(auth.grants, code as PermissionCode),
    );
    if (missing.length > 0) {
      throw new ForbiddenException(`Permissions sensibles non détenues : ${missing.join(', ')}`);
    }
  }

  private async permissionIds(codes: string[]): Promise<string[]> {
    const rows = await this.prisma.db.permission.findMany({ where: { code: { in: codes } } });
    if (rows.length !== new Set(codes).size) throw new BadRequestException('Permission inconnue');
    return rows.map((r) => r.id);
  }

  async create(auth: AuthContext, input: CreateRoleInput, meta: RequestMeta): Promise<RoleDto> {
    if (getSystemRole(input.code)) throw new ConflictException('Ce code est réservé à un rôle système');
    if (await this.prisma.db.role.findUnique({ where: { code: input.code } })) {
      throw new ConflictException('Un rôle porte déjà ce code');
    }
    this.assertCanDefine(auth, input.permissions);
    const ids = await this.permissionIds(input.permissions);
    const role = await this.prisma.db.role.create({
      data: {
        code: input.code,
        label: input.label,
        description: input.description ?? null,
        isSystem: false,
        allowedScopes: [...new Set(input.allowedScopes)],
        permissions: { create: ids.map((permissionId) => ({ permissionId })) },
      },
    });
    await this.audit.log(
      {
        action: 'role.create',
        actorUserId: auth.user.id,
        entityType: 'role',
        entityId: role.id,
        after: input,
      },
      meta,
    );
    return (await this.list()).find((r) => r.id === role.id)!;
  }

  async update(auth: AuthContext, id: string, input: UpdateRoleInput, meta: RequestMeta): Promise<RoleDto> {
    const role = await this.prisma.db.role.findUnique({ where: { id }, include: ROLE_INCLUDE });
    if (!role) throw new NotFoundException('Rôle introuvable');
    if (role.isSystem) {
      throw new BadRequestException('Les rôles système ne sont pas modifiables : créez un rôle personnalisé');
    }
    if (input.permissions) this.assertCanDefine(auth, input.permissions);
    const ids = input.permissions ? await this.permissionIds(input.permissions) : null;

    await this.prisma.db.$transaction(async (tx) => {
      await tx.role.update({
        where: { id },
        data: {
          ...(input.label !== undefined ? { label: input.label } : {}),
          ...(input.description !== undefined ? { description: input.description ?? null } : {}),
          ...(input.allowedScopes ? { allowedScopes: [...new Set(input.allowedScopes)] } : {}),
        },
      });
      if (ids) {
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        await tx.rolePermission.createMany({ data: ids.map((permissionId) => ({ roleId: id, permissionId })) });
      }
      await this.audit.log(
        {
          action: 'role.update',
          actorUserId: auth.user.id,
          entityType: 'role',
          entityId: id,
          before: {
            label: role.label,
            allowedScopes: role.allowedScopes,
            permissions: role.permissions.map((rp) => rp.permission.code),
          },
          after: input,
        },
        meta,
        tx,
      );
    });
    return (await this.list()).find((r) => r.id === id)!;
  }

  async remove(auth: AuthContext, id: string, meta: RequestMeta): Promise<void> {
    const role = await this.prisma.db.role.findUnique({ where: { id }, include: ROLE_INCLUDE });
    if (!role) throw new NotFoundException('Rôle introuvable');
    if (role.isSystem) throw new BadRequestException('Les rôles système ne peuvent pas être supprimés');
    if (role._count.userRoles > 0) {
      throw new ConflictException('Ce rôle est encore attribué : retirez d’abord les attributions');
    }
    await this.prisma.db.role.delete({ where: { id } });
    await this.audit.log(
      { action: 'role.delete', actorUserId: auth.user.id, entityType: 'role', entityId: id, before: { code: role.code } },
      meta,
    );
  }
}
