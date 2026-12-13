import { Body, Controller, Delete, Get, Headers, HttpCode, HttpException, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { DISPLAY_TOKEN_HEADER, PERMISSIONS } from '@wcp/shared';
import type { DisplayAccessDto, DisplayDto, DisplayViewDto } from '@wcp/types';
import { type CreateDisplayInput, createDisplaySchema, type UpdateDisplayInput, updateDisplaySchema } from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, Public, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import { competitionContext } from '../common/competition-access.js';
import { SlidingWindowRateLimiter } from '../common/rate-limiter.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { DisplayViewService } from './display-view.service.js';
import { DisplaysService } from './displays.service.js';

const uuid = new ParseUUIDPipe();
const inCompetition = { context: competitionContext };

/** Gestion des écrans publics d'une compétition (responsable du tableau public). */
@Controller('competitions/:competitionId/displays')
export class DisplaysController {
  constructor(private readonly displays: DisplaysService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.DISPLAY_READ, inCompetition)
  list(@Param('competitionId', uuid) competitionId: string): Promise<DisplayDto[]> {
    return this.displays.list(competitionId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.DISPLAY_MANAGE, inCompetition)
  create(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(createDisplaySchema)) body: CreateDisplayInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DisplayAccessDto> {
    return this.displays.create(auth, competitionId, body, meta);
  }

  @Patch(':displayId')
  @RequirePermissions(PERMISSIONS.DISPLAY_MANAGE, inCompetition)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('displayId', uuid) displayId: string,
    @Body(new ZodValidationPipe(updateDisplaySchema)) body: UpdateDisplayInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DisplayDto> {
    return this.displays.update(auth, competitionId, displayId, body, meta);
  }

  @Post(':displayId/token')
  @RequirePermissions(PERMISSIONS.DISPLAY_MANAGE, inCompetition)
  regenerate(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('displayId', uuid) displayId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DisplayAccessDto> {
    return this.displays.regenerateToken(auth, competitionId, displayId, meta);
  }

  @Delete(':displayId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.DISPLAY_MANAGE, inCompetition)
  remove(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('displayId', uuid) displayId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.displays.remove(auth, competitionId, displayId, meta);
  }
}

/**
 * Lecture d'un écran public, sans compte : le téléviseur présente le jeton de
 * son lien. Seule la vue publique de cet écran est accessible.
 */
@Controller('display')
export class DisplayViewController {
  /** Jetons refusés : 30 essais par minute et par adresse. */
  private readonly failures = new SlidingWindowRateLimiter(30, 60_000);

  constructor(private readonly views: DisplayViewService) {}

  @Public()
  @Get('view')
  async view(@Headers(DISPLAY_TOKEN_HEADER) token: string | undefined, @ReqMeta() meta: RequestMeta): Promise<DisplayViewDto> {
    const key = meta.ip ?? 'unknown';
    if (!this.failures.peek(key)) {
      throw new HttpException('Trop de liens d’écran refusés depuis cet appareil. Patientez une minute.', HttpStatus.TOO_MANY_REQUESTS);
    }
    try {
      return await this.views.viewForToken(token, meta);
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === HttpStatus.UNAUTHORIZED) this.failures.hit(key);
      throw error;
    }
  }
}
