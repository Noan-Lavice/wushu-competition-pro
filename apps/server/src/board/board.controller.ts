import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { PERMISSIONS } from '@wcp/shared';
import type { ArenasOverviewDto, PlanningSettingsDto, PlanScheduleResultDto } from '@wcp/types';
import {
  type ApplySchedulesInput,
  applySchedulesSchema,
  type ArenaPlannedStartInput,
  arenaPlannedStartSchema,
  type PlanningSettingsInput,
  planningSettingsSchema,
} from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import { competitionContext } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { BoardService } from './board.service.js';

const uuid = new ParseUUIDPipe();
const inCompetition = { context: competitionContext };

/** Suivi de toutes les aires d'une compétition et horaires prévus (phase 6). */
@Controller('competitions/:competitionId')
export class BoardController {
  constructor(private readonly board: BoardService) {}

  @Get('arenas-overview')
  @RequirePermissions(PERMISSIONS.ARENAS_READ, inCompetition)
  overview(@Param('competitionId', uuid) competitionId: string): Promise<ArenasOverviewDto> {
    return this.board.overview(competitionId);
  }

  @Get('planning')
  @RequirePermissions(PERMISSIONS.ARENAS_READ, inCompetition)
  planning(@Param('competitionId', uuid) competitionId: string): Promise<PlanningSettingsDto | null> {
    return this.board.planning(competitionId);
  }

  @Put('planning')
  @RequirePermissions(PERMISSIONS.ARENAS_MANAGE, inCompetition)
  setPlanning(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(planningSettingsSchema)) body: PlanningSettingsInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<PlanningSettingsDto> {
    return this.board.setPlanning(auth, competitionId, body, meta);
  }

  @Put('arenas/:arenaId/planned-start')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.ARENAS_MANAGE, inCompetition)
  setPlannedStart(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('arenaId', uuid) arenaId: string,
    @Body(new ZodValidationPipe(arenaPlannedStartSchema)) body: ArenaPlannedStartInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.board.setPlannedStart(auth, competitionId, arenaId, body, meta);
  }

  @Post('planning/apply')
  @RequirePermissions(PERMISSIONS.ARENAS_MANAGE, inCompetition)
  apply(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(applySchedulesSchema)) body: ApplySchedulesInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<PlanScheduleResultDto> {
    return this.board.applySchedules(auth, competitionId, body, meta);
  }
}
