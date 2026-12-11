import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { PERMISSIONS } from '@wcp/shared';
import type { ImportReportDto, Paginated, RegistrationDto, WeighInDto } from '@wcp/types';
import {
  type CreateRegistrationInput,
  createRegistrationSchema,
  type ImportRegistrationsInput,
  importRegistrationsSchema,
  type ListRegistrationsQuery,
  listRegistrationsQuerySchema,
  type ListWeighInsQuery,
  listWeighInsQuerySchema,
  type RecordWeighInInput,
  recordWeighInSchema,
  type RegistrationDecisionInput,
  registrationDecisionSchema,
  type UpdateRegistrationInput,
  updateRegistrationSchema,
} from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import { competitionContext } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { ImportService } from './import.service.js';
import { RegistrationsService } from './registrations.service.js';
import { WeighInsService } from './weigh-ins.service.js';

const uuid = new ParseUUIDPipe();
const inCompetition = { context: competitionContext };
const decision = new ZodValidationPipe(registrationDecisionSchema);

@Controller('competitions/:competitionId')
export class RegistrationsController {
  constructor(
    private readonly registrations: RegistrationsService,
    private readonly weighIns: WeighInsService,
    private readonly imports: ImportService,
  ) {}

  @Get('registrations')
  @RequirePermissions(PERMISSIONS.REGISTRATIONS_READ, inCompetition)
  list(
    @Param('competitionId', uuid) competitionId: string,
    @Query(new ZodValidationPipe(listRegistrationsQuerySchema)) query: ListRegistrationsQuery,
  ): Promise<Paginated<RegistrationDto>> {
    return this.registrations.list(competitionId, query);
  }

  @Get('registrations/:id')
  @RequirePermissions(PERMISSIONS.REGISTRATIONS_READ, inCompetition)
  get(@Param('competitionId', uuid) competitionId: string, @Param('id', uuid) id: string): Promise<RegistrationDto> {
    return this.registrations.get(competitionId, id);
  }

  @Post('registrations')
  @RequirePermissions(PERMISSIONS.REGISTRATIONS_MANAGE, inCompetition)
  create(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(createRegistrationSchema)) body: CreateRegistrationInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RegistrationDto> {
    return this.registrations.create(auth, competitionId, body, meta);
  }

  @Patch('registrations/:id')
  @RequirePermissions(PERMISSIONS.REGISTRATIONS_MANAGE, inCompetition)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(updateRegistrationSchema)) body: UpdateRegistrationInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RegistrationDto> {
    return this.registrations.update(auth, competitionId, id, body, meta);
  }

  @Post('registrations/:id/validate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.REGISTRATIONS_VALIDATE, inCompetition)
  validate(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RegistrationDto> {
    return this.registrations.changeStatus(auth, competitionId, id, 'VALIDATED', undefined, meta);
  }

  @Post('registrations/:id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.REGISTRATIONS_VALIDATE, inCompetition)
  reject(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('id', uuid) id: string,
    @Body(decision) body: RegistrationDecisionInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RegistrationDto> {
    return this.registrations.changeStatus(auth, competitionId, id, 'REJECTED', body.reason, meta);
  }

  @Post('registrations/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.REGISTRATIONS_MANAGE, inCompetition)
  cancel(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('id', uuid) id: string,
    @Body(decision) body: RegistrationDecisionInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RegistrationDto> {
    return this.registrations.changeStatus(auth, competitionId, id, 'CANCELLED', body.reason, meta);
  }

  /** Remet en attente : annule une validation, ou réactive une inscription annulée / refusée (contrôles refaits). */
  @Post('registrations/:id/reset')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.REGISTRATIONS_MANAGE, inCompetition)
  reset(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RegistrationDto> {
    return this.registrations.changeStatus(auth, competitionId, id, 'PENDING', undefined, meta);
  }

  @Post('imports/registrations')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions([PERMISSIONS.REGISTRATIONS_MANAGE, PERMISSIONS.ATHLETES_IMPORT], inCompetition)
  importRegistrations(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(importRegistrationsSchema)) body: ImportRegistrationsInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<ImportReportDto> {
    return this.imports.importRegistrations(auth, competitionId, body, meta);
  }

  // ----------------------------------------------------------------- pesées
  @Get('weigh-ins')
  @RequirePermissions(PERMISSIONS.WEIGHINS_READ, inCompetition)
  listWeighIns(
    @Param('competitionId', uuid) competitionId: string,
    @Query(new ZodValidationPipe(listWeighInsQuerySchema)) query: ListWeighInsQuery,
  ): Promise<Paginated<WeighInDto>> {
    return this.weighIns.list(competitionId, query);
  }

  /** Enregistre une pesée et renvoie l'inscription mise à jour. */
  @Post('weigh-ins')
  @RequirePermissions(PERMISSIONS.WEIGHINS_RECORD, inCompetition)
  recordWeighIn(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(recordWeighInSchema)) body: RecordWeighInInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RegistrationDto> {
    return this.weighIns.record(auth, competitionId, body, meta);
  }
}
