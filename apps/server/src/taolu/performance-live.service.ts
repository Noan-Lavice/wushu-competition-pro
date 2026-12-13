import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@wcp/database';
import { checkTaoluEntry, computeTaoluScore, type TaoluJudgeEntry, type TaoluRules, type TaoluScoreResult } from '@wcp/rules-engine';
import { PERMISSIONS, REALTIME_EVENTS } from '@wcp/shared';
import type { HeadDeductionDto, JudgeScoreDto, PerformanceOfficialsDto, PerformanceRevisionDto, PerformanceStateDto } from '@wcp/types';
import type {
  HeadDeductionInput,
  PerformanceControlInput,
  RejectJudgeScoreInput,
  ReopenPerformanceInput,
  SubmitJudgeScoreInput,
  ValidatePerformanceInput,
} from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { decimalToString } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { assertCan, can, KeyedMutex } from '../sanda/sanda-common.js';
import {
  ACTIVE,
  competitionTaoluRules,
  missingSeats,
  NOT_STARTED,
  PERFORMANCE_INCLUDE,
  parsePerformanceOfficials,
  performanceRules,
  performanceSummary,
  RESULT_FINAL,
  taoluArenaOfficials,
  toJson,
  type Tx,
  versionTaoluRules,
} from './taolu-common.js';

const LIVE_INCLUDE = {
  ...PERFORMANCE_INCLUDE,
  competition: { select: { status: true } },
  judgeScores: {
    orderBy: [{ receivedAt: 'asc' }],
    include: {
      author: { select: { displayName: true } },
      reviewedBy: { select: { displayName: true } },
      components: { select: { code: true, value: true } },
      deductions: { select: { code: true }, orderBy: { appliedAt: 'asc' } },
    },
  },
  deductions: {
    where: { judgeScoreId: null },
    orderBy: { appliedAt: 'asc' },
    include: { appliedBy: { select: { displayName: true } }, cancelledBy: { select: { displayName: true } } },
  },
} as const satisfies Prisma.TaoluPerformanceInclude;

type LiveRow = Prisma.TaoluPerformanceGetPayload<{ include: typeof LIVE_INCLUDE }>;
type ScoreRow = LiveRow['judgeScores'][number];

/** Notes en vigueur (les autres restent dans l'historique). */
const ACTIVE_SCORE = ['SUBMITTED', 'ACCEPTED'];
/** Une fois toutes les notes arrivées, tout le monde peut les voir. */
const SCORES_VISIBLE = ['SCORED', 'VALIDATED', 'PUBLISHED'];

function scoreDto(row: ScoreRow): JudgeScoreDto {
  return {
    id: row.id,
    panelCode: row.panelGroup,
    seat: row.seatNumber ?? 0,
    authorUserId: row.authorUserId,
    authorName: row.author.displayName,
    status: row.status,
    score: decimalToString(row.score),
    components: row.components.length > 0 ? Object.fromEntries(row.components.map((c) => [c.code, decimalToString(c.value)!])) : null,
    deductions: row.deductions.length > 0 || row.components.length === 0 ? row.deductions.map((d) => d.code) : null,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    receivedAt: row.receivedAt.toISOString(),
    reviewReason: row.reviewReason,
    reviewedByName: row.reviewedBy?.displayName ?? null,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
  };
}

/** Saisie du juge telle que le moteur l'attend. */
function entryOf(row: ScoreRow, rules: TaoluRules): TaoluJudgeEntry {
  const panel = rules.panels.find((p) => p.code === row.panelGroup);
  return {
    panelCode: row.panelGroup,
    seat: row.seatNumber ?? 0,
    score: panel?.entry === 'SCORE' ? decimalToString(row.score) : null,
    components: panel?.entry === 'COMPONENTS' ? Object.fromEntries(row.components.map((c) => [c.code, decimalToString(c.value)!])) : null,
    deductions: panel?.entry === 'DEDUCTIONS' ? row.deductions.map((d) => d.code) : null,
  };
}

