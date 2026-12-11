import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { PERMISSIONS } from '@wcp/shared';
import type { ClubDto, FederationDto, Paginated } from '@wcp/types';
import {
  type ClubInput,
  clubSchema,
  type FederationInput,
  federationSchema,
  type ListClubsQuery,
  listClubsQuerySchema,
  type UpdateClubInput,
  updateClubSchema,
} from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { ClubsService } from './clubs.service.js';

const uuid = new ParseUUIDPipe();
const anywhere = { anywhere: true } as const;

/**
 * Référentiels partagés : un organisateur de compétition (attribution limitée)
 * doit pouvoir créer le club d'un athlète qu'il inscrit.
 */
@Controller()
export class ClubsController {
  constructor(private readonly clubs: ClubsService) {}

  @Get('federations')
  @RequirePermissions(PERMISSIONS.CLUBS_READ, anywhere)
  listFederations(): Promise<FederationDto[]> {
    return this.clubs.listFederations();
  }

  @Post('federations')
  @RequirePermissions(PERMISSIONS.CLUBS_MANAGE, anywhere)
  createFederation(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(federationSchema)) body: FederationInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<FederationDto> {
    return this.clubs.createFederation(auth, body, meta);
  }

  @Get('clubs')
  @RequirePermissions(PERMISSIONS.CLUBS_READ, anywhere)
  listClubs(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(listClubsQuerySchema)) query: ListClubsQuery,
  ): Promise<Paginated<ClubDto>> {
    return this.clubs.listClubs(auth.grants, query);
  }

  @Post('clubs')
  @RequirePermissions(PERMISSIONS.CLUBS_MANAGE, anywhere)
  createClub(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(clubSchema)) body: ClubInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<ClubDto> {
    return this.clubs.createClub(auth, body, meta);
  }

  @Patch('clubs/:id')
  @RequirePermissions(PERMISSIONS.CLUBS_MANAGE, anywhere)
  updateClub(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(updateClubSchema)) body: UpdateClubInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<ClubDto> {
    return this.clubs.updateClub(auth, id, body, meta);
  }

  @Delete('clubs/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.CLUBS_MANAGE, anywhere)
  deleteClub(@CurrentAuth() auth: AuthContext, @Param('id', uuid) id: string, @ReqMeta() meta: RequestMeta): Promise<void> {
    return this.clubs.deleteClub(auth, id, meta);
  }
}
