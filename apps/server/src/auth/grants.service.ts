import { Injectable } from '@nestjs/common';
import { scopeOfGrant } from '@wcp/shared';
import type { GrantDto } from '@wcp/types';
import { PrismaService } from '../prisma/prisma.service.js';

const GRANT_INCLUDE = {
  role: {
    select: {
      code: true,
      label: true,
      permissions: { select: { permission: { select: { code: true } } } },
    },
  },
  competition: { select: { name: true } },
  arena: { select: { name: true } },
} as const;

/**
 * Résout les attributions de rôles d'un utilisateur en permissions effectives.
 * Les permissions sont relues en base à chaque requête : une révocation de
 * rôle prend effet immédiatement.
 */
@Injectable()
export class GrantsService {
  constructor(private readonly prisma: PrismaService) {}

  async forUser(userId: string): Promise<GrantDto[]> {
    const rows = await this.prisma.db.userRole.findMany({
      where: { userId },
      include: GRANT_INCLUDE,
      orderBy: { grantedAt: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      roleCode: row.role.code,
      roleLabel: row.role.label,
      scope: scopeOfGrant(row),
      competitionId: row.competitionId,
      competitionName: row.competition?.name ?? null,
      arenaId: row.arenaId,
      arenaName: row.arena?.name ?? null,
      permissions: row.role.permissions.map((rp) => rp.permission.code).sort(),
      grantedAt: row.grantedAt.toISOString(),
    }));
  }
}