/**
 * Passage Taolu en direct : début et fin, notes des juges (une par siège, sans
 * doublon en cas de renvoi), déductions du juge-arbitre, calcul par le moteur,
 * validation, publication et réouverture motivée.
 *
 * Chaque changement est signalé au salon du passage sans les notes : chaque
 * appareil relit l'état, et le serveur ne renvoie à un juge que ses propres
 * notes tant que toutes ne sont pas arrivées.
 */
@Injectable()
export class PerformanceLiveService {
  private readonly mutex = new KeyedMutex();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  // ---------------------------------------------------------------------------
  // Lecture
  // ---------------------------------------------------------------------------

  async state(auth: AuthContext, competitionId: string, performanceId: string): Promise<PerformanceStateDto> {
    const row = await this.load(competitionId, performanceId, { allowArchived: true });
    const { rules } = await performanceRules(this.prisma, row);
    const snapshot = parsePerformanceOfficials(row.officials);
    const officials = snapshot ?? (row.arenaId ? await taoluArenaOfficials(this.prisma, row.arenaId) : null);
    const mine = officials?.judges.find((j) => j.userId === auth.user.id) ?? null;

    const scope = { competitionId, arenaId: row.arenaId };
    const privileged = [
      PERMISSIONS.TAOLU_SCORES_REVIEW,
      PERMISSIONS.TAOLU_SCORES_VALIDATE,
      PERMISSIONS.TAOLU_DEDUCTIONS_RECORD,
      PERMISSIONS.TAOLU_PERFORMANCE_CONTROL,
      PERMISSIONS.TAOLU_MANAGE,
    ].some((p) => can(auth, p, scope));
    const hidden = !privileged && !SCORES_VISIBLE.includes(row.status);

    const scores = row.judgeScores.filter((s) => !hidden || s.authorUserId === auth.user.id).map(scoreDto);
    const headDeductions: HeadDeductionDto[] = row.deductions.map((d) => {
      const type = rules?.headDeductionTypes.find((t) => t.code === d.code);
      return {
        id: d.id,
        code: d.code,
        label: type?.label ?? d.code,
        value: decimalToString(d.value)!,
        appliedByName: d.appliedBy?.displayName ?? null,
        appliedAt: d.appliedAt.toISOString(),
        cancelledAt: d.cancelledAt?.toISOString() ?? null,
        cancelledByName: d.cancelledBy?.displayName ?? null,
      };
    });

    const revisions = await this.prisma.db.resultRevision.findMany({
      where: { entityType: 'PERFORMANCE', entityId: row.id },
      orderBy: { revision: 'asc' },
      include: { createdBy: { select: { displayName: true } } },
    });

    return {
      performance: performanceSummary(row),
      serverTime: Date.now(),
      officials,
      rules,
      mySeat: mine ? { panelCode: mine.panelCode, seat: mine.seat } : null,
      scoresHidden: hidden,
      scores,
      headDeductions,
      result: hidden || !rules ? null : this.compute(row, rules),
      revisions: revisions.map(
        (r): PerformanceRevisionDto => ({
          revision: r.revision,
          createdAt: r.createdAt.toISOString(),
          createdByName: r.createdBy?.displayName ?? null,
          reason: r.reason,
          finalScore: ((r.data as { finalScore?: string } | null)?.finalScore as string | undefined) ?? null,
        }),
      ),
      startBlockers: NOT_STARTED.includes(row.status) ? await this.startBlockers(row, rules, officials) : [],
    };
  }

  /** Ce qui empêche de commencer ce passage (vide s'il a déjà commencé). */
  async startBlockersOf(performanceId: string): Promise<string[]> {
    const row = await this.prisma.db.taoluPerformance.findUnique({ where: { id: performanceId }, include: LIVE_INCLUDE });
    if (!row || !NOT_STARTED.includes(row.status)) return [];
    const { rules } = await performanceRules(this.prisma, row);
    const officials = parsePerformanceOfficials(row.officials) ?? (row.arenaId ? await taoluArenaOfficials(this.prisma, row.arenaId) : null);
    return this.startBlockers(row, rules, officials);
  }

