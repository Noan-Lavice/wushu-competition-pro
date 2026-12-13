import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { drawStartOrder } from '@wcp/rules-engine';
import { REALTIME_EVENTS } from '@wcp/shared';
import type { PerformanceSummaryDto, TaoluArenaCurrentDto, TaoluArenaScheduleDto, TaoluCategoryDto, TaoluCategoryOverviewDto } from '@wcp/types';
import type { ReorderPerformancesInput, SchedulePerformancesInput, StartOrderInput } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { assertCompetitionEditable } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { athleteName } from '../registrations/registrations.service.js';
import {
  currentOfTaoluArena,
  NOT_STARTED,
  PERFORMANCE_INCLUDE,
  PERFORMANCE_ORDER,
  performanceSummary,
  RESULT_FINAL,
} from './taolu-common.js';

/** Statuts de compétition où l'ordre de passage peut être établi. */
const ORDER_STATUSES = ['REGISTRATION_CLOSED', 'IN_PROGRESS'];

const collator = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });

/**
 * Programme Taolu : ordre de passage des catégories (tirage au sort avec graine,
 * ordre des dossards ou ordre saisi) et répartition des passages sur les aires.
 */
@Injectable()
export class TaoluProgrammeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  async overview(competitionId: string): Promise<TaoluCategoryOverviewDto[]> {
    const categories = await this.prisma.db.category.findMany({
      where: { competitionId, discipline: 'TAOLU' },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      include: {
        startOrderBy: { select: { displayName: true } },
        performances: { select: { status: true, startedAt: true } },
        _count: { select: { registrations: { where: { status: 'VALIDATED' } } } },
      },
    });
    const versions = await this.prisma.db.ranking.groupBy({
      by: ['categoryId'],
      where: { competitionId, scope: 'CATEGORY', isPublished: true },
      _max: { version: true },
    });
    const versionOf = new Map(versions.map((v) => [v.categoryId, v._max.version]));
    return categories.map((c) => ({
      categoryId: c.id,
      code: c.code,
      name: c.name,
      event: c.taoluEvent,
      weapon: c.weapon,
      validatedCount: c._count.registrations,
      performances: c.performances.length,
      done: c.performances.filter((p) => RESULT_FINAL.includes(p.status)).length,
      absent: c.performances.filter((p) => p.status === 'DID_NOT_START').length,
      startOrder: c.startOrderMethod
        ? { method: c.startOrderMethod, seed: c.startOrderSeed, at: c.startOrderAt?.toISOString() ?? null, byName: c.startOrderBy?.displayName ?? null }
        : null,
      rankingVersion: versionOf.get(c.id) ?? null,
      editable: c.performances.every((p) => NOT_STARTED.includes(p.status) && !p.startedAt),
    }));
  }

  async category(competitionId: string, categoryId: string): Promise<TaoluCategoryDto> {
    const overview = (await this.overview(competitionId)).find((c) => c.categoryId === categoryId);
    if (!overview) throw new NotFoundException('Catégorie Taolu introuvable');
    const rows = await this.prisma.db.taoluPerformance.findMany({
      where: { categoryId, phase: 1 },
      include: PERFORMANCE_INCLUDE,
      orderBy: { order: 'asc' },
    });
    return { ...overview, performancesList: rows.map(performanceSummary) };
  }

  /** Établit (ou refait) l'ordre de passage d'une catégorie : un passage par inscription validée. */
  async setStartOrder(auth: AuthContext, competitionId: string, categoryId: string, input: StartOrderInput, meta: RequestMeta): Promise<TaoluCategoryDto> {
    const competition = await this.competition(competitionId);
    assertCompetitionEditable(competition);
    if (!ORDER_STATUSES.includes(competition.status)) {
      throw new ConflictException('L’ordre de passage s’établit une fois les inscriptions clôturées (ou pendant la compétition).');
    }
    const category = await this.prisma.db.category.findFirst({
      where: { id: categoryId, competitionId },
      select: { id: true, code: true, discipline: true, taoluEvent: true, weapon: true, startOrderMethod: true, startOrderSeed: true },
    });
    if (!category) throw new NotFoundException('Catégorie introuvable');
    if (category.discipline !== 'TAOLU') throw new BadRequestException('L’ordre de passage concerne les catégories Taolu.');

    const registrations = await this.prisma.db.registration.findMany({
      where: { competitionId, categoryId, status: 'VALIDATED' },
      select: { id: true, bibNumber: true, athlete: { select: { firstName: true, lastName: true } } },
      orderBy: { id: 'asc' },
    });
    if (registrations.length === 0) throw new ConflictException('Aucune inscription validée dans cette catégorie.');

    const existing = await this.prisma.db.taoluPerformance.findMany({ where: { categoryId }, select: { id: true, status: true, startedAt: true } });
    if (existing.some((p) => !NOT_STARTED.includes(p.status) || p.startedAt)) {
      throw new ConflictException('Des passages de cette catégorie ont commencé : l’ordre de passage ne peut plus être refait.');
    }

    let ordered: string[];
    let seed: string | null = null;
    if (input.method === 'DRAW') {
      seed = input.seed ?? randomBytes(16).toString('hex');
      ordered = drawStartOrder(
        registrations.map((r) => r.id),
        seed,
      );
    } else if (input.method === 'BIB') {
      ordered = [...registrations]
        .sort((a, b) => {
          if (a.bibNumber && b.bibNumber) return collator.compare(a.bibNumber, b.bibNumber);
          if (a.bibNumber) return -1;
          if (b.bibNumber) return 1;
          return collator.compare(athleteName(a.athlete), athleteName(b.athlete));
        })
        .map((r) => r.id);
    } else {
      const ids = new Set(registrations.map((r) => r.id));
      const given = input.registrationIds ?? [];
      if (given.length !== ids.size || given.some((id) => !ids.has(id))) {
        throw new BadRequestException('L’ordre doit contenir exactement les inscriptions validées de la catégorie.');
      }
      ordered = given;
    }

    const now = new Date();
    await this.prisma.db.$transaction(async (tx) => {
      if (existing.length > 0) await tx.taoluPerformance.deleteMany({ where: { categoryId } });
      await tx.taoluPerformance.createMany({
        data: ordered.map((registrationId, index) => ({
          competitionId,
          categoryId,
          registrationId,
          phase: 1,
          order: index + 1,
          event: category.taoluEvent,
          weapon: category.weapon,
        })),
      });
      await tx.category.update({
        where: { id: categoryId },
        data: { startOrderMethod: input.method, startOrderSeed: seed, startOrderAt: now, startOrderById: auth.user.id },
      });
      await this.audit.log(
        {
          action: existing.length > 0 ? 'taolu.start_order.redo' : 'taolu.start_order.set',
          actorUserId: auth.user.id,
          entityType: 'category',
          entityId: categoryId,
          competitionId,
          before: existing.length > 0 ? { method: category.startOrderMethod, seed: category.startOrderSeed } : undefined,
          after: { method: input.method, seed, order: ordered },
        },
        meta,
        tx,
      );
    });
    this.notify(competitionId, []);
    return this.category(competitionId, categoryId);
  }

  async clearStartOrder(auth: AuthContext, competitionId: string, categoryId: string, meta: RequestMeta): Promise<void> {
    const competition = await this.competition(competitionId);
    assertCompetitionEditable(competition);
    const category = await this.prisma.db.category.findFirst({ where: { id: categoryId, competitionId }, select: { id: true } });
    if (!category) throw new NotFoundException('Catégorie introuvable');
    const existing = await this.prisma.db.taoluPerformance.findMany({ where: { categoryId }, select: { status: true, startedAt: true, arenaId: true } });
    if (existing.some((p) => !NOT_STARTED.includes(p.status) || p.startedAt)) {
      throw new ConflictException('Des passages de cette catégorie ont commencé : l’ordre de passage ne peut plus être supprimé.');
    }
    await this.prisma.db.$transaction(async (tx) => {
      await tx.taoluPerformance.deleteMany({ where: { categoryId } });
      await tx.category.update({ where: { id: categoryId }, data: { startOrderMethod: null, startOrderSeed: null, startOrderAt: null, startOrderById: null } });
      await this.audit.log(
        { action: 'taolu.start_order.clear', actorUserId: auth.user.id, entityType: 'category', entityId: categoryId, competitionId, before: { performances: existing.length } },
        meta,
        tx,
      );
    });
    this.notify(competitionId, [...new Set(existing.map((p) => p.arenaId).filter((id): id is string => !!id))]);
  }

  async list(competitionId: string, filter: { arenaId?: string; categoryId?: string; unscheduled?: boolean }): Promise<PerformanceSummaryDto[]> {
    const rows = await this.prisma.db.taoluPerformance.findMany({
      where: {
        competitionId,
        ...(filter.arenaId ? { arenaId: filter.arenaId } : {}),
        ...(filter.categoryId ? { categoryId: filter.categoryId } : {}),
        ...(filter.unscheduled ? { arenaId: null } : {}),
      },
      include: PERFORMANCE_INCLUDE,
      orderBy: [{ category: { sortOrder: 'asc' } }, { category: { code: 'asc' } }, { order: 'asc' }],
    });
    return rows.map(performanceSummary);
  }

  /** Programme Taolu de toutes les aires de la compétition. */
  async schedules(competitionId: string): Promise<TaoluArenaScheduleDto[]> {
    const arenas = await this.prisma.db.arena.findMany({ where: { competitionId }, orderBy: { number: 'asc' } });
    const rows = await this.prisma.db.taoluPerformance.findMany({
      where: { competitionId, arenaId: { not: null } },
      include: PERFORMANCE_INCLUDE,
      orderBy: PERFORMANCE_ORDER,
    });
    return arenas.map((arena) => {
      const performances = rows.filter((p) => p.arenaId === arena.id).map(performanceSummary);
      const { current, next } = currentOfTaoluArena(performances);
      return { arenaId: arena.id, arenaName: arena.name, arenaNumber: arena.number, current, next, performances };
    });
  }

  /** Place des passages sur une aire (à la fin de son programme) ou les retire du programme. */
  async schedule(auth: AuthContext, competitionId: string, input: SchedulePerformancesInput, meta: RequestMeta): Promise<void> {
    const competition = await this.competition(competitionId);
    assertCompetitionEditable(competition);
    if (input.arenaId) {
      const arena = await this.prisma.db.arena.findFirst({ where: { id: input.arenaId, competitionId } });
      if (!arena) throw new NotFoundException('Aire introuvable');
    }
    const rows = await this.prisma.db.taoluPerformance.findMany({
      where: { id: { in: input.performanceIds }, competitionId },
      select: { id: true, status: true, arenaId: true, order: true, categoryId: true, category: { select: { code: true } } },
    });
    if (rows.length !== new Set(input.performanceIds).size) throw new BadRequestException('Passage introuvable dans cette compétition');
    const moving = rows.filter((p) => p.arenaId !== input.arenaId);
    const blocked = moving.find((p) => !NOT_STARTED.includes(p.status) && p.status !== 'DID_NOT_START');
    if (blocked) throw new ConflictException(`Le passage n° ${blocked.order} de ${blocked.category.code} a déjà commencé : il ne change plus d’aire.`);

    const affected = new Set<string>(moving.map((p) => p.arenaId).filter((id): id is string => !!id));
    const ordered = [...moving].sort((a, b) => input.performanceIds.indexOf(a.id) - input.performanceIds.indexOf(b.id));
    await this.prisma.db.$transaction(async (tx) => {
      let next = 1;
      if (input.arenaId) {
        const max = await tx.taoluPerformance.aggregate({ where: { arenaId: input.arenaId }, _max: { sequence: true } });
        next = (max._max.sequence ?? 0) + 1;
      }
      for (const p of ordered) {
        await tx.taoluPerformance.update({ where: { id: p.id }, data: { arenaId: input.arenaId, sequence: input.arenaId ? next++ : null } });
      }
      await this.audit.log(
        {
          action: 'taolu.schedule',
          actorUserId: auth.user.id,
          entityType: 'arena',
          entityId: input.arenaId ?? undefined,
          competitionId,
          after: { arenaId: input.arenaId, performances: ordered.map((p) => `${p.category.code}#${p.order}`) },
        },
        meta,
        tx,
      );
    });
    if (input.arenaId) affected.add(input.arenaId);
    this.notify(competitionId, [...affected]);
  }

  /** Fixe l'ordre complet du programme Taolu d'une aire. */
  async reorder(auth: AuthContext, competitionId: string, arenaId: string, input: ReorderPerformancesInput, meta: RequestMeta): Promise<TaoluArenaScheduleDto> {
    const competition = await this.competition(competitionId);
    assertCompetitionEditable(competition);
    const arena = await this.prisma.db.arena.findFirst({ where: { id: arenaId, competitionId } });
    if (!arena) throw new NotFoundException('Aire introuvable');
    const current = await this.prisma.db.taoluPerformance.findMany({ where: { arenaId }, select: { id: true } });
    const ids = new Set(current.map((p) => p.id));
    if (input.performanceIds.length !== ids.size || input.performanceIds.some((id) => !ids.has(id)) || new Set(input.performanceIds).size !== ids.size) {
      throw new BadRequestException('L’ordre doit contenir exactement les passages de l’aire.');
    }
    await this.prisma.db.$transaction(async (tx) => {
      for (const [index, id] of input.performanceIds.entries()) {
        await tx.taoluPerformance.update({ where: { id }, data: { sequence: index + 1 } });
      }
      await this.audit.log(
        { action: 'taolu.reorder', actorUserId: auth.user.id, entityType: 'arena', entityId: arenaId, competitionId, after: { order: input.performanceIds } },
        meta,
        tx,
      );
    });
    this.notify(competitionId, [arenaId]);
    return (await this.schedules(competitionId)).find((s) => s.arenaId === arenaId)!;
  }

  /** Passage courant d'une aire (en cours ou en notation), sinon le prochain à appeler. */
  async current(competitionId: string, arenaId: string): Promise<TaoluArenaCurrentDto> {
    const arena = await this.prisma.db.arena.findFirst({ where: { id: arenaId, competitionId }, select: { id: true } });
    if (!arena) throw new NotFoundException('Aire introuvable');
    return currentPerformanceOfArena(this.prisma, arenaId);
  }

  private notify(competitionId: string, arenaIds: string[]): void {
    this.realtime.emitToRoom(`competition:${competitionId}`, REALTIME_EVENTS.PERFORMANCES_CHANGED, { competitionId });
    for (const arenaId of arenaIds) this.realtime.emitToRoom(`arena:${arenaId}`, REALTIME_EVENTS.ARENA_CHANGED, { arenaId });
  }

  private async competition(id: string) {
    const competition = await this.prisma.db.competition.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!competition) throw new NotFoundException('Compétition introuvable');
    return competition;
  }
}

export async function currentPerformanceOfArena(
  prisma: PrismaService,
  arenaId: string,
): Promise<TaoluArenaCurrentDto> {
  const rows = await prisma.db.taoluPerformance.findMany({
    where: { arenaId, status: { in: ['IN_PROGRESS', 'SCORING', 'CALLED', 'SCHEDULED'] } },
    select: { id: true, status: true },
    orderBy: PERFORMANCE_ORDER,
  });
  const { current, next } = currentOfTaoluArena(rows);
  return {
    currentPerformanceId: current?.id ?? null,
    nextPerformanceId: next?.id ?? null,
    nextPerformanceStatus: next ? (next.status as 'SCHEDULED' | 'CALLED') : null,
  };
}
