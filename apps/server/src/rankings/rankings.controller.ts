import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { PERMISSIONS } from '@wcp/shared';
import type { CategoryRankingDto, CompetitionRankingsDto } from '@wcp/types';
import { type PublishRankingInput, publishRankingSchema, type RankingsQuery, rankingsQuerySchema } from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import { competitionContext } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { RankingsService } from './rankings.service.js';

const uuid = new ParseUUIDPipe();
const inCompetition = { context: competitionContext };

/** Classements des catégories (Taolu et Sanda), publication et tableaux des médailles. */
@Controller('competitions/:competitionId')
export class RankingsController {
  constructor(private readonly rankings: RankingsService) {}

  @Get('categories/:categoryId/ranking')
  @RequirePermissions(PERMISSIONS.RESULTS_READ, inCompetition)
  category(@Param('competitionId', uuid) competitionId: string, @Param('categoryId', uuid) categoryId: string): Promise<CategoryRankingDto> {
    return this.rankings.category(competitionId, categoryId);
  }

  @Post('categories/:categoryId/ranking/publish')
  @RequirePermissions(PERMISSIONS.RESULTS_PUBLISH, inCompetition)
  publish(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('categoryId', uuid) categoryId: string,
    @Body(new ZodValidationPipe(publishRankingSchema)) body: PublishRankingInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<CategoryRankingDto> {
    return this.rankings.publish(auth, competitionId, categoryId, body, meta);
  }

  @Get('rankings')
  @RequirePermissions(PERMISSIONS.RESULTS_READ, inCompetition)
  competition(
    @Param('competitionId', uuid) competitionId: string,
    @Query(new ZodValidationPipe(rankingsQuerySchema)) query: RankingsQuery,
  ): Promise<CompetitionRankingsDto> {
    return this.rankings.competition(competitionId, query);
  }
}