  /**
   * Notes d'un passage pour un écran public, sans nom de juge. Les notes ne
   * sont jamais montrées avant que toutes soient arrivées ; ensuite, selon le
   * réglage de l'écran, dès le calcul, à la validation ou à la publication.
   */
  async publicScores(
    performanceId: string,
    options: { beforeValidation: boolean; publishedOnly: boolean },
  ): Promise<{ visible: boolean; result: TaoluScoreResult | null; finalScore: string | null; finalDecimals: number | null; validated: boolean } | null> {
    const row = await this.prisma.db.taoluPerformance.findUnique({ where: { id: performanceId }, include: LIVE_INCLUDE });
    if (!row) return null;
    const visibleStatuses = options.publishedOnly ? ['PUBLISHED'] : options.beforeValidation ? SCORES_VISIBLE : RESULT_FINAL;
    const visible = visibleStatuses.includes(row.status);
    const validated = RESULT_FINAL.includes(row.status);
    if (!visible) return { visible: false, result: null, finalScore: null, finalDecimals: null, validated };
    const { rules } = await performanceRules(this.prisma, row);
    const result = rules ? this.compute(row, rules) : null;
    // La note officielle est celle enregistrée sur le passage ; à défaut, le calcul en cours.
    return {
      visible: true,
      result,
      finalScore: decimalToString(row.finalScore) ?? result?.final ?? null,
      finalDecimals: rules?.final.rounding.decimals ?? null,
      validated,
    };
  }

  private compute(row: LiveRow, rules: TaoluRules): TaoluScoreResult {
    const entries = row.judgeScores.filter((s) => ACTIVE_SCORE.includes(s.status)).map((s) => entryOf(s, rules));
    const head = row.deductions.filter((d) => !d.cancelledAt).map((d) => d.code);
    return computeTaoluScore(rules, entries, head);
  }

  private async startBlockers(row: LiveRow, rules: TaoluRules | null, officials: PerformanceOfficialsDto | null): Promise<string[]> {
    const blockers: string[] = [];
    const competition = await this.prisma.db.competition.findUnique({ where: { id: row.competitionId }, select: { status: true } });
    if (competition?.status !== 'IN_PROGRESS') blockers.push('La compétition doit être « En cours » pour commencer un passage');
    if (!row.arenaId) blockers.push('Placez le passage sur une aire');
    if (!rules) blockers.push('Règles de notation Taolu introuvables (règlement de la compétition)');
    if (rules && officials) {
      const missing = missingSeats(rules, officials);
      if (missing.length > 0) blockers.push(`Jury incomplet : siège${missing.length > 1 ? 's' : ''} ${missing.join(', ')} sans juge`);
      if (rules.headJudge.required && !officials.headJudge) blockers.push('Aucun juge-arbitre sur l’aire');
    }
    if (row.arenaId) {
      const running = await this.prisma.db.taoluPerformance.findFirst({
        where: { arenaId: row.arenaId, status: { in: ['IN_PROGRESS', 'SCORING'] }, id: { not: row.id } },
        select: { order: true, category: { select: { code: true } } },
      });
      if (running) blockers.push(`Le passage n° ${running.order} de ${running.category.code} est en cours sur cette aire`);
    }
    return blockers;
  }

  // ---------------------------------------------------------------------------
  // Conduite du passage
  // ---------------------------------------------------------------------------

