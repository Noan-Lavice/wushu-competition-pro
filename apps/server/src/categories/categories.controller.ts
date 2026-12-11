import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { PERMISSIONS } from '@wcp/shared';
import type { AgeCategoryDto, CategoryDto, Discipline, WeightCategoryDto } from '@wcp/types';
import {
  type AgeCategoryInput,
  ageCategorySchema,
  type CategoryInput,
  categorySchema,
  disciplineSchema,
  type GenerateSandaCategoriesInput,
  generateSandaCategoriesSchema,
  type ImportCategoriesFromRulesInput,
  importCategoriesFromRulesSchema,
  type WeightCategoryInput,
  weightCategorySchema,
  z,
} from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import { competitionContext } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { CategoriesService } from './categories.service.js';

const uuid = new ParseUUIDPipe();
const inCompetition = { context: competitionContext };
const listQuery = z.object({ discipline: disciplineSchema.optional() });

/** Les modifications (PATCH) remplacent l'élément entier, avec les mêmes contrôles qu'à la création. */
@Controller('competitions/:competitionId')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  // ----------------------------------------------------------------- âge
  @Get('age-categories')
  @RequirePermissions(PERMISSIONS.COMPETITIONS_READ, inCompetition)
  listAge(@Param('competitionId', uuid) competitionId: string): Promise<AgeCategoryDto[]> {
    return this.categories.listAge(competitionId);
  }

  @Post('age-categories')
  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE, inCompetition)
  createAge(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(ageCategorySchema)) body: AgeCategoryInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AgeCategoryDto> {
    return this.categories.createAge(auth, competitionId, body, meta);
  }

  @Patch('age-categories/:id')
  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE, inCompetition)
  updateAge(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(ageCategorySchema)) body: AgeCategoryInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AgeCategoryDto> {
    return this.categories.updateAge(auth, competitionId, id, body, meta);
  }

  @Delete('age-categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE, inCompetition)
  deleteAge(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.categories.deleteAge(auth, competitionId, id, meta);
  }

  // ----------------------------------------------------------------- poids
  @Get('weight-categories')
  @RequirePermissions(PERMISSIONS.COMPETITIONS_READ, inCompetition)
  listWeight(@Param('competitionId', uuid) competitionId: string): Promise<WeightCategoryDto[]> {
    return this.categories.listWeight(competitionId);
  }

  @Post('weight-categories')
  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE, inCompetition)
  createWeight(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(weightCategorySchema)) body: WeightCategoryInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<WeightCategoryDto> {
    return this.categories.createWeight(auth, competitionId, body, meta);
  }

  @Patch('weight-categories/:id')
  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE, inCompetition)
  updateWeight(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(weightCategorySchema)) body: WeightCategoryInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<WeightCategoryDto> {
    return this.categories.updateWeight(auth, competitionId, id, body, meta);
  }

  @Delete('weight-categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE, inCompetition)
  deleteWeight(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.categories.deleteWeight(auth, competitionId, id, meta);
  }

  // ----------------------------------------------------------------- catégories
  @Get('categories')
  @RequirePermissions(PERMISSIONS.COMPETITIONS_READ, inCompetition)
  list(
    @Param('competitionId', uuid) competitionId: string,
    @Query(new ZodValidationPipe(listQuery)) query: { discipline?: Discipline },
  ): Promise<CategoryDto[]> {
    return this.categories.list(competitionId, query.discipline);
  }

  @Post('categories')
  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE, inCompetition)
  create(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(categorySchema)) body: CategoryInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<CategoryDto> {
    return this.categories.create(auth, competitionId, body, meta);
  }

  @Patch('categories/:id')
  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE, inCompetition)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(categorySchema)) body: CategoryInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<CategoryDto> {
    return this.categories.update(auth, competitionId, id, body, meta);
  }

  @Delete('categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE, inCompetition)
  remove(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.categories.remove(auth, competitionId, id, meta);
  }

  @Post('categories/import-from-rules')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE, inCompetition)
  importFromRules(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(importCategoriesFromRulesSchema)) body: ImportCategoriesFromRulesInput,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.categories.importFromRules(auth, competitionId, body.discipline, meta);
  }

  @Post('categories/generate-sanda')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE, inCompetition)
  generateSanda(
    @CurrentAuth() auth: AuthContext,
    @Param('competitionId', uuid) competitionId: string,
    @Body(new ZodValidationPipe(generateSandaCategoriesSchema)) body: GenerateSandaCategoriesInput,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.categories.generateSanda(auth, competitionId, body, meta);
  }
}
