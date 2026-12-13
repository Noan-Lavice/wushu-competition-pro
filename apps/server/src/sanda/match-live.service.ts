import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import {
  adjustClock,
  ClockError,
  clockDeadline,
  clockElapsedMs,
  endClock,
  endRest,
  evaluateSandaMatch,
  finishRound,
  initialClock,
  pauseClock,
  recoverClock,
  resetRound,
  resumeClock,
  type SandaClockState,
  type SandaEvaluation,
  type SandaOutcome,
  type SandaRules,
  startClock,
  startRest,
} from '@wcp/rules-engine';
import { PERMISSIONS, REALTIME_EVENTS, WIN_METHOD_LABELS } from '@wcp/shared';
import type { Corner, MatchOfficialsDto, MatchStateDto, ResultRevisionDto, WinMethod } from '@wcp/types';
import type {
  ClockActionInput,
  CorrectMatchResultInput,
  MatchDecisionInput,
  RecordScoreEventInput,
  ReviewScoreEventInput,
  ValidateMatchResultInput,
} from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MaintenanceService } from '../maintenance/maintenance.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import {
  arenaOfficials,
  assertCan,
  KeyedMutex,
  MATCH_INCLUDE,
  type MatchRow,
  matchSandaRules,
  matchSummary,
  NOT_STARTED,
  parseOfficials,
  RESULT_FINAL,
} from './sanda-common.js';

type Tx = Prisma.TransactionClient;

/** Origine du résultat enregistré sur le combat. */
interface ResultDetails {
  source: 'ENGINE' | 'MANUAL';
  outcome: SandaOutcome;
  decidedById?: string;
}

const LIVE_INCLUDE = {
  ...MATCH_INCLUDE,
  competition: { select: { status: true } },
  scoreEvents: {
    orderBy: [{ occurredAt: 'asc' }, { receivedAt: 'asc' }],
    include: { author: { select: { displayName: true } }, validatedBy: { select: { displayName: true } } },
  },
  clockEvents: { orderBy: { createdAt: 'asc' }, include: { user: { select: { displayName: true } } } },
} as const satisfies Prisma.MatchInclude;

type LiveRow = Prisma.MatchGetPayload<{ include: typeof LIVE_INCLUDE }>;

const toJson = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

function readClock(row: { clockState: Prisma.JsonValue | null }): SandaClockState | null {
  return row.clockState ? (row.clockState as unknown as SandaClockState) : null;
}

function readDetails(row: { resultDetails: Prisma.JsonValue | null }): ResultDetails | null {
  return row.resultDetails ? (row.resultDetails as unknown as ResultDetails) : null;
}

function winnerFields(outcome: SandaOutcome): { winnerCorner: Corner | null; winMethod: WinMethod | null; winMethodDetail: string | null } {
  if (outcome.kind === 'WINNER') return { winnerCorner: outcome.winner, winMethod: outcome.method, winMethodDetail: outcome.detail.slice(0, 200) };
  return { winnerCorner: null, winMethod: null, winMethodDetail: null };
}

/** Après la fin du combat, un résultat « à poursuivre » n'a plus de sens : décision requise. */
function finalOutcome(outcome: SandaOutcome): SandaOutcome {
  if (outcome.kind !== 'CONTINUE') return outcome;
  return { kind: 'DECISION_REQUIRED', detail: 'Le combat s’est terminé avant que le règlement ne désigne un vainqueur : décision requise' };
}

/**
 * Déroulement en direct d'un combat Sanda : chronomètre officiel, événements,
 * fin de combat, validation, publication et correction des résultats.
 * Toutes les opérations d'un combat sont exécutées l'une après l'autre ; le
 * temps vient uniquement de l'horloge de ce serveur.
 */