  control(auth: AuthContext, competitionId: string, performanceId: string, input: PerformanceControlInput, meta: RequestMeta): Promise<PerformanceStateDto> {
    return this.mutex.run(performanceId, async () => {
      const row = await this.load(competitionId, performanceId);
      assertCan(auth, PERMISSIONS.TAOLU_PERFORMANCE_CONTROL, { competitionId, arenaId: row.arenaId });
      const now = new Date();
      const audit = (action: string, after: Record<string, unknown>, tx?: Tx) =>
        this.audit.log({ action, actorUserId: auth.user.id, entityType: 'performance', entityId: row.id, competitionId, before: { status: row.status }, after }, meta, tx);

      switch (input.action) {
        case 'CALL': {
          if (row.status !== 'SCHEDULED') throw new ConflictException('Seul un passage au programme peut être appelé.');
          if (!row.arenaId) throw new ConflictException('Placez le passage sur une aire avant d’appeler l’athlète.');
          await this.prisma.db.taoluPerformance.update({ where: { id: row.id }, data: { status: 'CALLED' } });
          break;
        }
        case 'START': {
          if (!NOT_STARTED.includes(row.status)) throw new ConflictException('Ce passage a déjà commencé.');
          const current = await competitionTaoluRules(this.prisma, competitionId);
          const officials = row.arenaId ? await taoluArenaOfficials(this.prisma, row.arenaId) : null;
          const blockers = await this.startBlockers(row, current.rules, officials);
          if (blockers.length > 0) throw new ConflictException(blockers.join(' ; '));
          await this.prisma.db.$transaction(async (tx) => {
            await tx.taoluPerformance.update({
              where: { id: row.id },
              data: { status: 'IN_PROGRESS', startedAt: now, ruleVersionId: current.ruleVersionId, officials: toJson(officials), statusReason: null },
            });
            await audit('taolu.performance.start', { ruleVersionId: current.ruleVersionId }, tx);
          });
          break;
        }
        case 'FINISH': {
          if (row.status !== 'IN_PROGRESS') throw new ConflictException('Le passage n’est pas en cours.');
          await this.prisma.db.taoluPerformance.update({ where: { id: row.id }, data: { status: 'SCORING', finishedAt: now } });
          await this.recompute(row.id);
          break;
        }
        case 'CANCEL_START': {
          if (row.status !== 'IN_PROGRESS') throw new ConflictException('Seul un passage en cours peut être annulé.');
          if (row.judgeScores.length > 0 || row.deductions.length > 0) {
            throw new ConflictException('Des notes ou des déductions ont déjà été saisies : le passage ne peut plus être annulé.');
          }
          await this.prisma.db.$transaction(async (tx) => {
            await tx.taoluPerformance.update({
              where: { id: row.id },
              data: { status: 'SCHEDULED', startedAt: null, officials: Prisma.DbNull, ruleVersionId: null, statusReason: input.reason },
            });
            await audit('taolu.performance.cancel_start', { reason: input.reason }, tx);
          });
          break;
        }
        case 'ABSENT': {
          if (!NOT_STARTED.includes(row.status)) throw new ConflictException('Seul un passage pas encore commencé peut être déclaré non partant.');
          await this.prisma.db.$transaction(async (tx) => {
            await tx.taoluPerformance.update({ where: { id: row.id }, data: { status: 'DID_NOT_START', statusReason: input.reason } });
            await audit('taolu.performance.absent', { reason: input.reason }, tx);
          });
          break;
        }
        case 'RESTORE': {
          if (row.status !== 'DID_NOT_START') throw new ConflictException('Ce passage n’est pas déclaré non partant.');
          await this.prisma.db.$transaction(async (tx) => {
            await tx.taoluPerformance.update({ where: { id: row.id }, data: { status: 'SCHEDULED', statusReason: input.reason } });
            await audit('taolu.performance.restore', { reason: input.reason }, tx);
          });
          break;
        }
      }
      return this.afterChange(auth, competitionId, row.id);
    });
  }

  // ---------------------------------------------------------------------------
  // Notes des juges
  // ---------------------------------------------------------------------------

