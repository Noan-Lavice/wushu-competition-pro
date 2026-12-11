import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { hasPermission, PERMISSIONS } from '@wcp/shared';
import type { ArenaDto, CompetitionDto, Paginated } from '@wcp/types';
import {
  type ArenaInput,
  arenaSchema,
  type ChangeCompetitionStatusInput,
  changeCompetitionStatusSchema,
  type CreateCompetitionInput,
  createCompetitionSchema,
  type DuplicateCompetitionInput,
  duplicateCompetitionSchema,
  type ListCompetitionsQuery,
  listCompetitionsQuerySchema,
  type UpdateArenaInput,
  updateArenaSchema,
  type UpdateCompetitionInput,
  updateCompetitionSchema,
} from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import { competitionContext } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { ArenasService } from './arenas.service.js';
import { CompetitionsService } from './competitions.service.js';

const uuid = new ParseUUIDPipe();
const inCompetition = { context: competitionContext };

@Controller('competitions')
export class CompetitionsController {
  constructor(
    private readonly competitions: CompetitionsService,
    private readonly arenas: ArenasService,
  ) {}

  /** Liste filtrée : chacun ne voit que les compétitions de ses attributions. */
  @Get()
  @RequirePermissions(PERMISSIONS.COMPETITIONS_READ, { anywhere: true })
  list(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(listCompetitionsQuerySchema)) query: ListCompetitionsQuery,
  ): Promise<Paginated<CompetitionDto>> {
    return this.competitions.list(auth, query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.COMPETITIONS_CREATE)
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createCompetitionSchema)) body: CreateCompetitionInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<CompetitionDto> {
    return this.competitions.create(auth, body, meta);
  }

  @Get(':competitionId')
  @RequirePermissions(PERMISSIONS.COMPETITIONS_READ, inCompetition)
  get(@Param('competitionId', uuid) id: string): Promise<CompetitionDto> {
    return this.competitions.get(id);
  }

  @Patch(':competitionId')
  @RequirePermissions(PERMISSIONS.COMPETITIONS_MANAGE, inCompetition)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) id: string,
    @Body(new ZodValidationPipe(updateCompetitionSchema)) body: UpdateCompetitionInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<CompetitionDto> {
    return this.competitions.update(auth, id, body, meta);
  }

  @Post(':competitionId/status')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.COMPETITIONS_MANAGE, inCompetition)
  changeStatus(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) id: string,
    @Body(new ZodValidationPipe(changeCompetitionStatusSchema)) body: ChangeCompetitionStatusInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<CompetitionDto> {
    return this.competitions.changeStatus(auth, id, body.status, meta);
  }

  /** Dupliquer crée une nouvelle compétition : il faut le droit de création global. */
  @Post(':competitionId/duplicate')
  @RequirePermissions(PERMISSIONS.COMPETITIONS_READ, inCompetition)
  duplicate(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) id: string,
    @Body(new ZodValidationPipe(duplicateCompetitionSchema)) body: DuplicateCompetitionInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<CompetitionDto> {
    if (!hasPermission(auth.grants, PERMISSIONS.COMPETITIONS_CREATE, {})) {
      throw new ForbiddenException(`Permission insuffisante (${PERMISSIONS.COMPETITIONS_CREATE})`);
    }
    return this.competitions.duplicate(auth, id, body, meta);
  }

  // -------------------------------------------------------------------------
  // Aires
  // -------------------------------------------------------------------------

  @Get(':competitionId/arenas')
  @RequirePermissions(PERMISSIONS.ARENAS_READ, inCompetition)
  listArenas(@Param('competitionId', uuid) competitionId: string): Promise<ArenaDto[]> {
    return this.arenas.list(competitionId);
  }

  @Post(':competitionId/arenas')
  @RequirePermissions(PERMISSIONS.ARENAS_MANAGE, inCompetition)
  createArena(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(arenaSchema)) body: ArenaInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<ArenaDto> {
    return this.arenas.create(auth, competitionId, body, meta);
  }

  @Patch(':competitionId/arenas/:arenaId')
  @RequirePermissions(PERMISSIONS.ARENAS_MANAGE, inCompetition)
  updateArena(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('arenaId', uuid) arenaId: string,
    @Body(new ZodValidationPipe(updateArenaSchema)) body: UpdateArenaInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<ArenaDto> {
    return this.arenas.update(auth, competitionId, arenaId, body, meta);
  }

  @Delete(':competitionId/arenas/:arenaId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.ARENAS_MANAGE, inCompetition)
  removeArena(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('arenaId', uuid) arenaId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.arenas.remove(auth, competitionId, arenaId, meta);
  }
}
