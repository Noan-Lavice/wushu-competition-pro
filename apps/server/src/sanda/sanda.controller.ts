import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { PERMISSIONS } from '@wcp/shared';
import type { ArenaOfficialDto, ArenaScheduleDto, BracketDto, MatchStateDto, MatchSummaryDto, MyArenaDto, SandaCategoryOverviewDto } from '@wcp/types';
import {
  type ArenaOfficialInput,
  arenaOfficialSchema,
  type ClockActionInput,
  clockActionSchema,
  type CorrectMatchResultInput,
  correctMatchResultSchema,
  type GenerateBracketInput,
  generateBracketSchema,
  type ListMatchesQuery,
  listMatchesQuerySchema,
  type MatchDecisionInput,
  matchDecisionSchema,
  type RecordScoreEventInput,
  recordScoreEventSchema,
  type ReorderArenaInput,
  reorderArenaSchema,
  type ReviewScoreEventInput,
  reviewScoreEventSchema,
  type ScheduleMatchesInput,
  scheduleMatchesSchema,
  type SwapBracketEntriesInput,
  swapBracketEntriesSchema,
  type ValidateMatchResultInput,
  validateMatchResultSchema,
} from '@wcp/validation';
import type { Request } from 'express';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import { competitionContext } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { BracketsService } from './brackets.service.js';
import { MatchLiveService } from './match-live.service.js';
import { MatchesService } from './matches.service.js';
import { OfficialsService } from './officials.service.js';

const uuid = new ParseUUIDPipe();
const inCompetition = { context: competitionContext };
const inArena = {
  context: (request: Request) => ({
    ...competitionContext(request),
    arenaId: typeof request.params['arenaId'] === 'string' ? request.params['arenaId'] : null,
  }),
};

/**
 * Module Sanda : tableaux, programme des aires, jury, combats en direct.
 * Les routes vérifient la lecture au niveau de la compétition ; les actions
 * sur un combat vérifient en plus la permission dans le contexte de son aire.
 */
@Controller('competitions/:competitionId')
export class SandaController {
  constructor(
    private readonly brackets: BracketsService,
    private readonly matches: MatchesService,
    private readonly officials: OfficialsService,
    private readonly live: MatchLiveService,
  ) {}

  // --- Tableaux -------------------------------------------------------------

  @Get('sanda/categories')
  @RequirePermissions(PERMISSIONS.BRACKETS_READ, inCompetition)
  overview(@Param('competitionId', uuid) competitionId: string): Promise<SandaCategoryOverviewDto[]> {
    return this.brackets.overview(competitionId);
  }

  @Post('brackets')
  @RequirePermissions(PERMISSIONS.BRACKETS_DRAW, inCompetition)
  generate(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(generateBracketSchema)) body: GenerateBracketInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<BracketDto> {
    return this.brackets.generate(auth, competitionId, body, meta);
  }

  @Get('brackets/:bracketId')
  @RequirePermissions(PERMISSIONS.BRACKETS_READ, inCompetition)
  bracket(@Param('competitionId', uuid) competitionId: string, @Param('bracketId', uuid) bracketId: string): Promise<BracketDto> {
    return this.brackets.get(competitionId, bracketId);
  }

  @Post('brackets/:bracketId/swap')
  @RequirePermissions(PERMISSIONS.BRACKETS_MANAGE, inCompetition)
  swap(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('bracketId', uuid) bracketId: string,
    @Body(new ZodValidationPipe(swapBracketEntriesSchema)) body: SwapBracketEntriesInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<BracketDto> {
    return this.brackets.swap(auth, competitionId, bracketId, body, meta);
  }

  @Delete('brackets/:bracketId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.BRACKETS_MANAGE, inCompetition)
  removeBracket(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('bracketId', uuid) bracketId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.brackets.remove(auth, competitionId, bracketId, meta);
  }

  // --- Programme des aires --------------------------------------------------

  @Get('matches')
  @RequirePermissions(PERMISSIONS.MATCHES_READ, inCompetition)
  list(
    @Param('competitionId', uuid) competitionId: string,
    @Query(new ZodValidationPipe(listMatchesQuerySchema)) query: ListMatchesQuery,
  ): Promise<MatchSummaryDto[]> {
    return this.matches.list(competitionId, query);
  }

  @Post('matches/schedule')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.MATCHES_MANAGE, inCompetition)
  schedule(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(scheduleMatchesSchema)) body: ScheduleMatchesInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.matches.schedule(auth, competitionId, body, meta);
  }

  @Get('schedule')
  @RequirePermissions(PERMISSIONS.MATCHES_READ, inCompetition)
  schedules(@Param('competitionId', uuid) competitionId: string): Promise<ArenaScheduleDto[]> {
    return this.matches.schedules(competitionId);
  }