  submitScore(auth: AuthContext, competitionId: string, performanceId: string, input: SubmitJudgeScoreInput): Promise<PerformanceStateDto> {
    return this.mutex.run(performanceId, async () => {
      const duplicate = await this.prisma.db.judgeScore.findUnique({ where: { clientEventId: input.clientEventId }, select: { performanceId: true, authorUserId: true } });
      if (duplicate) {
        if (duplicate.performanceId !== performanceId || duplicate.authorUserId !== auth.user.id) {
          throw new ConflictException('Identifiant de saisie déjà utilisé pour une autre note.');
        }
        // Renvoi d'une note déjà reçue (réseau coupé avant la réponse) : rien à refaire.
        return this.state(auth, competitionId, performanceId);
      }

      const row = await this.load(competitionId, performanceId);
      assertCan(auth, PERMISSIONS.TAOLU_SCORES_SUBMIT, { competitionId, arenaId: row.arenaId });
      const officials = parsePerformanceOfficials(row.officials);
      const seat = officials?.judges.find((j) => j.userId === auth.user.id);
      if (!seat) throw new ForbiddenException('Vous n’êtes pas juge de ce passage.');
      if (!ACTIVE.includes(row.status)) {
        throw new ConflictException(
          row.status === 'SCORED'
            ? 'Toutes les notes sont arrivées : pour modifier la vôtre, le juge-arbitre doit vous la renvoyer.'
            : 'Ce passage ne reçoit pas de note actuellement.',
        );
      }
      const rules = await versionTaoluRules(this.prisma, row.ruleVersionId);
      const panel = rules?.panels.find((p) => p.code === seat.panelCode);
      if (!rules || !panel) throw new ConflictException('Votre groupe de juges n’existe pas dans le règlement du passage.');
      const check = checkTaoluEntry(panel, { score: input.score ?? null, components: input.components ?? null, deductions: input.deductions ?? null });
      if (!check.ok) throw new BadRequestException(check.error);

      const previous = row.judgeScores.find((s) => s.panelGroup === seat.panelCode && s.seatNumber === seat.seat && ACTIVE_SCORE.includes(s.status));
      const now = new Date();
      await this.prisma.db.$transaction(async (tx) => {
        if (previous) await tx.judgeScore.update({ where: { id: previous.id }, data: { status: 'SUPERSEDED' } });
        const created = await tx.judgeScore.create({
          data: {
            performanceId: row.id,
            authorUserId: auth.user.id,
            panelGroup: seat.panelCode,
            seatNumber: seat.seat,
            score: check.judgeScore,
            status: 'SUBMITTED',
            clientEventId: input.clientEventId,
            deviceId: auth.session.deviceId,
            submittedAt: now,
            supersedesId: previous?.id ?? null,
          },
        });
        if (panel.entry === 'COMPONENTS') {
          await tx.scoreComponent.createMany({
            data: panel.components.map((c) => ({ judgeScoreId: created.id, code: c.code, value: input.components![c.code]!.replace(',', '.') })),
          });
        }
        if (panel.entry === 'DEDUCTIONS' && (input.deductions?.length ?? 0) > 0) {
          const values = new Map(panel.deductionTypes.map((t) => [t.code, t.value]));
          await tx.deduction.createMany({
            data: input.deductions!.map((code, index) => ({
              performanceId: row.id,
              judgeScoreId: created.id,
              code,
              value: values.get(code)!,
              appliedById: auth.user.id,
              appliedAt: new Date(now.getTime() + index),
            })),
          });
        }
      });
      await this.recompute(row.id);
      return this.afterChange(auth, competitionId, row.id);
    });
  }

