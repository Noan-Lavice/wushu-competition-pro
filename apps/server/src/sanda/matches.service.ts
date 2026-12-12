import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import { REALTIME_EVENTS } from '@wcp/shared';
import type { ArenaScheduleDto, MatchSummaryDto, MyArenaDto } from '@wcp/types';
import type { ListMatchesQuery, ReorderArenaInput, ScheduleMatchesInput } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { assertCompetitionEditable } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { currentPerformanceOfArena } from '../taolu/taolu-programme.service.js';
import { MATCH_INCLUDE, matchSummary, NOT_STARTED } from './sanda-common.js';

const ORDER: Prisma.MatchOrderByWithRelationInput[] = [{ sequence: 'asc' }, { number: 'asc' }];

/** Combat « courant » d'une aire : celui en cours, sinon le premier prêt du programme. */
export function currentOfArena<T extends { status: string }>(matches: T[]): T | null {
  return matches.find((m) => m.status === 'IN_PROGRESS') ?? matches.find((m) => m.status === 'READY') ?? null;
}

@Injectable()
export class MatchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  async list(competitionId: string, query: ListMatchesQuery): Promise<MatchSummaryDto[]> {
    const statuses = query.status?.split(',').filter(Boolean);
    const rows = await this.prisma.db.match.findMany({
      where: {
        competitionId,
        ...(query.arenaId ? { arenaId: query.arenaId } : {}),
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.unscheduled === 'true' ? { arenaId: null } : {}),
        ...(statuses?.length ? { status: { in: statuses as never[] } } : {}),
      },
      include: MATCH_INCLUDE,
      orderBy: [{ arena: { number: 'asc' } }, ...ORDER],
    });
    return rows.map(matchSummary);
  }

  /** Programme de toutes les aires de la compétition. */
  async schedules(competitionId: string): Promise<ArenaScheduleDto[]> {
    const arenas = await this.prisma.db.arena.findMany({ where: { competitionId }, orderBy: { number: 'asc' } });
    const rows = await this.prisma.db.match.findMany({
      where: { competitionId, arenaId: { not: null } },
      include: MATCH_INCLUDE,
      orderBy: ORDER,
    });
    return arenas.map((arena) => {
      const matches = rows.filter((m) => m.arenaId === arena.id).map(matchSummary);
      return { arenaId: arena.id, arenaName: arena.name, arenaNumber: arena.number, current: currentOfArena(matches), matches };
    });
  }

  /** Place des combats sur une aire (à la fin de son programme) ou les retire du programme. */
  async schedule(auth: AuthContext, competitionId: string, input: ScheduleMatchesInput, meta: RequestMeta): Promise<void> {
    await this.editableCompetition(competitionId);
    if (input.arenaId) {
      const arena = await this.prisma.db.arena.findFirst({ where: { id: input.arenaId, competitionId } });
      if (!arena) throw new NotFoundException('Aire introuvable');
    }
    const matches = await this.prisma.db.match.findMany({
      where: { id: { in: input.matchIds }, competitionId },
      select: { id: true, number: true, status: true, arenaId: true },
    });
    if (matches.length !== new Set(input.matchIds).size) throw new BadRequestException('Combat introuvable dans cette compétition');
    const moving = matches.filter((m) => m.arenaId !== input.arenaId);
    const blocked = moving.find((m) => !NOT_STARTED.includes(m.status));
    if (blocked) throw new ConflictException(`Le combat ${blocked.number} a déjà commencé : il ne change plus d’aire.`);

    const affected = new Set<string>(moving.map((m) => m.arenaId).filter((id): id is string => !!id));
    await this.prisma.db.$transaction(async (tx) => {
      let next = 1;
      if (input.arenaId) {
        const max = await tx.match.aggregate({ where: { arenaId: input.arenaId }, _max: { sequence: true } });
        next = (max._max.sequence ?? 0) + 1;
      }
      const byNumber = [...moving].sort((a, b) => input.matchIds.indexOf(a.id) - input.matchIds.indexOf(b.id));
      for (const m of byNumber) {
        await tx.match.update({
          where: { id: m.id },
          data: { arenaId: input.arenaId, sequence: input.arenaId ? next++ : null },
        });
      }
      await this.audit.log(
        {
          action: 'match.schedule',
          actorUserId: auth.user.id,
          entityType: 'arena',
          entityId: input.arenaId ?? undefined,
          competitionId,
          after: { arenaId: input.arenaId, matches: byNumber.map((m) => m.number) },
        },
        meta,
        tx,
      );
    });
    if (input.arenaId) affected.add(input.arenaId);
    this.notify(competitionId, [...affected]);
  }

  /** Fixe l'ordre complet du programme d'une aire. */
  async reorder(auth: AuthContext, competitionId: string, arenaId: string, input: ReorderArenaInput, meta: RequestMeta): Promise<ArenaScheduleDto> {
    await this.editableCompetition(competitionId);
    const arena = await this.prisma.db.arena.findFirst({ where: { id: arenaId, competitionId } });
    if (!arena) throw new NotFoundException('Aire introuvable');
    const current = await this.prisma.db.match.findMany({ where: { arenaId }, select: { id: true, number: true } });
    const ids = new Set(current.map((m) => m.id));
    if (input.matchIds.length !== ids.size || input.matchIds.some((id) => !ids.has(id)) || new Set(input.matchIds).size !== ids.size) {
      throw new BadRequestException('L’ordre doit contenir exactement les combats de l’aire.');
    }
    await this.prisma.db.$transaction(async (tx) => {
      for (const [index, id] of input.matchIds.entries()) {
        await tx.match.update({ where: { id }, data: { sequence: index + 1 } });
      }
      const numbers = new Map(current.map((m) => [m.id, m.number]));
      await this.audit.log(
        {
          action: 'match.reorder',
          actorUserId: auth.user.id,
          entityType: 'arena',
          entityId: arenaId,
          competitionId,
          after: { order: input.matchIds.map((id) => numbers.get(id)) },
        },
        meta,
        tx,
      );
    });
    this.notify(competitionId, [arenaId]);
    const schedules = await this.schedules(competitionId);
    return schedules.find((s) => s.arenaId === arenaId)!;
  }

  /** Aires où l'utilisateur est officiel (pour son écran d'arbitrage). */
  async myArenas(auth: AuthContext): Promise<MyArenaDto[]> {
    const rows = await this.prisma.db.arenaAssignment.findMany({
      where: { userId: auth.user.id, arena: { competition: { status: { notIn: ['ARCHIVED'] } } } },
      include: { arena: { include: { competition: { select: { id: true, name: true } } } } },
      orderBy: [{ arena: { number: 'asc' } }],
    });
    const byArena = new Map<string, MyArenaDto>();
    for (const row of rows) {
      const entry =
        byArena.get(row.arenaId) ??
        ({
          arenaId: row.arenaId,
          arenaName: row.arena.name,
          competitionId: row.arena.competition.id,
          competitionName: row.arena.competition.name,
          functions: [],
          currentMatchId: null,
          currentPerformanceId: null,
        } satisfies MyArenaDto);
      entry.functions.push({ function: row.function, seatNumber: row.seatNumber, panelGroup: row.panelGroup });
      byArena.set(row.arenaId, entry);
    }
    for (const entry of byArena.values()) {
      const matches = await this.prisma.db.match.findMany({
        where: { arenaId: entry.arenaId, status: { in: ['IN_PROGRESS', 'READY'] } },
        select: { id: true, status: true },
        orderBy: ORDER,
      });
      entry.currentMatchId = currentOfArena(matches)?.id ?? null;
      const taolu = await currentPerformanceOfArena(this.prisma, entry.arenaId);
      entry.currentPerformanceId = taolu.currentPerformanceId ?? taolu.nextPerformanceId;
    }
    return [...byArena.values()];
  }

  /** Combat courant d'une aire (null si rien n'est prêt). */
  async currentMatchId(competitionId: string, arenaId: string): Promise<string | null> {
    const arena = await this.prisma.db.arena.findFirst({ where: { id: arenaId, competitionId }, select: { id: true } });
    if (!arena) throw new NotFoundException('Aire introuvable');
    const matches = await this.prisma.db.match.findMany({
      where: { arenaId, status: { in: ['IN_PROGRESS', 'READY'] } },
      select: { id: true, status: true },
      orderBy: ORDER,
    });
    return currentOfArena(matches)?.id ?? null;
  }

  private notify(competitionId: string, arenaIds: string[]): void {
    this.realtime.emitToRoom(`competition:${competitionId}`, REALTIME_EVENTS.MATCHES_CHANGED, { competitionId });
    for (const arenaId of arenaIds) this.realtime.emitToRoom(`arena:${arenaId}`, REALTIME_EVENTS.ARENA_CHANGED, { arenaId });
  }

  private async editableCompetition(competitionId: string) {
    const competition = await this.prisma.db.competition.findUnique({ where: { id: competitionId }, select: { status: true } });
    if (!competition) throw new NotFoundException('Compétition introuvable');
    assertCompetitionEditable(competition);
    return competition;
  }
}
