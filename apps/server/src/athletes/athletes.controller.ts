import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { PERMISSIONS } from '@wcp/shared';
import type { AthleteDto, Paginated } from '@wcp/types';
import {
  type AthleteInput,
  athleteSchema,
  type ListAthletesQuery,
  listAthletesQuerySchema,
  type UpdateAthleteInput,
  updateAthleteSchema,
} from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AthletesService } from './athletes.service.js';

const uuid = new ParseUUIDPipe();
const anywhere = { anywhere: true } as const;

@Controller('athletes')
export class AthletesController {
  constructor(private readonly athletes: AthletesService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.ATHLETES_READ, anywhere)
  list(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(listAthletesQuerySchema)) query: ListAthletesQuery,
  ): Promise<Paginated<AthleteDto>> {
    return this.athletes.list(auth, query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.ATHLETES_READ, anywhere)
  get(@CurrentAuth() auth: AuthContext, @Param('id', uuid) id: string): Promise<AthleteDto> {
    return this.athletes.get(auth, id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.ATHLETES_MANAGE, anywhere)
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(athleteSchema)) body: AthleteInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AthleteDto> {
    return this.athletes.create(auth, body, meta);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.ATHLETES_MANAGE, anywhere)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(updateAthleteSchema)) body: UpdateAthleteInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AthleteDto> {
    return this.athletes.update(auth, id, body, meta);
  }

  /** Irréversible. Réservé aux détenteurs de la permission globale. */
  @Post(':id/anonymize')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.ATHLETES_ANONYMIZE)
  anonymize(@CurrentAuth() auth: AuthContext, @Param('id', uuid) id: string, @ReqMeta() meta: RequestMeta): Promise<AthleteDto> {
    return this.athletes.anonymize(auth, id, meta);
  }
}