  /** Le juge-arbitre refuse la note d'un juge : le juge doit en saisir une nouvelle. */
  rejectScore(auth: AuthContext, competitionId: string, performanceId: string, scoreId: string, input: RejectJudgeScoreInput, meta: RequestMeta): Promise<PerformanceStateDto> {
    return this.mutex.run(performanceId, async () => {
      const row = await this.load(competitionId, performanceId);
      assertCan(auth, PERMISSIONS.TAOLU_SCORES_REVIEW, { competitionId, arenaId: row.arenaId });
      if (!['IN_PROGRESS', 'SCORING', 'SCORED'].includes(row.status)) {
        throw new ConflictException('La note est validée : rouvrez d’abord le passage (direction de compétition).');
      }
      const score = row.judgeScores.find((s) => s.id === scoreId);
      if (!score) throw new NotFoundException('Note introuvable');
      if (!ACTIVE_SCORE.includes(score.status)) throw new ConflictException('Cette note a déjà été remplacée ou refusée.');
      await this.prisma.db.$transaction(async (tx) => {
        await tx.judgeScore.update({
          where: { id: score.id },
          data: { status: 'REJECTED', reviewReason: input.reason, reviewedById: auth.user.id, reviewedAt: new Date() },
        });
        await this.audit.log(
          {
            action: 'taolu.score.reject',
            actorUserId: auth.user.id,
            entityType: 'performance',
            entityId: row.id,
            competitionId,
            before: { panel: score.panelGroup, seat: score.seatNumber, score: decimalToString(score.score) },
            after: { reason: input.reason },
          },
          meta,
          tx,
        );
      });
      await this.recompute(row.id);
      return this.afterChange(auth, competitionId, row.id);
    });
  }

  // ---------------------------------------------------------------------------
  // Déductions du juge-arbitre
  // ---------------------------------------------------------------------------

  addHeadDeduction(auth: AuthContext, competitionId: string, performanceId: string, input: HeadDeductionInput): Promise<PerformanceStateDto> {
    return this.mutex.run(performanceId, async () => {
      const duplicate = await this.prisma.db.deduction.findUnique({ where: { clientEventId: input.clientEventId }, select: { performanceId: true } });
      if (duplicate) {
        if (duplicate.performanceId !== performanceId) throw new ConflictException('Identifiant de saisie déjà utilisé.');
        return this.state(auth, competitionId, performanceId);
      }
      const row = await this.load(competitionId, performanceId);
      assertCan(auth, PERMISSIONS.TAOLU_DEDUCTIONS_RECORD, { competitionId, arenaId: row.arenaId });
      if (!['IN_PROGRESS', 'SCORING', 'SCORED'].includes(row.status)) {
        throw new ConflictException(RESULT_FINAL.includes(row.status) ? 'La note est validée : rouvrez d’abord le passage.' : 'Le passage n’a pas commencé.');
      }
      const rules = await versionTaoluRules(this.prisma, row.ruleVersionId);
      const type = rules?.headDeductionTypes.find((t) => t.code === input.code);
      if (!type) throw new BadRequestException(`Déduction inconnue du règlement : ${input.code}`);
      await this.prisma.db.deduction.create({
        data: { performanceId: row.id, code: type.code, value: type.value, appliedById: auth.user.id, clientEventId: input.clientEventId },
      });
      await this.recompute(row.id);
      return this.afterChange(auth, competitionId, row.id);
    });
  }

  cancelHeadDeduction(auth: AuthContext, competitionId: string, performanceId: string, deductionId: string, meta: RequestMeta): Promise<PerformanceStateDto> {
    return this.mutex.run(performanceId, async () => {
      const row = await this.load(competitionId, performanceId);
      assertCan(auth, PERMISSIONS.TAOLU_DEDUCTIONS_RECORD, { competitionId, arenaId: row.arenaId });
      if (!['IN_PROGRESS', 'SCORING', 'SCORED'].includes(row.status)) throw new ConflictException('La note est validée : rouvrez d’abord le passage.');
      const deduction = row.deductions.find((d) => d.id === deductionId);
      if (!deduction) throw new NotFoundException('Déduction introuvable');
      if (deduction.cancelledAt) throw new ConflictException('Cette déduction est déjà annulée.');
      await this.prisma.db.$transaction(async (tx) => {
        await tx.deduction.update({ where: { id: deduction.id }, data: { cancelledAt: new Date(), cancelledById: auth.user.id } });
        await this.audit.log(
          { action: 'taolu.deduction.cancel', actorUserId: auth.user.id, entityType: 'performance', entityId: row.id, competitionId, before: { code: deduction.code } },
          meta,
          tx,
        );
      });
      await this.recompute(row.id);
      return this.afterChange(auth, competitionId, row.id);
    });
  }

