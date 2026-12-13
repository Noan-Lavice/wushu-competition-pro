import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import type { SandaClockState } from '@wcp/rules-engine';
import {
  baselineSchedule,
  matchPlanState,
  OFFICIAL_FUNCTION_LABELS,
  performancePlanState,
  type PlanItem,
  type PlanningSettings,
  projectProgramme,
  REALTIME_EVENTS,
  sandaMatchDurationSec,
} from '@wcp/shared';
import type {
  ArenaOverviewDto,
  ArenaProgrammeDto,
  ArenasOverviewDto,
  MatchSummaryDto,
  OfficialAcrossArenasDto,
  PerformanceSummaryDto,
  PlanningSettingsDto,
  PlanScheduleResultDto,
  ProgrammeItemDto,
} from '@wcp/types';
import { type ApplySchedulesInput, type ArenaPlannedStartInput, type PlanningSettingsInput, planningSettingsSchema } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { assertCompetitionEditable } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { MatchLiveService } from '../sanda/match-live.service.js';
import { MATCH_INCLUDE, matchSummary } from '../sanda/sanda-common.js';
import { PerformanceLiveService } from '../taolu/performance-live.service.js';
import { PERFORMANCE_INCLUDE, PERFORMANCE_ORDER, performanceSummary, toJson } from '../taolu/taolu-common.js';

export const PLANNING_SETTING_KEY = 'planning';

const MATCH_ORDER: Prisma.MatchOrderByWithRelationInput[] = [{ sequence: 'asc' }, { number: 'asc' }];

type MatchRow = Prisma.MatchGetPayload<{ include: typeof MATCH_INCLUDE }>;
type PerformanceRow = Prisma.TaoluPerformanceGetPayload<{ include: typeof PERFORMANCE_INCLUDE }>;

/** Un élément du programme d'une aire, quelle que soit la discipline. */
interface Entry {
  item: ProgrammeItemDto;
  plan: PlanItem;
  clock: SandaClockState | null;
}

function athletesOfMatch(match: MatchSummaryDto): string {
  const red = match.red?.athleteName ?? match.redPending ?? 'À définir';
  const blue = match.blue?.athleteName ?? match.bluePending ?? 'À définir';
  return `${red} – ${blue}`;
}

function matchEntry(row: MatchRow, planning: PlanningSettings | null): Entry {
  const summary = matchSummary(row);
  return {
    item: {
      kind: 'MATCH',
      id: row.id,
      label: `Combat ${row.number}`,
      categoryCode: summary.categoryCode,
      categoryName: summary.categoryName,
      status: row.status,
      athletes: athletesOfMatch(summary),
      scheduledAt: row.scheduledAt?.toISOString() ?? null,
      projectedStartAt: null,
      delayMin: null,
    },
    plan: {
      id: row.id,
      durationSec: planning ? sandaMatchDurationSec(row, planning.sandaChangeoverSec) : 0,
      state: matchPlanState(row.status),
      startedAt: row.startedAt?.getTime() ?? null,
      scheduledAt: row.scheduledAt?.getTime() ?? null,
    },
    clock: row.clockState ? (row.clockState as unknown as SandaClockState) : null,
  };
}

function performanceEntry(row: PerformanceRow, planning: PlanningSettings | null): Entry {
  const summary: PerformanceSummaryDto = performanceSummary(row);
  return {
    item: {
      kind: 'PERFORMANCE',
      id: row.id,
      label: `Passage ${row.order ?? '–'}`,
      categoryCode: summary.categoryCode,
      categoryName: summary.categoryName,
      status: row.status,
      athletes: summary.athlete.athleteName,
      scheduledAt: row.scheduledAt?.toISOString() ?? null,
      projectedStartAt: null,
      delayMin: null,
    },
    plan: {
      id: row.id,
      durationSec: planning?.taoluPerformanceSec ?? 0,
      state: performancePlanState(row.status),
      startedAt: row.startedAt?.getTime() ?? null,
      scheduledAt: row.scheduledAt?.getTime() ?? null,
    },
    clock: null,
  };
}

