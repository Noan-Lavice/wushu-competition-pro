import { Body, ConflictException, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { PERMISSIONS } from '@wcp/shared';
import type { PerformanceStateDto, PerformanceSummaryDto, TaoluArenaCurrentDto, TaoluArenaScheduleDto, TaoluCategoryDto, TaoluCategoryOverviewDto, TaoluRulesDto } from '@wcp/types';
import {
  type HeadDeductionInput,
  headDeductionSchema,
  type PerformanceControlInput,
  performanceControlSchema,
  type RejectJudgeScoreInput,
  rejectJudgeScoreSchema,
  type ReopenPerformanceInput,
  reopenPerformanceSchema,
  type ReorderPerformancesInput,
  reorderPerformancesSchema,
  type SchedulePerformancesInput,
  schedulePerformancesSchema,
  type StartOrderInput,
  startOrderSchema,
  type SubmitJudgeScoreInput,
  submitJudgeScoreSchema,
  type ValidatePerformanceInput,
  validatePerformanceSchema,
  z,
} from '@wcp/validation';
import type { Request } from 'express';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import { competitionContext } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { PerformanceLiveService } from './performance-live.service.js';
import { competitionTaoluRules } from './taolu-common.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TaoluProgrammeService } from './taolu-programme.service.js';

const uuid = new ParseUUIDPipe();
const inCompetition = { context: competitionContext };
const inArena = {
  context: (request: Request) => ({
    ...competitionContext(request),
    arenaId: typeof request.params['arenaId'] === 'string' ? request.params['arenaId'] : null,
  }),
};

const listQuerySchema = z.object({
  arenaId: z.uuid().optional(),
  categoryId: z.uuid().optional(),
  unscheduled: z.enum(['true', 'false']).optional(),
});

/**
 * Module Taolu : ordre de passage, programme des aires, passages en direct.
 * Les routes vérifient la lecture au niveau de la compétition ; les actions
 * sur un passage vérifient en plus la permission dans le contexte de son aire.
 */
@Controller('competitions/:competitionId')
export class TaoluController {
  constructor(
    private readonly programme: TaoluProgrammeService,
    private readonly live: PerformanceLiveService,
    private readonly prisma: PrismaService,
  ) {}

  /** Règles de notation Taolu de la compétition (null si elles manquent encore). */
  @Get('taolu/rules')
  @RequirePermissions(PERMISSIONS.TAOLU_READ, inCompetition)
  async rules(@Param('competitionId', uuid) competitionId: string): Promise<TaoluRulesDto> {
    try {
      const { ruleVersionId, rules } = await competitionTaoluRules(this.prisma, competitionId);
      return { ruleVersionId, rules, problem: null };
    } catch (error) {
      if (error instanceof ConflictException) return { ruleVersionId: null, rules: null, problem: error.message };
      throw error;
    }
  }

  // --- Catégories et ordre de passage ----------------------------------------

  @Get('taolu/categories')
  @RequirePermissions(PERMISSIONS.TAOLU_READ, inCompetition)
  overview(@Param('competitionId', uuid) competitionId: string): Promise<TaoluCategoryOverviewDto[]> {
    return this.programme.overview(competitionId);
  }

  @Get('taolu/categories/:categoryId')
  @RequirePermissions(PERMISSIONS.TAOLU_READ, inCompetition)
  category(@Param('competitionId', uuid) competitionId: string, @Param('categoryId', uuid) categoryId: string): Promise<TaoluCategoryDto> {
    return this.programme.category(competitionId, categoryId);
  }

  @Post('taolu/categories/:categoryId/start-order')
  @RequirePermissions(PERMISSIONS.TAOLU_MANAGE, inCompetition)
  setStartOrder(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('categoryId', uuid) categoryId: string,
    @Body(new ZodValidationPipe(startOrderSchema)) body: StartOrderInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TaoluCategoryDto> {
    return this.programme.setStartOrder(auth, competitionId, categoryId, body, meta);
  }

  @Delete('taolu/categories/:categoryId/start-order')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.TAOLU_MANAGE, inCompetition)
  clearStartOrder(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('categoryId', uuid) categoryId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.programme.clearStartOrder(auth, competitionId, categoryId, meta);
  }

  // --- Programme des aires ---------------------------------------------------

  @Get('taolu/performances')
  @RequirePermissions(PERMISSIONS.TAOLU_READ, inCompetition)
  list(
    @Param('competitionId', uuid) competitionId: string,
    @Query(new ZodValidationPipe(listQuerySchema)) query: z.infer<typeof listQuerySchema>,
  ): Promise<PerformanceSummaryDto[]> {
    return this.programme.list(competitionId, { arenaId: query.arenaId, categoryId: query.categoryId, unscheduled: query.unscheduled === 'true' });
  }

  @Post('taolu/performances/schedule')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.TAOLU_MANAGE, inCompetition)
  schedule(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(schedulePerformancesSchema)) body: SchedulePerformancesInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.programme.schedule(auth, competitionId, body, meta);
  }

  @Get('taolu/schedule')
  @RequirePermissions(PERMISSIONS.TAOLU_READ, inCompetition)
  schedules(@Param('competitionId', uuid) competitionId: string): Promise<TaoluArenaScheduleDto[]> {
    return this.programme.schedules(competitionId);
  }

  @Put('arenas/:arenaId/taolu-schedule')
  @RequirePermissions(PERMISSIONS.TAOLU_MANAGE, inArena)
  reorder(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('arenaId', uuid) arenaId: string,
    @Body(new ZodValidationPipe(reorderPerformancesSchema)) body: ReorderPerformancesInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TaoluArenaScheduleDto> {
    return this.programme.reorder(auth, competitionId, arenaId, body, meta);
  }

  @Get('arenas/:arenaId/current-performance')
  @RequirePermissions(PERMISSIONS.TAOLU_READ, inArena)
  current(
    @Param('competitionId', uuid) competitionId: string,
    @Param('arenaId', uuid) arenaId: string,
  ): Promise<TaoluArenaCurrentDto> {
    return this.programme.current(competitionId, arenaId);
  }

  // --- Passage en direct -----------------------------------------------------

  @Get('taolu/performances/:performanceId/state')
  @RequirePermissions(PERMISSIONS.TAOLU_READ, inCompetition)
  state(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('performanceId', uuid) performanceId: string,
  ): Promise<PerformanceStateDto> {
    return this.live.state(auth, competitionId, performanceId);
  }

  @Post('taolu/performances/:performanceId/control')
  @RequirePermissions(PERMISSIONS.TAOLU_READ, inCompetition)
  control(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('performanceId', uuid) performanceId: string,
    @Body(new ZodValidationPipe(performanceControlSchema)) body: PerformanceControlInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<PerformanceStateDto> {
    return this.live.control(auth, competitionId, performanceId, body, meta);
  }

  @Post('taolu/performances/:performanceId/scores')
  @RequirePermissions(PERMISSIONS.TAOLU_READ, inCompetition)
  submitScore(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('performanceId', uuid) performanceId: string,
    @Body(new ZodValidationPipe(submitJudgeScoreSchema)) body: SubmitJudgeScoreInput,
  ): Promise<PerformanceStateDto> {
    return this.live.submitScore(auth, competitionId, performanceId, body);
  }

  @Post('taolu/performances/:performanceId/scores/:scoreId/reject')
  @RequirePermissions(PERMISSIONS.TAOLU_READ, inCompetition)
  rejectScore(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('performanceId', uuid) performanceId: string,
    @Param('scoreId', uuid) scoreId: string,
    @Body(new ZodValidationPipe(rejectJudgeScoreSchema)) body: RejectJudgeScoreInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<PerformanceStateDto> {
    return this.live.rejectScore(auth, competitionId, performanceId, scoreId, body, meta);
  }

  @Post('taolu/performances/:performanceId/deductions')
  @RequirePermissions(PERMISSIONS.TAOLU_READ, inCompetition)
  addDeduction(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('performanceId', uuid) performanceId: string,
    @Body(new ZodValidationPipe(headDeductionSchema)) body: HeadDeductionInput,
  ): Promise<PerformanceStateDto> {
    return this.live.addHeadDeduction(auth, competitionId, performanceId, body);
  }

  @Post('taolu/performances/:performanceId/deductions/:deductionId/cancel')
  @RequirePermissions(PERMISSIONS.TAOLU_READ, inCompetition)
  cancelDeduction(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('performanceId', uuid) performanceId: string,
    @Param('deductionId', uuid) deductionId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<PerformanceStateDto> {
    return this.live.cancelHeadDeduction(auth, competitionId, performanceId, deductionId, meta);
  }

  @Post('taolu/performances/:performanceId/validate')
  @RequirePermissions(PERMISSIONS.TAOLU_READ, inCompetition)
  validate(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('performanceId', uuid) performanceId: string,
    @Body(new ZodValidationPipe(validatePerformanceSchema)) body: ValidatePerformanceInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<PerformanceStateDto> {
    return this.live.validate(auth, competitionId, performanceId, body, meta);
  }

  @Post('taolu/performances/:performanceId/publish')
  @RequirePermissions(PERMISSIONS.RESULTS_PUBLISH, inCompetition)
  publish(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('performanceId', uuid) performanceId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<PerformanceStateDto> {
    return this.live.publish(auth, competitionId, performanceId, meta);
  }

  @Post('taolu/performances/:performanceId/reopen')
  @RequirePermissions(PERMISSIONS.TAOLU_READ, inCompetition)
  reopen(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('performanceId', uuid) performanceId: string,
    @Body(new ZodValidationPipe(reopenPerformanceSchema)) body: ReopenPerformanceInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<PerformanceStateDto> {
    return this.live.reopen(auth, competitionId, performanceId, body, meta);
  }
}