  // ---------------------------------------------------------------------------
  // Validation, publication, réouverture
  // ---------------------------------------------------------------------------

  validate(auth: AuthContext, competitionId: string, performanceId: string, input: ValidatePerformanceInput, meta: RequestMeta): Promise<PerformanceStateDto> {
    return this.mutex.run(performanceId, async () => {
      const row = await this.load(competitionId, performanceId);
      assertCan(auth, PERMISSIONS.TAOLU_SCORES_VALIDATE, { competitionId, arenaId: row.arenaId });
      if (row.status !== 'SCORED') throw new ConflictException('La note ne peut être validée qu’une fois toutes les notes arrivées et le passage terminé.');
      const rules = await versionTaoluRules(this.prisma, row.ruleVersionId);
      if (!rules) throw new ConflictException('Règles du passage introuvables.');
      const result = this.compute(row, rules);
      if (!result.complete || result.final === null) throw new ConflictException('Des notes manquent ou sont invalides.');
      const now = new Date();
      await this.prisma.db.$transaction(async (tx) => {
        const active = row.judgeScores.filter((s) => s.status === 'SUBMITTED').map((s) => s.id);
        if (active.length > 0) await tx.judgeScore.updateMany({ where: { id: { in: active } }, data: { status: 'ACCEPTED' } });
        await tx.taoluPerformance.update({
          where: { id: row.id },
          data: {
            status: 'VALIDATED',
            finalScore: result.final,
            computationDetails: toJson(result),
            computedAt: now,
            validatedAt: now,
            validatedById: auth.user.id,
            statusReason: null,
          },
        });
        const count = await tx.resultRevision.count({ where: { entityType: 'PERFORMANCE', entityId: row.id } });
        await tx.resultRevision.create({
          data: {
            entityType: 'PERFORMANCE',
            entityId: row.id,
            revision: count + 1,
            reason: input.reason ?? row.statusReason ?? null,
            createdById: auth.user.id,
            data: toJson({
              registrationId: row.registrationId,
              ruleVersionId: row.ruleVersionId,
              finalScore: result.final,
              panels: result.panels.map((p) => ({ code: p.code, score: p.score, judges: p.judges })),
              headDeductions: result.headDeductions,
              scores: row.judgeScores.filter((s) => ACTIVE_SCORE.includes(s.status)).map((s) => ({ id: s.id, panel: s.panelGroup, seat: s.seatNumber })),
            }),
          },
        });
        await this.audit.log(
          {
            action: count === 0 ? 'taolu.performance.validate' : 'taolu.performance.revalidate',
            actorUserId: auth.user.id,
            entityType: 'performance',
            entityId: row.id,
            competitionId,
            after: { finalScore: result.final, revision: count + 1, reason: input.reason ?? row.statusReason ?? null },
          },
          meta,
          tx,
        );
      });
      return this.afterChange(auth, competitionId, row.id);
    });
  }

