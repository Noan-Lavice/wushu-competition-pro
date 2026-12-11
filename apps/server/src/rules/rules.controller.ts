import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { PERMISSIONS } from '@wcp/shared';
import type { RuleSetDto, RuleVersionDto } from '@wcp/types';
import {
  type CreateRuleSetInput,
  createRuleSetSchema,
  type CreateRuleVersionInput,
  createRuleVersionSchema,
  type UpdateRuleVersionInput,
  updateRuleVersionSchema,
  z,
} from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { RulesService } from './rules.service.js';

const uuid = new ParseUUIDPipe();
const copySchema = z.object({ version: z.string().trim().min(1, { message: 'Numéro de version requis' }).max(40) });

/**
 * Règlements : référentiel commun à toutes les compétitions. La lecture est
 * ouverte à qui détient `rules.read` quelque part (un organisateur de
 * compétition doit pouvoir choisir un règlement) ; l'écriture et la
 * validation exigent les permissions en périmètre global.
 */
@Controller()
export class RulesController {
  constructor(private readonly rules: RulesService) {}

  @Get('rule-sets')
  @RequirePermissions(PERMISSIONS.RULES_READ, { anywhere: true })
  list(): Promise<RuleSetDto[]> {
    return this.rules.listRuleSets();
  }

  @Post('rule-sets')
  @RequirePermissions(PERMISSIONS.RULES_MANAGE)
  createRuleSet(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createRuleSetSchema)) body: CreateRuleSetInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RuleSetDto> {
    return this.rules.createRuleSet(auth, body, meta);
  }

  @Post('rule-sets/:id/versions')
  @RequirePermissions(PERMISSIONS.RULES_MANAGE)
  createVersion(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(createRuleVersionSchema)) body: CreateRuleVersionInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RuleVersionDto> {
    return this.rules.createVersion(auth, id, body, meta);
  }

  @Get('rule-versions/:id')
  @RequirePermissions(PERMISSIONS.RULES_READ, { anywhere: true })
  getVersion(@Param('id', uuid) id: string): Promise<RuleVersionDto> {
    return this.rules.getVersion(id);
  }

  @Patch('rule-versions/:id')
  @RequirePermissions(PERMISSIONS.RULES_MANAGE)
  updateVersion(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(updateRuleVersionSchema)) body: UpdateRuleVersionInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RuleVersionDto> {
    return this.rules.updateVersion(auth, id, body, meta);
  }

  @Post('rule-versions/:id/copy')
  @RequirePermissions(PERMISSIONS.RULES_MANAGE)
  copyVersion(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(copySchema)) body: z.infer<typeof copySchema>,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RuleVersionDto> {
    return this.rules.copyVersion(auth, id, body.version, meta);
  }

  @Post('rule-versions/:id/validate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.RULES_VALIDATE)
  validate(@CurrentAuth() auth: AuthContext, @Param('id', uuid) id: string, @ReqMeta() meta: RequestMeta): Promise<RuleVersionDto> {
    return this.rules.validateVersion(auth, id, meta);
  }

  @Post('rule-versions/:id/retire')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.RULES_VALIDATE)
  retire(@CurrentAuth() auth: AuthContext, @Param('id', uuid) id: string, @ReqMeta() meta: RequestMeta): Promise<RuleVersionDto> {
    return this.rules.retireVersion(auth, id, meta);
  }

  @Delete('rule-versions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.RULES_MANAGE)
  remove(@CurrentAuth() auth: AuthContext, @Param('id', uuid) id: string, @ReqMeta() meta: RequestMeta): Promise<void> {
    return this.rules.deleteVersion(auth, id, meta);
  }
}