/** Lit les paramètres de planning enregistrés (null s'ils ne sont pas renseignés ou invalides). */
export function parsePlanning(value: Prisma.JsonValue | null | undefined): PlanningSettings | null {
  const parsed = planningSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Suivi de toutes les aires d'une compétition : avancement, élément en cours
 * et suivants, horaires estimés et retards, jury, appareils et écrans.
 */
@Injectable()
export class BoardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    private readonly matchLive: MatchLiveService,
    private readonly performanceLive: PerformanceLiveService,
  ) {}

  // ---------------------------------------------------------------------------
  // Paramètres de planning
  // ---------------------------------------------------------------------------

  async planning(competitionId: string): Promise<PlanningSettingsDto | null> {
    await this.competition(competitionId);
    return this.readPlanning(competitionId);
  }

  async setPlanning(auth: AuthContext, competitionId: string, input: PlanningSettingsInput, meta: RequestMeta): Promise<PlanningSettingsDto> {
    assertCompetitionEditable(await this.competition(competitionId));
    const before = await this.readPlanning(competitionId);
    await this.prisma.db.$transaction(async (tx) => {
      await tx.competitionSetting.upsert({
        where: { competitionId_key: { competitionId, key: PLANNING_SETTING_KEY } },
        create: { competitionId, key: PLANNING_SETTING_KEY, value: toJson(input) },
        update: { value: toJson(input) },
      });
      await this.audit.log(
        { action: 'planning.update', actorUserId: auth.user.id, entityType: 'competition', entityId: competitionId, competitionId, before, after: input },
        meta,
        tx,
      );
    });
    this.notify(competitionId);
    return input;
  }

  async setPlannedStart(auth: AuthContext, competitionId: string, arenaId: string, input: ArenaPlannedStartInput, meta: RequestMeta): Promise<void> {
    assertCompetitionEditable(await this.competition(competitionId));
    const arena = await this.prisma.db.arena.findFirst({ where: { id: arenaId, competitionId }, select: { id: true, plannedStartAt: true } });
    if (!arena) throw new NotFoundException('Aire introuvable');
    const plannedStartAt = input.plannedStartAt ? new Date(input.plannedStartAt) : null;
    await this.prisma.db.$transaction(async (tx) => {
      await tx.arena.update({ where: { id: arenaId }, data: { plannedStartAt } });
      await this.audit.log(
        {
          action: 'arena.planned_start',
          actorUserId: auth.user.id,
          entityType: 'arena',
          entityId: arenaId,
          competitionId,
          before: { plannedStartAt: arena.plannedStartAt?.toISOString() ?? null },
          after: { plannedStartAt: plannedStartAt?.toISOString() ?? null },
        },
        meta,
        tx,
      );
    });
    this.notify(competitionId, [arenaId]);
  }

  /**
   * Calcule l'horaire prévu des combats et passages des aires.
   * - PLANNED_START : enchaîne tout le programme depuis l'heure de début de l'aire ;
   * - CURRENT_PROGRESS : recale les éléments pas encore commencés sur l'avancement réel.
   */
  async applySchedules(auth: AuthContext, competitionId: string, input: ApplySchedulesInput, meta: RequestMeta): Promise<PlanScheduleResultDto> {
    assertCompetitionEditable(await this.competition(competitionId));
    const planning = await this.readPlanning(competitionId);
    if (!planning) throw new BadRequestException('Renseignez d’abord les durées estimées (temps entre deux combats, durée d’un passage, seuil de retard).');
    const arenas = await this.prisma.db.arena.findMany({
      where: { competitionId, ...(input.arenaIds ? { id: { in: input.arenaIds } } : {}) },
      orderBy: { number: 'asc' },
    });
    if (input.arenaIds && arenas.length !== new Set(input.arenaIds).size) throw new NotFoundException('Aire introuvable dans cette compétition');

    const now = Date.now();
    const updates: { kind: 'MATCH' | 'PERFORMANCE'; id: string; scheduledAt: Date }[] = [];
    const skipped: PlanScheduleResultDto['skipped'] = [];
    for (const arena of arenas) {
      const { sanda, taolu } = await this.entries(arena.id, planning);
      if (sanda.length === 0 && taolu.length === 0) {
        skipped.push({ arenaName: arena.name, reason: 'Aucun combat ni passage sur cette aire' });
        continue;
      }
      if (input.mode === 'PLANNED_START' && !arena.plannedStartAt) {
        skipped.push({ arenaName: arena.name, reason: 'Heure de début prévue non renseignée' });
        continue;
      }
      for (const list of [sanda, taolu]) {
        const active = list.filter((e) => !['CANCELLED'].includes(e.item.status));
        if (input.mode === 'PLANNED_START') {
          for (const s of baselineSchedule(active.map((e) => e.plan), arena.plannedStartAt!.getTime())) {
            updates.push({ kind: active.find((e) => e.plan.id === s.id)!.item.kind, id: s.id, scheduledAt: new Date(s.scheduledAt) });
          }
        } else {
          const projection = projectProgramme(
            active.map((e) => ({ ...e.plan, scheduledAt: null })),
            { now, plannedStartAt: arena.plannedStartAt?.getTime() ?? null },
          );
          for (const p of projection.items) {
            const entry = active.find((e) => e.plan.id === p.id)!;
            if (entry.plan.state !== 'WAITING') continue;
            updates.push({ kind: entry.item.kind, id: p.id, scheduledAt: new Date(p.projectedStartAt) });
          }
        }
      }
    }

    await this.prisma.db.$transaction(async (tx) => {
      for (const u of updates) {
        if (u.kind === 'MATCH') await tx.match.update({ where: { id: u.id }, data: { scheduledAt: u.scheduledAt } });
        else await tx.taoluPerformance.update({ where: { id: u.id }, data: { scheduledAt: u.scheduledAt } });
      }
      await this.audit.log(
        {
          action: 'planning.apply',
          actorUserId: auth.user.id,
          entityType: 'competition',
          entityId: competitionId,
          competitionId,
          after: { mode: input.mode, arenaIds: input.arenaIds ?? 'ALL', updated: updates.length, planning },
        },
        meta,
        tx,
      );
    }, { timeout: 30_000 });
    this.notify(competitionId, arenas.map((a) => a.id));
    return { updated: updates.length, skipped };
  }

  // ---------------------------------------------------------------------------
  // Vue d'ensemble
  // ---------------------------------------------------------------------------

  async overview(competitionId: string): Promise<ArenasOverviewDto> {
    const competition = await this.prisma.db.competition.findUnique({ where: { id: competitionId }, select: { id: true, name: true } });
    if (!competition) throw new NotFoundException('Compétition introuvable');
    const planning = await this.readPlanning(competitionId);
    const now = Date.now();

    const [arenas, matches, performances, assignments, devices, displays] = await Promise.all([
      this.prisma.db.arena.findMany({ where: { competitionId }, orderBy: { number: 'asc' } }),
      this.prisma.db.match.findMany({ where: { competitionId, arenaId: { not: null } }, include: MATCH_INCLUDE, orderBy: MATCH_ORDER }),
      this.prisma.db.taoluPerformance.findMany({ where: { competitionId, arenaId: { not: null } }, include: PERFORMANCE_INCLUDE, orderBy: PERFORMANCE_ORDER }),
      this.prisma.db.arenaAssignment.findMany({
        where: { arena: { competitionId } },
        include: { user: { select: { displayName: true } } },
        orderBy: [{ function: 'asc' }, { panelGroup: 'asc' }, { seatNumber: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.db.device.findMany({ where: { competitionId, status: 'AUTHORIZED', arenaId: { not: null } }, select: { arenaId: true, lastSeenAt: true } }),
      this.prisma.db.publicDisplaySetting.findMany({ where: { competitionId, isActive: true }, select: { id: true, arenaId: true } }),
    ]);

    const result: ArenaOverviewDto[] = [];
    for (const arena of arenas) {
      const sandaEntries = matches.filter((m) => m.arenaId === arena.id).map((m) => matchEntry(m, planning));
      const taoluEntries = performances.filter((p) => p.arenaId === arena.id).map((p) => performanceEntry(p, planning));
      const plannedStartAt = arena.plannedStartAt?.getTime() ?? null;
      const sanda = sandaEntries.length > 0 ? await this.programme('SANDA', sandaEntries, planning, now, plannedStartAt) : null;
      const taolu = taoluEntries.length > 0 ? await this.programme('TAOLU', taoluEntries, planning, now, plannedStartAt) : null;

      const arenaDevices = devices.filter((d) => d.arenaId === arena.id);
      const lastSeen = arenaDevices.reduce<number | null>((max, d) => (d.lastSeenAt && (!max || d.lastSeenAt.getTime() > max) ? d.lastSeenAt.getTime() : max), null);
      const arenaDisplays = displays.filter((d) => d.arenaId === arena.id);

      const officials: ArenaOverviewDto['officials'] = [];
      for (const a of assignments.filter((x) => x.arenaId === arena.id)) {
        let group = officials.find((o) => o.function === a.function);
        if (!group) {
          group = { function: a.function, label: OFFICIAL_FUNCTION_LABELS[a.function], names: [] };
          officials.push(group);
        }
        const seat = a.seatNumber !== null ? `${a.panelGroup ?? ''}${a.seatNumber}. ` : '';
        group.names.push(`${seat}${a.user.displayName}`);
      }

      const warnings: string[] = [];
      if (arena.status === 'PAUSED') warnings.push('Aire en pause');
      if (arena.status === 'CLOSED') warnings.push('Aire fermée');
      if (sanda && taolu) warnings.push('Combats et passages sur la même aire : les horaires de chaque discipline sont estimés séparément.');
      if (planning && !plannedStartAt && (sanda || taolu)) warnings.push('Heure de début prévue non renseignée');
      const hasWork = (sanda?.remaining ?? 0) + (taolu?.remaining ?? 0) > 0;
      if (hasWork && arenaDevices.length === 0) warnings.push('Aucun appareil autorisé rattaché à cette aire');

      result.push({
        arenaId: arena.id,
        number: arena.number,
        name: arena.name,
        color: arena.color,
        status: arena.status,
        plannedStartAt: arena.plannedStartAt?.toISOString() ?? null,
        sanda,
        taolu,
        officials,
        devices: { authorized: arenaDevices.length, lastSeenAt: lastSeen ? new Date(lastSeen).toISOString() : null },
        displays: { total: arenaDisplays.length, connected: arenaDisplays.reduce((n, d) => n + this.realtime.roomSize(`display:${d.id}`), 0) },
        warnings,
      });
    }

    return {
      competitionId,
      competitionName: competition.name,
      serverTime: Date.now(),
      planning,
      arenas: result,
      officials: this.officialsAcrossArenas(assignments, arenas),
    };
  }

  private async programme(
    discipline: 'SANDA' | 'TAOLU',
    all: Entry[],
    planning: PlanningSettings | null,
    now: number,
    plannedStartAt: number | null,
  ): Promise<ArenaProgrammeDto> {
    const entries = all.filter((e) => e.item.status !== 'CANCELLED');
    const done = entries.filter((e) => e.plan.state === 'DONE').length;
    const running = entries.find((e) => e.plan.state === 'RUNNING') ?? null;
    const waiting = entries.filter((e) => e.plan.state === 'WAITING');

    let projectedEndAt: string | null = null;
    let delayMin: number | null = null;
    if (planning) {
      const projection = projectProgramme(entries.map((e) => e.plan), { now, plannedStartAt });
      for (const p of projection.items) {
        const entry = entries.find((e) => e.plan.id === p.id)!;
        entry.item.projectedStartAt = new Date(p.projectedStartAt).toISOString();
        entry.item.delayMin = p.delayMin;
      }
      projectedEndAt = projection.endsAt ? new Date(projection.endsAt).toISOString() : null;
      delayMin = projection.delayMin;
    }

    const current = running ?? waiting[0] ?? null;
    const next = (running ? waiting : waiting.slice(1)).slice(0, 3);
    const startBlockers =
      !running && current
        ? discipline === 'SANDA'
          ? await this.matchLive.startBlockersOf(current.item.id)
          : await this.performanceLive.startBlockersOf(current.item.id)
        : [];

    return {
      discipline,
      total: entries.length,
      done,
      remaining: entries.length - done,
      current: current?.item ?? null,
      running: !!running,
      next: next.map((e) => e.item),
      startBlockers,
      clock: running?.clock ?? null,
      projectedEndAt,
      delayMin,
      late: planning !== null && delayMin !== null && delayMin >= planning.delayThresholdMin,
    };
  }

  private officialsAcrossArenas(
    assignments: { userId: string; arenaId: string; function: keyof typeof OFFICIAL_FUNCTION_LABELS; seatNumber: number | null; panelGroup: string | null; user: { displayName: string } }[],
    arenas: { id: string; name: string; number: number }[],
  ): OfficialAcrossArenasDto[] {
    const byUser = new Map<string, OfficialAcrossArenasDto>();
    for (const a of assignments) {
      const arena = arenas.find((x) => x.id === a.arenaId);
      if (!arena) continue;
      let entry = byUser.get(a.userId);
      if (!entry) {
        entry = { userId: a.userId, name: a.user.displayName, assignments: [], severalArenas: false };
        byUser.set(a.userId, entry);
      }
      entry.assignments.push({
        arenaId: arena.id,
        arenaName: arena.name,
        function: a.function,
        label: OFFICIAL_FUNCTION_LABELS[a.function],
        seatNumber: a.seatNumber,
        panelGroup: a.panelGroup,
      });
    }
    const list = [...byUser.values()];
    for (const entry of list) entry.severalArenas = new Set(entry.assignments.map((a) => a.arenaId)).size > 1;
    return list.sort((a, b) => Number(b.severalArenas) - Number(a.severalArenas) || a.name.localeCompare(b.name, 'fr'));
  }

  // ---------------------------------------------------------------------------

  private async entries(arenaId: string, planning: PlanningSettings): Promise<{ sanda: Entry[]; taolu: Entry[] }> {
    const [matches, performances] = await Promise.all([
      this.prisma.db.match.findMany({ where: { arenaId }, include: MATCH_INCLUDE, orderBy: MATCH_ORDER }),
      this.prisma.db.taoluPerformance.findMany({ where: { arenaId }, include: PERFORMANCE_INCLUDE, orderBy: PERFORMANCE_ORDER }),
    ]);
    return { sanda: matches.map((m) => matchEntry(m, planning)), taolu: performances.map((p) => performanceEntry(p, planning)) };
  }

  private async readPlanning(competitionId: string): Promise<PlanningSettings | null> {
    const row = await this.prisma.db.competitionSetting.findUnique({
      where: { competitionId_key: { competitionId, key: PLANNING_SETTING_KEY } },
      select: { value: true },
    });
    return parsePlanning(row?.value);
  }

  private async competition(competitionId: string) {
    const competition = await this.prisma.db.competition.findUnique({ where: { id: competitionId }, select: { id: true, status: true } });
    if (!competition) throw new NotFoundException('Compétition introuvable');
    return competition;
  }

  private notify(competitionId: string, arenaIds: string[] = []): void {
    this.realtime.emitToRoom(`competition:${competitionId}`, REALTIME_EVENTS.ARENAS_CHANGED, { competitionId });
    for (const arenaId of arenaIds) this.realtime.emitToRoom(`arena:${arenaId}`, REALTIME_EVENTS.ARENA_CHANGED, { arenaId });
  }
}