  publish(auth: AuthContext, competitionId: string, performanceId: string, meta: RequestMeta): Promise<PerformanceStateDto> {
    return this.mutex.run(performanceId, async () => {
      const row = await this.load(competitionId, performanceId);
      if (row.status !== 'VALIDATED') throw new ConflictException('Seule une note validée peut être publiée.');
      await this.prisma.db.$transaction(async (tx) => {
        await tx.taoluPerformance.update({ where: { id: row.id }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
        await this.audit.log(
          { action: 'taolu.performance.publish', actorUserId: auth.user.id, entityType: 'performance', entityId: row.id, competitionId, after: { finalScore: decimalToString(row.finalScore) } },
          meta,
          tx,
        );
      });
      return this.afterChange(auth, competitionId, row.id);
    });
  }

  /** Rouvre une note validée (ou publiée) pour correction ; la nouvelle validation crée une révision. */
  reopen(auth: AuthContext, competitionId: string, performanceId: string, input: ReopenPerformanceInput, meta: RequestMeta): Promise<PerformanceStateDto> {
    return this.mutex.run(performanceId, async () => {
      const row = await this.load(competitionId, performanceId);
      assertCan(auth, PERMISSIONS.TAOLU_SCORES_VALIDATE, { competitionId, arenaId: row.arenaId });
      if (!RESULT_FINAL.includes(row.status)) throw new ConflictException('Seule une note validée ou publiée peut être rouverte.');
      await this.prisma.db.$transaction(async (tx) => {
        await tx.taoluPerformance.update({
          where: { id: row.id },
          data: { status: 'SCORED', validatedAt: null, validatedById: null, publishedAt: null, statusReason: input.reason },
        });
        await this.audit.log(
          {
            action: 'taolu.performance.reopen',
            actorUserId: auth.user.id,
            entityType: 'performance',
            entityId: row.id,
            competitionId,
            before: { status: row.status, finalScore: decimalToString(row.finalScore) },
            after: { reason: input.reason },
          },
          meta,
          tx,
        );
      });
      return this.afterChange(auth, competitionId, row.id);
    });
  }

  // ---------------------------------------------------------------------------
  // Outils
  // ---------------------------------------------------------------------------

  /**
   * Recalcule la note avec les notes en vigueur. Toutes les notes arrivées et
   * passage terminé : « noté » ; une note manquante (refus) : retour en notation.
   */
  private async recompute(performanceId: string): Promise<void> {
    const row = await this.prisma.db.taoluPerformance.findUniqueOrThrow({ where: { id: performanceId }, include: LIVE_INCLUDE });
    const rules = await versionTaoluRules(this.prisma, row.ruleVersionId);
    if (!rules) return;
    const result = this.compute(row, rules);
    let status = row.status;
    if (row.status === 'SCORING' && result.complete) status = 'SCORED';
    if (row.status === 'SCORED' && !result.complete) status = 'SCORING';
    await this.prisma.db.taoluPerformance.update({
      where: { id: row.id },
      data: { status, finalScore: result.final, computationDetails: toJson(result), computedAt: new Date() },
    });
  }

  private async load(competitionId: string, performanceId: string, options: { allowArchived?: boolean } = {}): Promise<LiveRow> {
    const row = await this.prisma.db.taoluPerformance.findFirst({ where: { id: performanceId, competitionId }, include: LIVE_INCLUDE });
    if (!row) throw new NotFoundException('Passage introuvable');
    if (!options.allowArchived && row.competition.status === 'ARCHIVED') throw new ConflictException('Compétition archivée : elle est en lecture seule.');
    return row;
  }

  /** Signale le changement (sans les notes) au passage, à son aire et à la compétition, puis renvoie l'état. */
  private async afterChange(auth: AuthContext, competitionId: string, performanceId: string): Promise<PerformanceStateDto> {
    const state = await this.state(auth, competitionId, performanceId);
    const payload = { performanceId, status: state.performance.status };
    this.realtime.emitToRoom(`performance:${performanceId}`, REALTIME_EVENTS.PERFORMANCE_CHANGED, payload);
    if (state.performance.arenaId) {
      this.realtime.emitToRoom(`arena:${state.performance.arenaId}`, REALTIME_EVENTS.ARENA_CHANGED, { arenaId: state.performance.arenaId, performanceId });
    }
    this.realtime.emitToRoom(`competition:${competitionId}`, REALTIME_EVENTS.PERFORMANCES_CHANGED, { competitionId, performanceId });
    return state;
  }
}