@Injectable()
export class MatchLiveService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MatchLiveService.name);
  private readonly mutex = new KeyedMutex();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private destroyed = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    maintenance: MaintenanceService,
  ) {
    // Après une restauration, les chronomètres repartent de l'état restauré.
    maintenance.onRestored('chronomètres Sanda', async () => {
      for (const timer of this.timers.values()) clearTimeout(timer);
      this.timers.clear();
      await this.recoverAll();
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.recoverAll();
  }

  onModuleDestroy(): void {
    this.destroyed = true;
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  // ---------------------------------------------------------------------------
  // Lecture
  // ---------------------------------------------------------------------------

  async state(competitionId: string, matchId: string): Promise<MatchStateDto> {
    const exists = await this.prisma.db.match.findFirst({ where: { id: matchId, competitionId }, select: { id: true } });
    if (!exists) throw new NotFoundException('Combat introuvable');
    return this.buildState(matchId);
  }

  async buildState(matchId: string): Promise<MatchStateDto> {
    const row = await this.prisma.db.match.findUnique({ where: { id: matchId }, include: LIVE_INCLUDE });
    if (!row) throw new NotFoundException('Combat introuvable');
    const rules = await matchSandaRules(this.prisma, row.ruleVersionId);
    const clock = readClock(row);
    const officials = parseOfficials(row.officials) ?? (row.arenaId ? await arenaOfficials(this.prisma, row.arenaId) : null);
    const evaluation = rules ? this.evaluate(rules, row, clock) : null;
    const revisions = await this.prisma.db.resultRevision.findMany({
      where: { entityType: 'MATCH', entityId: row.id },
      orderBy: { revision: 'asc' },
      include: { createdBy: { select: { displayName: true } } },
    });
    const typeLabels = new Map(rules?.eventTypes.map((t) => [t.code, t.label]) ?? []);
    return {
      match: matchSummary(row),
      serverTime: Date.now(),
      clock,
      officials,
      rules: rules ? { judging: rules.judging, decision: rules.decision } : null,
      eventTypes: rules?.eventTypes ?? [],
      evaluation,
      proposal: this.proposal(row, evaluation),
      events: row.scoreEvents.map((e) => ({
        id: e.id,
        clientEventId: e.clientEventId,
        type: e.type,
        typeLabel: typeLabels.get(e.type) ?? e.type,
        corner: e.corner,
        roundNumber: e.roundNumber,
        judgeSeat: e.judgeSeat,
        authorUserId: e.authorUserId,
        authorName: e.author?.displayName ?? null,
        status: e.status,
        occurredAt: e.occurredAt.toISOString(),
        receivedAt: e.receivedAt.toISOString(),
        clockMs: e.clockMs,
        validatedByName: e.validatedBy?.displayName ?? null,
        validatedAt: e.validatedAt?.toISOString() ?? null,
        reason: e.reason,
      })),
      clockEvents: row.clockEvents.map((c) => ({
        id: c.id,
        action: c.action,
        roundNumber: c.roundNumber,
        elapsedMs: c.elapsedMs,
        reason: c.reason,
        userName: c.user?.displayName ?? null,
        createdAt: c.createdAt.toISOString(),
      })),
      revisions: revisions.map((r) => {
        const data = (r.data ?? {}) as { winnerCorner?: Corner | null; winMethod?: WinMethod | null; detail?: string | null };
        return {
          revision: r.revision,
          createdAt: r.createdAt.toISOString(),
          createdByName: r.createdBy?.displayName ?? null,
          reason: r.reason,
          winnerCorner: data.winnerCorner ?? null,
          winMethod: data.winMethod ?? null,
          detail: data.detail ?? null,
        } satisfies ResultRevisionDto;
      }),
      startBlockers: NOT_STARTED.includes(row.status) ? await this.startBlockers(row, rules, officials) : [],
    };
  }

  private evaluate(rules: SandaRules, row: LiveRow, clock: SandaClockState | null): SandaEvaluation {
    return evaluateSandaMatch({
      rules,
      roundsCount: row.roundsCount,
      completedRounds: clock?.completedRounds ?? 0,
      events: row.scoreEvents
        .filter((e) => e.corner && e.roundNumber)
        .map((e) => ({ type: e.type, corner: e.corner!, roundNumber: e.roundNumber!, judgeSeat: e.judgeSeat, status: e.status })),
      weightsKg: {
        RED: row.red?.weighIns[0]?.measuredWeightKg.toString() ?? null,
        BLUE: row.blue?.weighIns[0]?.measuredWeightKg.toString() ?? null,
      },
    });
  }

  private proposal(row: LiveRow, evaluation: SandaEvaluation | null): SandaOutcome | null {
    if (!['FINISHED', 'VALIDATED', 'PUBLISHED'].includes(row.status)) return null;
    const details = readDetails(row);
    if (details?.source === 'MANUAL') return details.outcome;
    return evaluation ? finalOutcome(evaluation.outcome) : (details?.outcome ?? null);
  }

  /** Ce qui empêche de démarrer ce combat (vide s'il a déjà commencé). */
  async startBlockersOf(matchId: string): Promise<string[]> {
    const row = await this.prisma.db.match.findUnique({ where: { id: matchId }, include: MATCH_INCLUDE });
    if (!row || !NOT_STARTED.includes(row.status)) return [];
    const rules = await matchSandaRules(this.prisma, row.ruleVersionId);
    const officials = parseOfficials(row.officials) ?? (row.arenaId ? await arenaOfficials(this.prisma, row.arenaId) : null);
    return this.startBlockers(row, rules, officials);
  }

  private async startBlockers(row: LiveRow | MatchRow, rules: SandaRules | null, officials: MatchOfficialsDto | null): Promise<string[]> {
    const blockers: string[] = [];
    if (row.status === 'SCHEDULED' || !row.redRegistrationId || !row.blueRegistrationId) blockers.push('Les deux athlètes ne sont pas encore connus');
    const competition = await this.prisma.db.competition.findUnique({ where: { id: row.competitionId }, select: { status: true } });
    if (competition?.status !== 'IN_PROGRESS') blockers.push('La compétition doit être « En cours » pour démarrer un combat');
    if (!row.arenaId) blockers.push('Placez le combat sur une aire');
    if (!rules) blockers.push('Règles de combat introuvables pour ce combat');
    if (rules && officials) {
      if (rules.judging.mode === 'JUDGES') {
        const seats = new Set(officials.judges.map((j) => j.seat));
        const missing = Array.from({ length: rules.judging.judgesCount ?? 0 }, (_, i) => i + 1).filter((s) => !seats.has(s));
        if (missing.length > 0) blockers.push(`Jury incomplet : siège${missing.length > 1 ? 's' : ''} ${missing.join(', ')} sans juge`);
      }
      if (rules.eventTypes.some((t) => t.requiresValidation) && !officials.referee) {
        blockers.push('Aucun arbitre central sur l’aire (des événements doivent être validés par l’arbitre)');
      }
    }
    if (row.arenaId) {
      const running = await this.prisma.db.match.findFirst({
        where: { arenaId: row.arenaId, status: 'IN_PROGRESS', id: { not: row.id } },
        select: { number: true },
      });
      if (running) blockers.push(`Le combat ${running.number} est en cours sur cette aire`);
    }
    return blockers;
  }

  // ---------------------------------------------------------------------------
  // Chronomètre
  // ---------------------------------------------------------------------------

  clock(auth: AuthContext, competitionId: string, matchId: string, input: ClockActionInput, meta: RequestMeta): Promise<MatchStateDto> {
    return this.mutex.run(matchId, async () => {
      const row = await this.load(competitionId, matchId);
      assertCan(auth, PERMISSIONS.MATCHES_TIMER_CONTROL, { competitionId, arenaId: row.arenaId });
      const rules = await matchSandaRules(this.prisma, row.ruleVersionId);
      const now = Date.now();

      try {
        if (input.action === 'START' && row.status === 'READY') {
          await this.startMatch(auth, row, rules, now, meta);
        } else {
          if (row.status !== 'IN_PROGRESS') throw new ConflictException('Le combat n’est pas en cours.');
          let clock = readClock(row)!;
          const userId = auth.user.id;
          switch (input.action) {
            case 'START':
              clock = startClock(clock, now);
              await this.saveClock(row.id, clock, now, 'START', userId, null, { roundStart: true });
              break;
            case 'PAUSE':
              clock = pauseClock(clock, now, input.reason ?? null);
              await this.saveClock(row.id, clock, now, 'PAUSE', userId, input.reason ?? null);
              break;
            case 'RESUME':
              clock = resumeClock(clock, now);
              await this.saveClock(row.id, clock, now, 'RESUME', userId, null);
              break;
            case 'ADJUST':
              clock = adjustClock(clock, now, input.elapsedMs);
              await this.saveClock(row.id, clock, now, 'ADJUST', userId, null);
              await this.audit.log(
                { action: 'match.clock.adjust', actorUserId: userId, entityType: 'match', entityId: row.id, competitionId, after: { round: clock.round, elapsedMs: input.elapsedMs } },
                meta,
              );
              break;
            case 'RESET_ROUND':
              clock = resetRound(clock, now);
              await this.saveClock(row.id, clock, now, 'RESET_ROUND', userId, null);
              await this.audit.log(
                { action: 'match.clock.reset', actorUserId: userId, entityType: 'match', entityId: row.id, competitionId, after: { round: clock.round } },
                meta,
              );
              break;
            case 'END_ROUND':
              await this.endRound(row, rules, finishRound(clock, now), now, userId);
              break;
            case 'END_REST':
              clock = endRest(clock, now);
              await this.saveClock(row.id, clock, now, 'REST_END', userId, null);
              break;
          }
        }
      } catch (error) {
        if (error instanceof ClockError) throw new ConflictException(error.message);
        throw error;
      }
      return this.afterChange(matchId);
    });
  }

  private async startMatch(auth: AuthContext, row: LiveRow, rules: SandaRules | null, now: number, meta: RequestMeta): Promise<void> {
    const officials = row.arenaId ? await arenaOfficials(this.prisma, row.arenaId) : null;
    const blockers = await this.startBlockers(row, rules, officials);
    if (blockers.length > 0) throw new ConflictException(blockers.join(' ; '));
    const clock = startClock(initialClock(row.roundDurationSec * 1000, row.restDurationSec * 1000, now), now);
    await this.prisma.db.$transaction(async (tx) => {
      await tx.match.update({
        where: { id: row.id },
        data: { status: 'IN_PROGRESS', startedAt: new Date(now), officials: toJson(officials), clockState: toJson(clock) },
      });
      await tx.matchClockEvent.create({ data: { matchId: row.id, action: 'START', roundNumber: 1, elapsedMs: 0, userId: auth.user.id } });
      await tx.matchRound.upsert({
        where: { matchId_roundNumber: { matchId: row.id, roundNumber: 1 } },
        create: { matchId: row.id, roundNumber: 1, status: 'IN_PROGRESS', startedAt: new Date(now) },
        update: { status: 'IN_PROGRESS', startedAt: new Date(now) },
      });
      if (row.bracketId) {
        await tx.bracket.updateMany({ where: { id: row.bracketId, status: { in: ['DRAFT', 'DRAWN', 'LOCKED'] } }, data: { status: 'IN_PROGRESS' } });
      }
      await this.audit.log(
        { action: 'match.start', actorUserId: auth.user.id, entityType: 'match', entityId: row.id, competitionId: row.competitionId, after: { number: row.number, officials } },
        meta,
        tx,
      );
    });
    this.schedule(row.id, clock);
  }

  private async saveClock(
    matchId: string,
    clock: SandaClockState,
    now: number,
    action: string,
    userId: string | null,
    reason: string | null,
    options: { roundStart?: boolean; tx?: Tx } = {},
  ): Promise<void> {
    const run = async (tx: Tx) => {
      await tx.match.update({ where: { id: matchId }, data: { clockState: toJson(clock) } });
      await tx.matchClockEvent.create({
        data: { matchId, action, roundNumber: clock.round, elapsedMs: clockElapsedMs(clock, now), reason, userId },
      });
      if (options.roundStart) {
        await tx.matchRound.upsert({
          where: { matchId_roundNumber: { matchId, roundNumber: clock.round } },
          create: { matchId, roundNumber: clock.round, status: 'IN_PROGRESS', startedAt: new Date(now) },
          update: { status: 'IN_PROGRESS' },
        });
      }
    };
    if (options.tx) await run(options.tx);
    else await this.prisma.db.$transaction(run);
    this.schedule(matchId, clock);
  }

  /** Round terminé : repos puis round suivant, ou fin du combat selon le règlement. */
  private async endRound(row: LiveRow, rules: SandaRules | null, clock: SandaClockState, now: number, userId: string | null): Promise<void> {
    if (!rules) throw new ConflictException('Règles de combat introuvables pour ce combat.');
    const evaluation = this.evaluate(rules, row, clock);
    const round = evaluation.rounds.find((r) => r.round === clock.round);
    const sheet = evaluation.sheets[0];
    await this.prisma.db.$transaction(async (tx) => {
      await tx.matchRound.upsert({
        where: { matchId_roundNumber: { matchId: row.id, roundNumber: clock.round } },
        create: { matchId: row.id, roundNumber: clock.round, status: 'FINISHED', endedAt: new Date(now), elapsedMs: clock.elapsedMs },
        update: {
          status: 'FINISHED',
          endedAt: new Date(now),
          elapsedMs: clock.elapsedMs,
          winnerCorner: round?.winner ?? null,
          // Feuille unique : points du round ; juges de côté : voix obtenues.
          redScore: rules.judging.mode === 'TABLE' ? (sheet?.rounds[clock.round]?.RED ?? 0) : (round?.votes.RED ?? null),
          blueScore: rules.judging.mode === 'TABLE' ? (sheet?.rounds[clock.round]?.BLUE ?? 0) : (round?.votes.BLUE ?? null),
        },
      });
      await this.saveClock(row.id, clock, now, 'END_ROUND', userId, null, { tx });
      if (evaluation.outcome.kind === 'CONTINUE') {
        const rest = startRest(clock, now, evaluation.outcome.nextRound);
        await this.saveClock(row.id, rest, now, rest.phase === 'REST' ? 'REST_START' : 'REST_END', null, null, { tx });
      } else {
        await this.finishByEngine(tx, row.id, clock, now, evaluation.outcome);
      }
    });
  }

  private async finishByEngine(tx: Tx, matchId: string, clock: SandaClockState, now: number, outcome: SandaOutcome): Promise<void> {
    const ended = endClock(clock, now);
    const final = finalOutcome(outcome);
    await tx.match.update({
      where: { id: matchId },
      data: {
        status: 'FINISHED',
        endedAt: new Date(now),
        clockState: toJson(ended),
        resultDetails: toJson({ source: 'ENGINE', outcome: final } satisfies ResultDetails),
        ...winnerFields(final),
      },
    });
    await tx.matchClockEvent.create({
      data: { matchId, action: 'END', roundNumber: ended.round, elapsedMs: ended.elapsedMs, reason: final.kind === 'WINNER' ? final.detail.slice(0, 200) : 'Décision requise' },
    });
    this.clearTimer(matchId);
  }

  /** Échéance atteinte (fin de round ou de repos), déclenchée par le serveur lui-même. */
  private onDeadline(matchId: string): Promise<void> {
    return this.mutex.run(matchId, async () => {
      if (this.destroyed) return;
      const row = await this.prisma.db.match.findUnique({ where: { id: matchId }, include: LIVE_INCLUDE });
      if (!row || row.status !== 'IN_PROGRESS') return;
      const clock = readClock(row);
      if (!clock) return;
      const deadline = clockDeadline(clock);
      const now = Date.now();
      if (deadline === null) return;
      if (now < deadline) {
        this.schedule(matchId, clock);
        return;
      }
      if (clock.phase === 'RUNNING') {
        const rules = await matchSandaRules(this.prisma, row.ruleVersionId);
        await this.endRound(row, rules, finishRound(clock, deadline), now, null);
      } else if (clock.phase === 'REST') {
        await this.saveClock(matchId, endRest(clock, now), now, 'REST_END', null, null);
      }
      await this.afterChange(matchId);
    }).catch((error: unknown) => this.logger.error(`Échéance du combat ${matchId} : ${String(error)}`));
  }

  private schedule(matchId: string, clock: SandaClockState): void {
    this.clearTimer(matchId);
    if (this.destroyed) return;
    const deadline = clockDeadline(clock);
    if (deadline === null) return;
    const delay = Math.max(0, deadline - Date.now());
    const timer = setTimeout(() => {
      this.timers.delete(matchId);
      void this.onDeadline(matchId);
    }, delay + 5);
    timer.unref?.();
    this.timers.set(matchId, timer);
  }

  private clearTimer(matchId: string): void {
    const timer = this.timers.get(matchId);
    if (timer) clearTimeout(timer);
    this.timers.delete(matchId);
  }

  /** Au démarrage du serveur : reprise des combats en cours. */
  async recoverAll(): Promise<void> {
    const rows = await this.prisma.db.match.findMany({ where: { status: 'IN_PROGRESS' }, select: { id: true, clockState: true } });
    const now = Date.now();
    for (const row of rows) {
      const clock = readClock(row);
      if (!clock) continue;
      if (clock.phase === 'RUNNING') {
        const recovered = recoverClock(clock, now);
        await this.saveClock(row.id, recovered, now, 'RECOVERED', null, 'Redémarrage du serveur : temps à vérifier').catch((error: unknown) =>
          this.logger.error(`Reprise du combat ${row.id} : ${String(error)}`),
        );
        this.logger.warn(`Combat ${row.id} : chronomètre mis en pause après le redémarrage du serveur (temps à vérifier).`);
      } else {
        this.schedule(row.id, clock);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Événements
  // ---------------------------------------------------------------------------

  recordEvent(auth: AuthContext, competitionId: string, matchId: string, input: RecordScoreEventInput): Promise<MatchStateDto> {
    return this.mutex.run(matchId, async () => {
      const duplicate = await this.prisma.db.scoreEvent.findUnique({ where: { clientEventId: input.clientEventId }, select: { matchId: true, authorUserId: true } });
      if (duplicate) {
        // Renvoi d'un événement déjà reçu (réseau instable) : aucun doublon.
        if (duplicate.matchId === matchId && duplicate.authorUserId === auth.user.id) return this.buildState(matchId);
        throw new ConflictException('Identifiant d’événement déjà utilisé.');
      }
      const row = await this.load(competitionId, matchId);
      const rules = await matchSandaRules(this.prisma, row.ruleVersionId);
      if (!rules) throw new ConflictException('Règles de combat introuvables pour ce combat.');
      const type = rules.eventTypes.find((t) => t.code === input.type);
      if (!type) throw new BadRequestException('Type d’événement inconnu du règlement de la compétition.');
      const clock = readClock(row);
      if (row.status !== 'IN_PROGRESS' || !clock || !['RUNNING', 'PAUSED'].includes(clock.phase) || clock.completedRounds >= clock.round) {
        throw new ConflictException(
          input.roundNumber
            ? `Saisie arrivée après la fin du round ${input.roundNumber} : elle n’est pas comptée.`
            : 'Les événements se saisissent pendant un round (chronomètre en marche ou en pause).',
        );
      }
      if (input.roundNumber !== undefined && input.roundNumber !== clock.round) {
        // Saisie faite pendant un round précédent et renvoyée après une coupure :
        // elle ne doit pas être comptée dans le round en cours.
        throw new ConflictException(`Saisie arrivée après la fin du round ${input.roundNumber} : elle n’est pas comptée.`);
      }

      let judgeSeat: number | null = null;
      if (rules.judging.mode === 'JUDGES' && type.enteredBy === 'JUDGE') {
        assertCan(auth, PERMISSIONS.MATCHES_JUDGE_DECISION, { competitionId, arenaId: row.arenaId });
        const officials = parseOfficials(row.officials);
        judgeSeat = officials?.judges.find((j) => j.userId === auth.user.id)?.seat ?? null;
        if (judgeSeat === null) throw new ForbiddenException('Vous n’occupez pas de siège de juge sur ce combat.');
      } else {
        assertCan(auth, PERMISSIONS.MATCHES_EVENTS_RECORD, { competitionId, arenaId: row.arenaId });
      }

      const now = Date.now();
      await this.prisma.db.$transaction(async (tx) => {
        const created = await tx.scoreEvent.create({
          data: {
            matchId,
            roundNumber: clock.round,
            clientEventId: input.clientEventId,
            authorUserId: auth.user.id,
            deviceId: auth.session.deviceId,
            type: type.code,
            corner: input.corner,
            judgeSeat,
            value: type.points,
            clockMs: clockElapsedMs(clock, now),
            occurredAt: new Date(now),
            status: 'RECORDED',
          },
        });
        if (type.kind === 'PENALTY') {
          await tx.penalty.create({
            data: { matchId, scoreEventId: created.id, roundNumber: clock.round, corner: input.corner, type: type.code, value: type.points, issuedById: auth.user.id },
          });
        }
      });
      await this.checkImmediateEnd(matchId, now);
      return this.afterChange(matchId);
    });
  }

  reviewEvent(
    auth: AuthContext,
    competitionId: string,
    matchId: string,
    eventId: string,
    input: ReviewScoreEventInput,
    meta: RequestMeta,
  ): Promise<MatchStateDto> {
    return this.mutex.run(matchId, async () => {
      const row = await this.load(competitionId, matchId);
      const event = row.scoreEvents.find((e) => e.id === eventId);
      if (!event) throw new NotFoundException('Événement introuvable');
      if (!['IN_PROGRESS', 'FINISHED'].includes(row.status)) {
        throw new ConflictException('Résultat validé : passez par la correction du résultat.');
      }
      const ownCancel = input.status === 'CANCELLED' && event.authorUserId === auth.user.id && event.status === 'RECORDED';
      if (!ownCancel) assertCan(auth, PERMISSIONS.MATCHES_EVENTS_VALIDATE, { competitionId, arenaId: row.arenaId });
      if (input.status !== 'CANCELLED' && event.status !== 'RECORDED') throw new ConflictException('Cet événement a déjà été traité.');
      if (input.status === 'CANCELLED' && !['RECORDED', 'VALIDATED'].includes(event.status)) throw new ConflictException('Cet événement a déjà été écarté.');

      const now = Date.now();
      await this.prisma.db.$transaction(async (tx) => {
        await tx.scoreEvent.update({
          where: { id: eventId },
          data: { status: input.status, validatedById: auth.user.id, validatedAt: new Date(now), reason: input.reason ?? null },
        });
        if (input.status !== 'VALIDATED') {
          await tx.penalty.updateMany({ where: { scoreEventId: eventId, cancelledAt: null }, data: { cancelledAt: new Date(now), reason: input.reason ?? null } });
        }
        if (row.status === 'FINISHED') {
          await this.audit.log(
            {
              action: 'match.event.review',
              actorUserId: auth.user.id,
              entityType: 'match',
              entityId: matchId,
              competitionId,
              before: { eventId, status: event.status },
              after: { eventId, status: input.status, reason: input.reason ?? null },
            },
            meta,
            tx,
          );
        }
      });
      await this.checkImmediateEnd(matchId, now);
      return this.afterChange(matchId);
    });
  }

  /**
   * Après un événement ou une revue : limite atteinte (fin immédiate), fin du
   * combat pendant le repos, ou mise à jour du résultat d'un combat terminé.
   */
  private async checkImmediateEnd(matchId: string, now: number): Promise<void> {
    const row = await this.prisma.db.match.findUnique({ where: { id: matchId }, include: LIVE_INCLUDE });
    if (!row) return;
    const rules = await matchSandaRules(this.prisma, row.ruleVersionId);
    const clock = readClock(row);
    if (!rules || !clock) return;
    const evaluation = this.evaluate(rules, row, clock);

    if (row.status === 'IN_PROGRESS') {
      const inRound = clock.phase === 'RUNNING' || clock.phase === 'PAUSED';
      if ((inRound && evaluation.limit) || (clock.phase === 'REST' && evaluation.outcome.kind !== 'CONTINUE')) {
        await this.prisma.db.$transaction((tx) => this.finishByEngine(tx, matchId, clock, now, evaluation.outcome));
      }
      return;
    }
    if (row.status === 'FINISHED' && readDetails(row)?.source === 'ENGINE') {
      const final = finalOutcome(evaluation.outcome);
      await this.prisma.db.match.update({
        where: { id: matchId },
        data: { resultDetails: toJson({ source: 'ENGINE', outcome: final } satisfies ResultDetails), ...winnerFields(final) },
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Décisions et résultats
  // ---------------------------------------------------------------------------

  /** Décision qui termine le combat : victoire technique, abandon, disqualification, forfait, décision. */
  decide(auth: AuthContext, competitionId: string, matchId: string, input: MatchDecisionInput, meta: RequestMeta): Promise<MatchStateDto> {
    return this.mutex.run(matchId, async () => {
      const row = await this.load(competitionId, matchId);
      assertCan(auth, [PERMISSIONS.MATCHES_EVENTS_VALIDATE, PERMISSIONS.MATCHES_RESULT_VALIDATE], { competitionId, arenaId: row.arenaId });
      if (!['READY', 'IN_PROGRESS', 'FINISHED'].includes(row.status)) throw new ConflictException('Ce combat ne peut plus recevoir de décision.');
      if (!row.redRegistrationId || !row.blueRegistrationId) throw new ConflictException('Les deux athlètes ne sont pas encore connus.');
      const now = Date.now();
      const detail = `${WIN_METHOD_LABELS[input.method]} — ${input.reason}`;
      const outcome: SandaOutcome = { kind: 'WINNER', winner: input.winner, method: input.method, detail };
      const clock = readClock(row);
      await this.prisma.db.$transaction(async (tx) => {
        let clockState: SandaClockState | null = clock;
        if (clock && clock.phase !== 'ENDED') {
          clockState = endClock(clock, now);
          await tx.matchClockEvent.create({
            data: { matchId, action: 'END', roundNumber: clockState.round, elapsedMs: clockState.elapsedMs, reason: detail.slice(0, 200), userId: auth.user.id },
          });
        }
        await tx.match.update({
          where: { id: matchId },
          data: {
            status: 'FINISHED',
            endedAt: row.endedAt ?? new Date(now),
            clockState: clockState ? toJson(clockState) : undefined,
            winnerCorner: input.winner,
            winMethod: input.method,
            winMethodDetail: WIN_METHOD_LABELS[input.method],
            decisionReason: input.reason,
            resultDetails: toJson({ source: 'MANUAL', outcome, decidedById: auth.user.id } satisfies ResultDetails),
          },
        });
        await this.audit.log(
          { action: 'match.decision', actorUserId: auth.user.id, entityType: 'match', entityId: matchId, competitionId, after: input },
          meta,
          tx,
        );
      });
      this.clearTimer(matchId);
      return this.afterChange(matchId);
    });
  }

  /** Valide le résultat : il devient officiel et le vainqueur passe au combat suivant. */
  validateResult(auth: AuthContext, competitionId: string, matchId: string, input: ValidateMatchResultInput, meta: RequestMeta): Promise<MatchStateDto> {
    return this.mutex.run(matchId, async () => {
      assertCan(auth, PERMISSIONS.MATCHES_RESULT_VALIDATE, { competitionId });
      const row = await this.load(competitionId, matchId);
      if (row.status !== 'FINISHED') throw new ConflictException('Seul un combat terminé peut être validé.');
      const rules = await matchSandaRules(this.prisma, row.ruleVersionId);
      const pending = rules
        ? row.scoreEvents.filter((e) => e.status === 'RECORDED' && rules.eventTypes.find((t) => t.code === e.type)?.requiresValidation)
        : [];
      if (pending.length > 0) throw new ConflictException(`${pending.length} événement(s) attendent la validation de l’arbitre.`);

      const evaluation = rules ? this.evaluate(rules, row, readClock(row)) : null;
      const proposal = this.proposal(row, evaluation);
      let winner: Corner;
      let method: WinMethod;
      let detail: string;
      let reason: string | null = null;
      const overriding = input.winner && (proposal?.kind !== 'WINNER' || proposal.winner !== input.winner);
      if (overriding) {
        if (!input.reason || input.reason.trim().length < 3) throw new BadRequestException('Indiquez le motif de la décision (3 caractères au moins).');
        winner = input.winner!;
        method = 'DECISION';
        detail = WIN_METHOD_LABELS.DECISION;
        reason = input.reason.trim();
      } else if (proposal?.kind === 'WINNER') {
        winner = proposal.winner;
        method = row.winMethod ?? proposal.method;
        detail = (row.winMethodDetail ?? proposal.detail).slice(0, 200);
        reason = row.decisionReason;
      } else {
        throw new ConflictException('Décision requise : choisissez le vainqueur et indiquez le motif.');
      }

      const now = new Date();
      const touched = await this.prisma.db.$transaction(async (tx) => {
        await tx.match.update({
          where: { id: matchId },
          data: {
            status: 'VALIDATED',
            winnerCorner: winner,
            winMethod: method,
            winMethodDetail: detail,
            decisionReason: reason,
            resultValidatedById: auth.user.id,
            resultValidatedAt: now,
          },
        });
        await this.addRevision(tx, row, auth.user.id, { winnerCorner: winner, winMethod: method, detail, evaluation }, reason);
        await this.audit.log(
          { action: 'match.result.validate', actorUserId: auth.user.id, entityType: 'match', entityId: matchId, competitionId, after: { number: row.number, winner, method, detail, reason } },
          meta,
          tx,
        );
        const next = await this.advance(tx, row, winner, null);
        if (row.bracketId) await this.updateBracketCompletion(tx, row.bracketId);
        return next;
      });
      for (const id of touched) await this.afterChange(id);
      return this.afterChange(matchId);
    });
  }

  publish(auth: AuthContext, competitionId: string, matchId: string, meta: RequestMeta): Promise<MatchStateDto> {
    return this.mutex.run(matchId, async () => {
      assertCan(auth, PERMISSIONS.RESULTS_PUBLISH, { competitionId });
      const row = await this.load(competitionId, matchId);
      if (row.status !== 'VALIDATED') throw new ConflictException('Seul un résultat validé peut être publié.');
      await this.prisma.db.$transaction(async (tx) => {
        await tx.match.update({ where: { id: matchId }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
        await this.audit.log({ action: 'match.result.publish', actorUserId: auth.user.id, entityType: 'match', entityId: matchId, competitionId }, meta, tx);
      });
      return this.afterChange(matchId);
    });
  }

  /** Correction d'un résultat validé : motif obligatoire, nouvelle révision, journal d'audit. */
  correct(auth: AuthContext, competitionId: string, matchId: string, input: CorrectMatchResultInput, meta: RequestMeta): Promise<MatchStateDto> {
    return this.mutex.run(matchId, async () => {
      assertCan(auth, PERMISSIONS.MATCHES_RESULT_VALIDATE, { competitionId });
      const row = await this.load(competitionId, matchId);
      if (!RESULT_FINAL.includes(row.status)) throw new ConflictException('Seul un résultat validé se corrige ; sinon validez-le directement.');
      const detail = (input.detail?.trim() || WIN_METHOD_LABELS[input.method]).slice(0, 200);
      const touched = await this.prisma.db.$transaction(async (tx) => {
        const next = input.winner !== row.winnerCorner ? await this.advance(tx, row, input.winner, row.winnerCorner) : [];
        await tx.match.update({
          where: { id: matchId },
          data: { winnerCorner: input.winner, winMethod: input.method, winMethodDetail: detail, decisionReason: input.reason },
        });
        await this.addRevision(tx, row, auth.user.id, { winnerCorner: input.winner, winMethod: input.method, detail }, input.reason);
        await this.audit.log(
          {
            action: 'match.result.correct',
            actorUserId: auth.user.id,
            entityType: 'match',
            entityId: matchId,
            competitionId,
            before: { winner: row.winnerCorner, method: row.winMethod, detail: row.winMethodDetail },
            after: { winner: input.winner, method: input.method, detail, reason: input.reason },
          },
          meta,
          tx,
        );
        return next;
      });
      for (const id of touched) await this.afterChange(id);
      return this.afterChange(matchId);
    });
  }

  private async addRevision(
    tx: Tx,
    row: LiveRow,
    userId: string,
    data: { winnerCorner: Corner; winMethod: WinMethod; detail: string; evaluation?: SandaEvaluation | null },
    reason: string | null,
  ): Promise<void> {
    const count = await tx.resultRevision.count({ where: { entityType: 'MATCH', entityId: row.id } });
    const evaluation = data.evaluation;
    await tx.resultRevision.create({
      data: {
        entityType: 'MATCH',
        entityId: row.id,
        revision: count + 1,
        reason,
        createdById: userId,
        data: toJson({
          number: row.number,
          red: row.redRegistrationId,
          blue: row.blueRegistrationId,
          winnerCorner: data.winnerCorner,
          winMethod: data.winMethod,
          detail: data.detail,
          ...(evaluation
            ? {
                roundsWon: evaluation.roundsWon,
                rounds: evaluation.rounds,
                sheets: evaluation.sheets.map((s) => ({ seat: s.seat, total: s.total })),
                eventCounts: evaluation.eventCounts,
              }
            : {}),
        }),
      },
    });
  }

  /**
   * Place le vainqueur (et le perdant, pour la 3e place) dans les combats
   * suivants. En correction, refuse si un combat suivant a déjà commencé.
   */
  private async advance(tx: Tx, row: LiveRow, winner: Corner, previousWinner: Corner | null): Promise<string[]> {
    const winnerReg = winner === 'RED' ? row.redRegistrationId : row.blueRegistrationId;
    const loserReg = winner === 'RED' ? row.blueRegistrationId : row.redRegistrationId;
    const touched: string[] = [];
    const place = async (targetId: string | null, corner: Corner | null, registrationId: string | null) => {
      if (!targetId || !corner) return;
      const target = await tx.match.findUnique({ where: { id: targetId }, select: { id: true, number: true, status: true, startedAt: true, redRegistrationId: true, blueRegistrationId: true } });
      if (!target) return;
      if (previousWinner && (!NOT_STARTED.includes(target.status) || target.startedAt)) {
        throw new ConflictException(`Le combat ${target.number} a déjà commencé : corrigez d’abord sa situation (décision manuelle).`);
      }
      const red = corner === 'RED' ? registrationId : target.redRegistrationId;
      const blue = corner === 'BLUE' ? registrationId : target.blueRegistrationId;
      await tx.match.update({
        where: { id: targetId },
        data: {
          redRegistrationId: red,
          blueRegistrationId: blue,
          ...(NOT_STARTED.includes(target.status) ? { status: red && blue ? 'READY' : 'SCHEDULED' } : {}),
        },
      });
      touched.push(targetId);
    };
    await place(row.nextMatchId, row.nextMatchCorner, winnerReg);
    await place(row.loserNextMatchId, row.loserNextMatchCorner, loserReg);
    return touched;
  }

  private async updateBracketCompletion(tx: Tx, bracketId: string): Promise<void> {
    const remaining = await tx.match.count({ where: { bracketId, status: { notIn: ['VALIDATED', 'PUBLISHED', 'CANCELLED'] } } });
    if (remaining === 0) await tx.bracket.update({ where: { id: bracketId }, data: { status: 'COMPLETED' } });
  }

  // ---------------------------------------------------------------------------
  // Outils
  // ---------------------------------------------------------------------------

  private async load(competitionId: string, matchId: string): Promise<LiveRow> {
    const row = await this.prisma.db.match.findFirst({ where: { id: matchId, competitionId }, include: LIVE_INCLUDE });
    if (!row) throw new NotFoundException('Combat introuvable');
    if (row.competition.status === 'ARCHIVED') throw new ConflictException('Compétition archivée : elle est en lecture seule.');
    return row;
  }

  /** Diffuse le nouvel état du combat à ses spectateurs et signale le changement à l'aire. */
  private async afterChange(matchId: string): Promise<MatchStateDto> {
    const state = await this.buildState(matchId);
    this.realtime.emitToRoom(`match:${matchId}`, REALTIME_EVENTS.MATCH_STATE, state);
    if (state.match.arenaId) this.realtime.emitToRoom(`arena:${state.match.arenaId}`, REALTIME_EVENTS.ARENA_CHANGED, { arenaId: state.match.arenaId, matchId });
    this.realtime.emitToRoom(`competition:${state.match.competitionId}`, REALTIME_EVENTS.MATCHES_CHANGED, { competitionId: state.match.competitionId, matchId });
    return state;
  }
}
