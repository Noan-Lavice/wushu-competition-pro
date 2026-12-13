import { ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import type { SandaClockState } from '@wcp/rules-engine';
import { WIN_METHOD_LABELS } from '@wcp/shared';
import type {
  Corner,
  DisplayAthleteDto,
  DisplayConfig,
  DisplayMode,
  DisplayViewDto,
  GeneralDisplayArenaDto,
  GeneralDisplayDto,
  SandaDisplayDto,
  SandaDisplayMatchDto,
  TaoluDisplayDto,
  TaoluDisplayPerformanceDto,
} from '@wcp/types';
import { hashToken } from '../auth/sessions.service.js';
import type { RequestMeta } from '../common/request-meta.js';
import { decimalToString } from '../common/competition-access.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RankingsService } from '../rankings/rankings.service.js';
import { athleteName } from '../registrations/registrations.service.js';
import { MatchLiveService } from '../sanda/match-live.service.js';
import { PerformanceLiveService } from '../taolu/performance-live.service.js';
import { readDisplayConfig } from './display-config.js';

/** Écran authentifié par son jeton. */
export interface DisplayIdentity {
  id: string;
  competitionId: string;
  arenaId: string | null;
  mode: DisplayMode;
  isActive: boolean;
}

const MATCH_ORDER: Prisma.MatchOrderByWithRelationInput[] = [{ sequence: 'asc' }, { number: 'asc' }];
const PERFORMANCE_ORDER: Prisma.TaoluPerformanceOrderByWithRelationInput[] = [{ sequence: 'asc' }, { categoryId: 'asc' }, { order: 'asc' }];

const MATCH_WAITING = ['SCHEDULED', 'READY'] as const;
const MATCH_RUNNING = ['IN_PROGRESS', 'PAUSED'] as const;
const MATCH_ENDED = ['FINISHED', 'VALIDATED', 'PUBLISHED'] as const;
const PERF_WAITING = ['SCHEDULED', 'CALLED'] as const;
const PERF_RUNNING = ['IN_PROGRESS', 'SCORING'] as const;
const PERF_ENDED = ['SCORED', 'VALIDATED', 'PUBLISHED', 'DID_NOT_START'] as const;

const PERSON_SELECT = {
  id: true,
  bibNumber: true,
  athlete: { select: { firstName: true, lastName: true, country: true } },
  club: { select: { name: true, country: true } },
} as const satisfies Prisma.RegistrationSelect;
type PersonRow = Prisma.RegistrationGetPayload<{ select: typeof PERSON_SELECT }>;

const SHORT_PERSON = { athlete: { select: { firstName: true, lastName: true } } } as const satisfies Prisma.RegistrationSelect;

const ignore = () => undefined;

/** Construction en cours d'une vue, et éventuelle construction suivante déjà demandée. */
interface Flight {
  running: Promise<DisplayViewDto>;
  queued: Promise<DisplayViewDto> | null;
}
/** L'heure de dernière lecture n'est enregistrée qu'une fois par minute. */
const SEEN_EVERY_MS = 60_000;

function person(row: PersonRow | null, config: DisplayConfig): DisplayAthleteDto | null {
  if (!row) return null;
  return {
    name: athleteName(row.athlete),
    club: config.showClubs ? (row.club?.name ?? null) : null,
    country: config.showCountry ? (row.athlete.country ?? row.club?.country ?? null) : null,
    bib: row.bibNumber,
  };
}

const shortName = (row: { athlete: { firstName: string; lastName: string } } | null, fallback: string) => (row ? athleteName(row.athlete) : fallback);

/**
 * Vue d'un écran public, construite côté serveur à partir des seules
 * informations publiques : aucun nom de juge, aucune note avant le moment
 * choisi pour l'écran, aucun identifiant interne utile à une saisie.
 */
@Injectable()
export class DisplayViewService {
  private readonly flights = new Map<string, Flight>();
  private readonly seen = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly matchLive: MatchLiveService,
    private readonly performanceLive: PerformanceLiveService,
    private readonly rankings: RankingsService,
  ) {}

  /** Écran correspondant au jeton, actif ou non (null si le jeton est inconnu). */
  async identify(token: string | null | undefined): Promise<DisplayIdentity | null> {
    if (!token || token.length < 20 || token.length > 200) return null;
    const row = await this.prisma.db.publicDisplaySetting.findUnique({
      where: { accessTokenHash: hashToken(token) },
      select: { id: true, competitionId: true, arenaId: true, mode: true, isActive: true },
    });
    if (!row) return null;
    return { id: row.id, competitionId: row.competitionId, arenaId: row.arenaId, mode: row.mode as DisplayMode, isActive: row.isActive };
  }

  forget(displayId: string): void {
    this.seen.delete(displayId);
  }

  async viewForToken(token: string | undefined, meta: RequestMeta): Promise<DisplayViewDto> {
    const identity = await this.identify(token);
    if (!identity) throw new UnauthorizedException('Lien d’écran inconnu ou remplacé');
    // Écran mis en pause par l'organisation : le téléviseur garde son lien et attend la réactivation.
    if (!identity.isActive) throw new ForbiddenException('Écran désactivé par l’organisation');
    await this.markSeen(identity.id, meta);
    return this.coalesce(identity.id);
  }

  /**
   * Plusieurs téléviseurs ouverts avec un même lien relisent la vue au même
   * moment : une seule construction à la fois par écran. Une demande arrivée
   * pendant une construction attend la suivante, qui commence après elle : la
   * vue renvoyée n'est jamais antérieure à la demande.
   */
  private coalesce(id: string): Promise<DisplayViewDto> {
    const flight = this.flights.get(id);
    if (!flight) return this.start(id);
    flight.queued ??= flight.running.then(ignore, ignore).then(() => this.start(id));
    return flight.queued;
  }

  private start(id: string): Promise<DisplayViewDto> {
    const flight: Flight = { running: this.build(id), queued: null };
    this.flights.set(id, flight);
    void flight.running.then(ignore, ignore).then(() => {
      if (this.flights.get(id) === flight && !flight.queued) this.flights.delete(id);
    });
    return flight.running;
  }

  private async markSeen(id: string, meta: RequestMeta): Promise<void> {
    const last = this.seen.get(id) ?? 0;
    if (Date.now() - last < SEEN_EVERY_MS) return;
    this.seen.set(id, Date.now());
    await this.prisma.db.publicDisplaySetting.update({ where: { id }, data: { lastSeenAt: new Date(), lastIp: meta.ip?.slice(0, 64) ?? null } });
  }

  private async build(displayId: string): Promise<DisplayViewDto> {
    const display = await this.prisma.db.publicDisplaySetting.findUnique({
      where: { id: displayId },
      include: {
        competition: { select: { id: true, name: true, city: true } },
        arena: { select: { id: true, number: true, name: true, status: true, color: true } },
      },
    });
    if (!display) throw new NotFoundException('Écran introuvable');
    const config = readDisplayConfig(display.config);
    const mode = display.mode as DisplayMode;
    const view: DisplayViewDto = {
      display: { id: display.id, name: display.name, mode, config },
      competition: display.competition,
      arena: display.arena,
      serverTime: Date.now(),
      sanda: null,
      taolu: null,
      general: null,
    };
    if (mode === 'SANDA' && display.arena) view.sanda = await this.sanda(display.arena.id, config);
    if (mode === 'TAOLU' && display.arena) view.taolu = await this.taolu(display.competitionId, display.arena.id, config);
    if (mode === 'GENERAL') view.general = await this.general(display.competitionId, config);
    view.serverTime = Date.now();
    return view;
  }

  // ---------------------------------------------------------------------------
  // Sanda : combat en cours (ou dernier terminé, ou prochain) et combats suivants
  // ---------------------------------------------------------------------------

  private async sanda(arenaId: string, config: DisplayConfig): Promise<SandaDisplayDto> {
    const matches = await this.prisma.db.match.findMany({
      where: { arenaId, status: { not: 'CANCELLED' } },
      select: {
        id: true,
        number: true,
        status: true,
        endedAt: true,
        category: { select: { code: true } },
        red: { select: SHORT_PERSON },
        blue: { select: SHORT_PERSON },
      },
      orderBy: MATCH_ORDER,
    });
    const running = matches.find((m) => (MATCH_RUNNING as readonly string[]).includes(m.status));
    const waiting = matches.filter((m) => (MATCH_WAITING as readonly string[]).includes(m.status));
    const lastEnded = matches
      .filter((m) => (MATCH_ENDED as readonly string[]).includes(m.status) && m.endedAt)
      .sort((a, b) => b.endedAt!.getTime() - a.endedAt!.getTime())[0];
    // Entre deux combats, le dernier résultat reste affiché jusqu'au début du suivant.
    const current = running ?? lastEnded ?? waiting[0] ?? null;
    const next = waiting.filter((m) => m.id !== current?.id).slice(0, 3);
    return {
      match: current ? await this.sandaMatch(current.id, config) : null,
      next: next.map((m) => ({
        number: m.number,
        categoryCode: m.category.code,
        red: shortName(m.red, 'À définir'),
        blue: shortName(m.blue, 'À définir'),
      })),
    };
  }

  private async sandaMatch(matchId: string, config: DisplayConfig): Promise<SandaDisplayMatchDto> {
    const state = await this.matchLive.buildState(matchId);
    const match = state.match;
    const people = await this.people([match.red?.registrationId, match.blue?.registrationId], config);
    const evaluation = state.evaluation;
    const clock: SandaClockState | null = state.clock;
    const completed = clock?.completedRounds ?? 0;
    const currentRound = clock ? Math.max(1, clock.phase === 'REST' && clock.nextRound ? clock.nextRound : clock.round) : 1;

    const resultVisible = config.publishedOnly ? match.status === 'PUBLISHED' : ['VALIDATED', 'PUBLISHED'].includes(match.status);
    const ended = ['FINISHED', 'VALIDATED', 'PUBLISHED'].includes(match.status);

    return {
      id: match.id,
      number: match.number,
      categoryCode: match.categoryCode,
      categoryName: match.categoryName,
      roundLabel: match.roundLabel,
      status: match.status,
      roundsCount: match.roundsCount,
      clock,
      red: match.red ? (people.get(match.red.registrationId) ?? null) : null,
      blue: match.blue ? (people.get(match.blue.registrationId) ?? null) : null,
      redPending: match.redPending,
      bluePending: match.bluePending,
      rounds: (evaluation?.rounds ?? [])
        .filter((r) => r.round <= completed)
        .map((r) => ({ round: r.round, winner: r.winner ?? 'DRAW' })),
      roundsWon: evaluation?.roundsWon ?? { RED: 0, BLUE: 0 },
      penalties: state.eventTypes
        .filter((t) => t.kind === 'PENALTY' || t.kind === 'COUNT')
        .map((t) => ({ code: t.code, label: t.label, RED: evaluation?.eventCounts[t.code]?.RED ?? 0, BLUE: evaluation?.eventCounts[t.code]?.BLUE ?? 0 })),
      sheets:
        config.showLiveSheets && evaluation
          ? evaluation.sheets.map((s) => ({ seat: s.seat, round: s.rounds[currentRound] ?? { RED: 0, BLUE: 0 }, total: s.total }))
          : null,
      result: ended
        ? resultVisible
          ? { winnerCorner: match.winnerCorner as Corner | null, winMethod: match.winMethod, validated: true }
          : { winnerCorner: null, winMethod: null, validated: false }
        : null,
    };
  }

  // ---------------------------------------------------------------------------
  // Taolu : passage en cours (ou dernier noté, ou prochain), suivants, classement
  // ---------------------------------------------------------------------------

  private async taolu(competitionId: string, arenaId: string, config: DisplayConfig): Promise<TaoluDisplayDto> {
    const performances = await this.prisma.db.taoluPerformance.findMany({
      where: { arenaId, status: { not: 'CANCELLED' } },
      select: {
        id: true,
        order: true,
        status: true,
        finishedAt: true,
        updatedAt: true,
        categoryId: true,
        category: { select: { code: true } },
        registration: { select: SHORT_PERSON },
      },
      orderBy: PERFORMANCE_ORDER,
    });
    const running = performances.find((p) => (PERF_RUNNING as readonly string[]).includes(p.status));
    const waiting = performances.filter((p) => (PERF_WAITING as readonly string[]).includes(p.status));
    const called = waiting.find((p) => p.status === 'CALLED');
    const lastEnded = performances
      .filter((p) => (PERF_ENDED as readonly string[]).includes(p.status) && p.status !== 'DID_NOT_START')
      .sort((a, b) => (b.finishedAt ?? b.updatedAt).getTime() - (a.finishedAt ?? a.updatedAt).getTime())[0];
    // Un athlète appelé passe devant la dernière note ; sinon la note reste jusqu'au passage suivant.
    const current = running ?? called ?? lastEnded ?? waiting[0] ?? null;
    const next = waiting.filter((p) => p.id !== current?.id).slice(0, 3);

    const performance = current ? await this.taoluPerformance(current.id, config) : null;
    let ranking: TaoluDisplayDto['ranking'] = null;
    if (config.showRanking && current) {
      const category = await this.rankings.category(competitionId, current.categoryId);
      const rows = config.publishedOnly ? (category.published?.rows ?? null) : category.rows;
      if (rows) {
        ranking = {
          categoryCode: category.code,
          categoryName: category.name,
          published: config.publishedOnly,
          scoreDecimals: category.scoreDecimals,
          rows: rows
            .filter((r) => r.rank !== null)
            .slice(0, 8)
            .map((r) => ({ rank: r.rank, name: r.athleteName, club: config.showClubs ? r.clubName : null, score: r.score })),
        };
      }
    }
    return {
      performance,
      next: next.map((p) => ({ order: p.order ?? 0, categoryCode: p.category.code, athlete: shortName(p.registration, '') })),
      ranking,
    };
  }

  private async taoluPerformance(performanceId: string, config: DisplayConfig): Promise<TaoluDisplayPerformanceDto> {
    const row = await this.prisma.db.taoluPerformance.findUniqueOrThrow({
      where: { id: performanceId },
      select: {
        id: true,
        categoryId: true,
        event: true,
        weapon: true,
        order: true,
        status: true,
        category: { select: { code: true, name: true } },
        registration: { select: PERSON_SELECT },
      },
    });
    const [total, scores] = await Promise.all([
      this.prisma.db.taoluPerformance.count({ where: { categoryId: row.categoryId, status: { not: 'CANCELLED' } } }),
      this.performanceLive.publicScores(performanceId, { beforeValidation: config.showScoresBeforeValidation, publishedOnly: config.publishedOnly }),
    ]);
    const result = scores?.visible ? scores.result : null;
    return {
      id: row.id,
      categoryCode: row.category.code,
      categoryName: row.category.name,
      event: row.event,
      weapon: row.weapon,
      order: row.order ?? 0,
      totalInCategory: total,
      status: row.status,
      athlete: person(row.registration, config)!,
      scoresVisible: !!scores?.visible,
      panels: (result?.panels ?? []).map((p) => ({
        code: p.code,
        label: p.label,
        score: p.score,
        judges: p.judges.map((j) => ({ seat: j.seat, score: j.score, excluded: j.excluded })),
      })),
      deductions: (result?.headDeductions ?? []).map((d) => ({ label: d.label, value: d.value })),
      finalScore: scores?.visible ? scores.finalScore : null,
      finalDecimals: scores?.finalDecimals ?? null,
      validated: !!scores?.validated,
    };
  }

  // ---------------------------------------------------------------------------
  // Écran général : toutes les aires, derniers résultats, podiums, médailles
  // ---------------------------------------------------------------------------

  private async general(competitionId: string, config: DisplayConfig): Promise<GeneralDisplayDto> {
    const pages = new Set(config.generalPages);
    const [arenas, results, rankings] = await Promise.all([
      pages.has('ARENAS') ? this.generalArenas(competitionId) : Promise.resolve([]),
      pages.has('RESULTS') ? this.recentResults(competitionId, config) : Promise.resolve([]),
      pages.has('PODIUMS') || pages.has('MEDALS') ? this.rankings.competition(competitionId, {}) : Promise.resolve(null),
    ]);
    return {
      arenas,
      results,
      podiums: pages.has('PODIUMS')
        ? (rankings?.categories ?? [])
            .filter((c) => c.published && c.podium.length > 0)
            .map((c) => ({
              categoryCode: c.code,
              categoryName: c.name,
              rows: c.podium.map((p) => ({ rank: p.rank, name: p.athleteName, club: config.showClubs ? p.clubName : null })),
            }))
        : [],
      medals: pages.has('MEDALS') ? (rankings?.clubs ?? []).map((c) => ({ rank: c.rank, label: c.label, gold: c.gold, silver: c.silver, bronze: c.bronze, total: c.total })) : [],
    };
  }

  private async generalArenas(competitionId: string): Promise<GeneralDisplayArenaDto[]> {
    const [arenas, matches, performances] = await Promise.all([
      this.prisma.db.arena.findMany({ where: { competitionId, status: { not: 'CLOSED' } }, orderBy: { number: 'asc' } }),
      this.prisma.db.match.findMany({
        where: { competitionId, arenaId: { not: null }, status: { in: [...MATCH_WAITING, ...MATCH_RUNNING] } },
        select: { id: true, arenaId: true, number: true, status: true, clockState: true, category: { select: { code: true } }, red: { select: SHORT_PERSON }, blue: { select: SHORT_PERSON } },
        orderBy: MATCH_ORDER,
      }),
      this.prisma.db.taoluPerformance.findMany({
        where: { competitionId, arenaId: { not: null }, status: { in: [...PERF_WAITING, ...PERF_RUNNING] } },
        select: { id: true, arenaId: true, order: true, status: true, category: { select: { code: true } }, registration: { select: SHORT_PERSON } },
        orderBy: PERFORMANCE_ORDER,
      }),
    ]);
    const STATUS: Record<string, string> = {
      SCHEDULED: 'À venir',
      READY: 'Prêt',
      IN_PROGRESS: 'En cours',
      PAUSED: 'Interrompu',
      CALLED: 'Appelé',
      SCORING: 'Notation',
    };
    return arenas.map((arena) => {
      const items = [
        ...matches
          .filter((m) => m.arenaId === arena.id)
          .map((m) => ({
            kind: 'MATCH' as const,
            running: (MATCH_RUNNING as readonly string[]).includes(m.status),
            label: `Combat ${m.number}`,
            categoryCode: m.category.code,
            athletes: `${shortName(m.red, 'À définir')} – ${shortName(m.blue, 'À définir')}`,
            status: STATUS[m.status] ?? m.status,
            clock: m.clockState ? (m.clockState as unknown as SandaClockState) : null,
          })),
        ...performances
          .filter((p) => p.arenaId === arena.id)
          .map((p) => ({
            kind: 'PERFORMANCE' as const,
            running: (PERF_RUNNING as readonly string[]).includes(p.status) || p.status === 'CALLED',
            label: `Passage ${p.order ?? '–'}`,
            categoryCode: p.category.code,
            athletes: shortName(p.registration, ''),
            status: STATUS[p.status] ?? p.status,
            clock: null,
          })),
      ];
      const current = items.find((i) => i.running) ?? items[0] ?? null;
      const next = items.filter((i) => i !== current).slice(0, 3);
      return {
        id: arena.id,
        number: arena.number,
        name: arena.name,
        status: arena.status,
        current: current ? { kind: current.kind, label: current.label, categoryCode: current.categoryCode, athletes: current.athletes, status: current.status, clock: current.clock } : null,
        next: next.map((i) => ({ kind: i.kind, label: i.label, categoryCode: i.categoryCode, athletes: i.athletes })),
      };
    });
  }

  private async recentResults(competitionId: string, config: DisplayConfig): Promise<GeneralDisplayDto['results']> {
    const statuses = config.publishedOnly ? (['PUBLISHED'] as const) : (['VALIDATED', 'PUBLISHED'] as const);
    const [matches, performances] = await Promise.all([
      this.prisma.db.match.findMany({
        where: { competitionId, status: { in: [...statuses] }, resultValidatedAt: { not: null } },
        select: {
          number: true,
          winnerCorner: true,
          winMethod: true,
          resultValidatedAt: true,
          publishedAt: true,
          category: { select: { code: true } },
          red: { select: SHORT_PERSON },
          blue: { select: SHORT_PERSON },
        },
        orderBy: { resultValidatedAt: 'desc' },
        take: 10,
      }),
      this.prisma.db.taoluPerformance.findMany({
        where: { competitionId, status: { in: [...statuses] }, validatedAt: { not: null } },
        select: { order: true, finalScore: true, validatedAt: true, publishedAt: true, category: { select: { code: true } }, registration: { select: SHORT_PERSON } },
        orderBy: { validatedAt: 'desc' },
        take: 10,
      }),
    ]);
    const list: (GeneralDisplayDto['results'][number] & { time: number })[] = [
      ...matches.map((m) => {
        const winner = m.winnerCorner === 'RED' ? m.red : m.winnerCorner === 'BLUE' ? m.blue : null;
        const loser = m.winnerCorner === 'RED' ? m.blue : m.winnerCorner === 'BLUE' ? m.red : null;
        const method = m.winMethod ? WIN_METHOD_LABELS[m.winMethod] : null;
        const at = (config.publishedOnly ? m.publishedAt : null) ?? m.resultValidatedAt!;
        return {
          kind: 'MATCH' as const,
          label: `Combat ${m.number}`,
          categoryCode: m.category.code,
          text: winner ? `${shortName(winner, '')} bat ${shortName(loser, '–')}${method ? ` (${method})` : ''}` : 'Sans vainqueur',
          at: at.toISOString(),
          time: at.getTime(),
        };
      }),
      ...performances.map((p) => {
        const at = (config.publishedOnly ? p.publishedAt : null) ?? p.validatedAt!;
        const score = decimalToString(p.finalScore);
        return {
          kind: 'PERFORMANCE' as const,
          label: `Passage ${p.order ?? '–'}`,
          categoryCode: p.category.code,
          text: `${shortName(p.registration, '')} : ${score ? score.replace('.', ',') : 'sans note'}`,
          at: at.toISOString(),
          time: at.getTime(),
        };
      }),
    ];
    return list
      .sort((a, b) => b.time - a.time)
      .slice(0, 10)
      .map(({ time: _time, ...rest }) => rest);
  }

  /** Athlètes affichés (nom, club, pays) selon les réglages de l'écran. */
  private async people(ids: (string | undefined)[], config: DisplayConfig): Promise<Map<string, DisplayAthleteDto>> {
    const list = ids.filter((id): id is string => !!id);
    if (list.length === 0) return new Map();
    const rows = await this.prisma.db.registration.findMany({ where: { id: { in: list } }, select: PERSON_SELECT });
    return new Map(rows.map((r) => [r.id, person(r, config)!]));
  }
}