  @Put('arenas/:arenaId/schedule')
  @RequirePermissions(PERMISSIONS.MATCHES_MANAGE, inArena)
  reorder(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('arenaId', uuid) arenaId: string,
    @Body(new ZodValidationPipe(reorderArenaSchema)) body: ReorderArenaInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<ArenaScheduleDto> {
    return this.matches.reorder(auth, competitionId, arenaId, body, meta);
  }

  @Get('arenas/:arenaId/current-match')
  @RequirePermissions(PERMISSIONS.MATCHES_READ, inArena)
  async current(@Param('competitionId', uuid) competitionId: string, @Param('arenaId', uuid) arenaId: string): Promise<{ matchId: string | null }> {
    return { matchId: await this.matches.currentMatchId(competitionId, arenaId) };
  }

  // --- Jury des aires -------------------------------------------------------

  @Get('arenas/:arenaId/officials')
  @RequirePermissions(PERMISSIONS.ARENAS_READ, inArena)
  officialsList(@Param('competitionId', uuid) competitionId: string, @Param('arenaId', uuid) arenaId: string): Promise<ArenaOfficialDto[]> {
    return this.officials.list(competitionId, arenaId);
  }

  @Post('arenas/:arenaId/officials')
  @RequirePermissions(PERMISSIONS.ARENAS_MANAGE, inArena)
  addOfficial(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('arenaId', uuid) arenaId: string,
    @Body(new ZodValidationPipe(arenaOfficialSchema)) body: ArenaOfficialInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<ArenaOfficialDto[]> {
    return this.officials.add(auth, competitionId, arenaId, body, meta);
  }

  @Delete('arenas/:arenaId/officials/:assignmentId')
  @RequirePermissions(PERMISSIONS.ARENAS_MANAGE, inArena)
  removeOfficial(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('arenaId', uuid) arenaId: string,
    @Param('assignmentId', uuid) assignmentId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<ArenaOfficialDto[]> {
    return this.officials.remove(auth, competitionId, arenaId, assignmentId, meta);
  }

  // --- Combat en direct -----------------------------------------------------

  @Get('matches/:matchId/state')
  @RequirePermissions(PERMISSIONS.MATCHES_READ, inCompetition)
  state(@Param('competitionId', uuid) competitionId: string, @Param('matchId', uuid) matchId: string): Promise<MatchStateDto> {
    return this.live.state(competitionId, matchId);
  }

  @Post('matches/:matchId/clock')
  @RequirePermissions(PERMISSIONS.MATCHES_READ, inCompetition)
  clock(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('matchId', uuid) matchId: string,
    @Body(new ZodValidationPipe(clockActionSchema)) body: ClockActionInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MatchStateDto> {
    return this.live.clock(auth, competitionId, matchId, body, meta);
  }

  @Post('matches/:matchId/events')
  @RequirePermissions(PERMISSIONS.MATCHES_READ, inCompetition)
  record(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('matchId', uuid) matchId: string,
    @Body(new ZodValidationPipe(recordScoreEventSchema)) body: RecordScoreEventInput,
  ): Promise<MatchStateDto> {
    return this.live.recordEvent(auth, competitionId, matchId, body);
  }

  @Post('matches/:matchId/events/:eventId/review')
  @RequirePermissions(PERMISSIONS.MATCHES_READ, inCompetition)
  review(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('matchId', uuid) matchId: string,
    @Param('eventId', uuid) eventId: string,
    @Body(new ZodValidationPipe(reviewScoreEventSchema)) body: ReviewScoreEventInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MatchStateDto> {
    return this.live.reviewEvent(auth, competitionId, matchId, eventId, body, meta);
  }

  @Post('matches/:matchId/decision')
  @RequirePermissions(PERMISSIONS.MATCHES_READ, inCompetition)
  decide(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('matchId', uuid) matchId: string,
    @Body(new ZodValidationPipe(matchDecisionSchema)) body: MatchDecisionInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MatchStateDto> {
    return this.live.decide(auth, competitionId, matchId, body, meta);
  }

  @Post('matches/:matchId/validate')
  @RequirePermissions(PERMISSIONS.MATCHES_RESULT_VALIDATE, inCompetition)
  validate(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('matchId', uuid) matchId: string,
    @Body(new ZodValidationPipe(validateMatchResultSchema)) body: ValidateMatchResultInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MatchStateDto> {
    return this.live.validateResult(auth, competitionId, matchId, body, meta);
  }

  @Post('matches/:matchId/publish')
  @RequirePermissions(PERMISSIONS.RESULTS_PUBLISH, inCompetition)
  publish(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('matchId', uuid) matchId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MatchStateDto> {
    return this.live.publish(auth, competitionId, matchId, meta);
  }

  @Post('matches/:matchId/correct')
  @RequirePermissions(PERMISSIONS.MATCHES_RESULT_VALIDATE, inCompetition)
  correct(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('matchId', uuid) matchId: string,
    @Body(new ZodValidationPipe(correctMatchResultSchema)) body: CorrectMatchResultInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MatchStateDto> {
    return this.live.correct(auth, competitionId, matchId, body, meta);
  }
}

/** Écran d'arbitrage : aires où l'utilisateur connecté est officiel. */
@Controller('sanda')
export class MyArenasController {
  constructor(private readonly matches: MatchesService) {}

  @Get('my-arenas')
  myArenas(@CurrentAuth() auth: AuthContext): Promise<MyArenaDto[]> {
    return this.matches.myArenas(auth);
  }
}
