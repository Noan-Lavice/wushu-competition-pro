import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { REALTIME_EVENTS } from '@wcp/shared';
import type { ArenaDto } from '@wcp/types';
import type { ArenaInput, UpdateArenaInput } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { assertCompetitionEditable } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

type ArenaRow = { id: string; competitionId: string; number: number; name: string; status: ArenaDto['status']; color: string | null; plannedStartAt: Date | null };

function toDto(row: ArenaRow): ArenaDto {
  return {
    id: row.id,
    competitionId: row.competitionId,
    number: row.number,
    name: row.name,
    status: row.status,
    color: row.color,
    plannedStartAt: row.plannedStartAt?.toISOString() ?? null,
  };
}

@Injectable()
export class ArenasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  async list(competitionId: string): Promise<ArenaDto[]> {
    await this.competition(competitionId);
    const rows = await this.prisma.db.arena.findMany({ where: { competitionId }, orderBy: { number: 'asc' } });
    return rows.map(toDto);
  }

  async create(auth: AuthContext, competitionId: string, input: ArenaInput, meta: RequestMeta): Promise<ArenaDto> {
    assertCompetitionEditable(await this.competition(competitionId));
    const exists = await this.prisma.db.arena.findUnique({ where: { competitionId_number: { competitionId, number: input.number } } });
    if (exists) throw new ConflictException(`L'aire n° ${input.number} existe déjà`);
    const arena = await this.prisma.db.$transaction(async (tx) => {
      const created = await tx.arena.create({
        data: { competitionId, number: input.number, name: input.name, color: input.color ?? null, status: input.status },
      });
      await this.audit.log(
        { action: 'arena.create', actorUserId: auth.user.id, entityType: 'arena', entityId: created.id, competitionId, after: input },
        meta,
        tx,
      );
      return created;
    });
    this.notify(competitionId, arena.id);
    return toDto(arena);
  }

  async update(auth: AuthContext, competitionId: string, id: string, input: UpdateArenaInput, meta: RequestMeta): Promise<ArenaDto> {
    assertCompetitionEditable(await this.competition(competitionId));
    const current = await this.arena(competitionId, id);
    if (input.number !== undefined && input.number !== current.number) {
      const taken = await this.prisma.db.arena.findUnique({ where: { competitionId_number: { competitionId, number: input.number } } });
      if (taken) throw new ConflictException(`L'aire n° ${input.number} existe déjà`);
    }
    const arena = await this.prisma.db.$transaction(async (tx) => {
      const updated = await tx.arena.update({
        where: { id },
        data: { number: input.number, name: input.name, color: input.color, status: input.status },
      });
      await this.audit.log(
        { action: 'arena.update', actorUserId: auth.user.id, entityType: 'arena', entityId: id, competitionId, before: toDto(current), after: input },
        meta,
        tx,
      );
      return updated;
    });
    this.notify(competitionId, id);
    return toDto(arena);
  }

  async remove(auth: AuthContext, competitionId: string, id: string, meta: RequestMeta): Promise<void> {
    assertCompetitionEditable(await this.competition(competitionId));
    const arena = await this.arena(competitionId, id);
    const [roles, matches, performances, devices] = await Promise.all([
      this.prisma.db.userRole.count({ where: { arenaId: id } }),
      this.prisma.db.match.count({ where: { arenaId: id } }),
      this.prisma.db.taoluPerformance.count({ where: { arenaId: id } }),
      this.prisma.db.device.count({ where: { arenaId: id } }),
    ]);
    if (roles + matches + performances + devices > 0) {
      throw new ConflictException(
        'Cette aire est utilisée (rôles attribués, combats, passages ou appareils) : retirez ces éléments ou fermez l’aire.',
      );
    }
    await this.prisma.db.$transaction(async (tx) => {
      await tx.arena.delete({ where: { id } });
      await this.audit.log(
        { action: 'arena.delete', actorUserId: auth.user.id, entityType: 'arena', entityId: id, competitionId, before: toDto(arena) },
        meta,
        tx,
      );
    });
    this.notify(competitionId, id);
  }

  /** Tableaux de suivi et écrans publics relisent l'état des aires. */
  private notify(competitionId: string, arenaId: string): void {
    this.realtime.emitToRoom(`competition:${competitionId}`, REALTIME_EVENTS.ARENAS_CHANGED, { competitionId });
    this.realtime.emitToRoom(`arena:${arenaId}`, REALTIME_EVENTS.ARENA_CHANGED, { arenaId });
  }

  private async competition(competitionId: string) {
    const competition = await this.prisma.db.competition.findUnique({ where: { id: competitionId }, select: { id: true, status: true } });
    if (!competition) throw new NotFoundException('Compétition introuvable');
    return competition;
  }

  private async arena(competitionId: string, id: string): Promise<ArenaRow> {
    const arena = await this.prisma.db.arena.findFirst({ where: { id, competitionId } });
    if (!arena) throw new NotFoundException('Aire introuvable');
    return arena;
  }
}
