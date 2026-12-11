import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import type { AgeCategoryDto, CategoryDto, Discipline, WeightCategoryDto } from '@wcp/types';
import type {
  AgeCategoryInput,
  CategoryInput,
  GenerateSandaCategoriesInput,
  WeightCategoryInput,
} from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { assertCompetitionEditable, decimalToString } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { parseStoredConfig } from '../rules/rules.service.js';

type AgeRow = Prisma.AgeCategoryGetPayload<object>;
const WEIGHT_INCLUDE = { ageCategory: { select: { name: true } } } as const;
type WeightRow = Prisma.WeightCategoryGetPayload<{ include: typeof WEIGHT_INCLUDE }>;
const CATEGORY_INCLUDE = {
  ageCategory: { select: { name: true } },
  weightCategory: { select: { name: true } },
  _count: { select: { registrations: { where: { status: { not: 'CANCELLED' } } } } },
} as const;
type CategoryRow = Prisma.CategoryGetPayload<{ include: typeof CATEGORY_INCLUDE }>;

function entityTypeOf(action: string): string {
  if (action.includes('.age_')) return 'age_category';
  if (action.includes('.weight_')) return 'weight_category';
  return 'category';
}

const SEX_LABEL = { MALE: 'Hommes', FEMALE: 'Femmes', MIXED: 'Mixte' } as const;

function ageDto(row: AgeRow): AgeCategoryDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    discipline: row.discipline,
    sex: row.sex,
    minAge: row.minAge,
    maxAge: row.maxAge,
    sortOrder: row.sortOrder,
    fromRuleVersion: row.ruleVersionId !== null,
  };
}

function weightDto(row: WeightRow): WeightCategoryDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    sex: row.sex,
    ageCategoryId: row.ageCategoryId,
    ageCategoryName: row.ageCategory?.name ?? null,
    minWeightKg: decimalToString(row.minWeightKg),
    maxWeightKg: decimalToString(row.maxWeightKg),
    isFederalException: row.isFederalException,
    notes: row.notes,
    sortOrder: row.sortOrder,
    fromRuleVersion: row.ruleVersionId !== null,
  };
}

function categoryDto(row: CategoryRow): CategoryDto {
  return {
    id: row.id,
    discipline: row.discipline,
    code: row.code,
    name: row.name,
    sex: row.sex,
    ageCategoryId: row.ageCategoryId,
    ageCategoryName: row.ageCategory?.name ?? null,
    weightCategoryId: row.weightCategoryId,
    weightCategoryName: row.weightCategory?.name ?? null,
    taoluEvent: row.taoluEvent,
    weapon: row.weapon,
    level: row.level,
    technicalCategory: row.technicalCategory,
    bracketFormat: row.bracketFormat,
    sortOrder: row.sortOrder,
    registrationCount: row._count.registrations,
  };
}

/**
 * Catégories d'une compétition. Les bornes (âge, poids, sexe) d'une catégorie
 * qui a déjà des inscrits ne changent plus : cela invaliderait silencieusement
 * des inscriptions contrôlées.
 */
@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ----------------------------------------------------------------- âge
  async listAge(competitionId: string): Promise<AgeCategoryDto[]> {
    await this.competition(competitionId);
    const rows = await this.prisma.db.ageCategory.findMany({ where: { competitionId }, orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }] });
    return rows.map(ageDto);
  }

  async createAge(auth: AuthContext, competitionId: string, input: AgeCategoryInput, meta: RequestMeta): Promise<AgeCategoryDto> {
    assertCompetitionEditable(await this.competition(competitionId));
    await this.assertAgeCodeFree(competitionId, input.code);
    const row = await this.write(auth, meta, competitionId, 'category.age_create', (tx) =>
      tx.ageCategory.create({ data: { competitionId, ...input, discipline: input.discipline ?? null, sex: input.sex ?? null } }),
    );
    return ageDto(row);
  }

  async updateAge(auth: AuthContext, competitionId: string, id: string, input: Partial<AgeCategoryInput>, meta: RequestMeta): Promise<AgeCategoryDto> {
    assertCompetitionEditable(await this.competition(competitionId));
    const current = await this.prisma.db.ageCategory.findFirst({ where: { id, competitionId } });
    if (!current) throw new NotFoundException("Catégorie d'âge introuvable");
    if (input.code && input.code !== current.code) await this.assertAgeCodeFree(competitionId, input.code);
    const boundsChanged =
      (input.minAge !== undefined && input.minAge !== current.minAge) ||
      (input.maxAge !== undefined && input.maxAge !== current.maxAge) ||
      (input.sex !== undefined && (input.sex ?? null) !== current.sex);
    if (boundsChanged) await this.assertNoRegistrations({ ageCategoryId: id }, "Des athlètes sont inscrits dans une catégorie liée : les bornes d'âge ne peuvent plus changer.");
    const row = await this.write(auth, meta, competitionId, 'category.age_update', (tx) =>
      tx.ageCategory.update({ where: { id }, data: { ...input, ruleVersionId: boundsChanged ? null : undefined } }),
    );
    return ageDto(row);
  }

  async deleteAge(auth: AuthContext, competitionId: string, id: string, meta: RequestMeta): Promise<void> {
    assertCompetitionEditable(await this.competition(competitionId));
    const current = await this.prisma.db.ageCategory.findFirst({
      where: { id, competitionId },
      include: { _count: { select: { categories: true, weightCategories: true } } },
    });
    if (!current) throw new NotFoundException("Catégorie d'âge introuvable");
    if (current._count.categories + current._count.weightCategories > 0) {
      throw new ConflictException("Cette catégorie d'âge est utilisée par des catégories ou des poids : supprimez-les d'abord.");
    }
    await this.write(auth, meta, competitionId, 'category.age_delete', (tx) => tx.ageCategory.delete({ where: { id } }), { code: current.code });
  }

  // ----------------------------------------------------------------- poids
  async listWeight(competitionId: string): Promise<WeightCategoryDto[]> {
    await this.competition(competitionId);
    const rows = await this.prisma.db.weightCategory.findMany({
      where: { competitionId },
      include: WEIGHT_INCLUDE,
      orderBy: [{ sortOrder: 'asc' }, { sex: 'asc' }, { minWeightKg: { sort: 'asc', nulls: 'first' } }],
    });
    return rows.map(weightDto);
  }

  async createWeight(auth: AuthContext, competitionId: string, input: WeightCategoryInput, meta: RequestMeta): Promise<WeightCategoryDto> {
    assertCompetitionEditable(await this.competition(competitionId));
    await this.assertAgeInCompetition(competitionId, input.ageCategoryId);
    const row = await this.write(auth, meta, competitionId, 'category.weight_create', (tx) =>
      tx.weightCategory.create({
        data: {
          competitionId,
          code: input.code,
          name: input.name,
          sex: input.sex,
          ageCategoryId: input.ageCategoryId ?? null,
          minWeightKg: input.minWeightKg,
          maxWeightKg: input.maxWeightKg,
          isFederalException: input.isFederalException ?? false,
          notes: input.notes ?? null,
          sortOrder: input.sortOrder ?? 0,
        },
        include: WEIGHT_INCLUDE,
      }),
    );
    return weightDto(row);
  }

  async updateWeight(auth: AuthContext, competitionId: string, id: string, input: Partial<WeightCategoryInput>, meta: RequestMeta): Promise<WeightCategoryDto> {
    assertCompetitionEditable(await this.competition(competitionId));
    const current = await this.prisma.db.weightCategory.findFirst({ where: { id, competitionId } });
    if (!current) throw new NotFoundException('Catégorie de poids introuvable');
    await this.assertAgeInCompetition(competitionId, input.ageCategoryId);
    const boundsChanged =
      (input.minWeightKg !== undefined && input.minWeightKg !== decimalToString(current.minWeightKg)) ||
      (input.maxWeightKg !== undefined && input.maxWeightKg !== decimalToString(current.maxWeightKg)) ||
      (input.sex !== undefined && input.sex !== current.sex) ||
      (input.ageCategoryId !== undefined && (input.ageCategoryId ?? null) !== current.ageCategoryId);
    if (boundsChanged) {
      await this.assertNoRegistrations({ weightCategoryId: id }, 'Des athlètes sont inscrits dans une catégorie liée : les bornes de poids ne peuvent plus changer.');
      const weighIns = await this.prisma.db.weighIn.count({
        where: { OR: [{ plannedWeightCategoryId: id }, { validatedWeightCategoryId: id }] },
      });
      if (weighIns > 0) throw new ConflictException('Des pesées font référence à cette catégorie : ses bornes ne peuvent plus changer.');
    }
    const row = await this.write(auth, meta, competitionId, 'category.weight_update', (tx) =>
      tx.weightCategory.update({ where: { id }, data: { ...input, ruleVersionId: boundsChanged ? null : undefined }, include: WEIGHT_INCLUDE }),
    );
    return weightDto(row);
  }

  async deleteWeight(auth: AuthContext, competitionId: string, id: string, meta: RequestMeta): Promise<void> {
    assertCompetitionEditable(await this.competition(competitionId));
    const current = await this.prisma.db.weightCategory.findFirst({
      where: { id, competitionId },
      include: { _count: { select: { categories: true, plannedWeighIns: true, validatedWeighIns: true } } },
    });
    if (!current) throw new NotFoundException('Catégorie de poids introuvable');
    if (current._count.categories + current._count.plannedWeighIns + current._count.validatedWeighIns > 0) {
      throw new ConflictException('Cette catégorie de poids est utilisée (catégories ou pesées) : elle ne peut pas être supprimée.');
    }
    await this.write(auth, meta, competitionId, 'category.weight_delete', (tx) => tx.weightCategory.delete({ where: { id } }), { code: current.code });
  }

  // ----------------------------------------------------------------- catégories
  async list(competitionId: string, discipline?: Discipline): Promise<CategoryDto[]> {
    await this.competition(competitionId);
    const rows = await this.prisma.db.category.findMany({
      where: { competitionId, ...(discipline ? { discipline } : {}) },
      include: CATEGORY_INCLUDE,
      orderBy: [{ discipline: 'asc' }, { sortOrder: 'asc' }, { code: 'asc' }],
    });
    return rows.map(categoryDto);
  }

  async create(auth: AuthContext, competitionId: string, input: CategoryInput, meta: RequestMeta): Promise<CategoryDto> {
    const competition = await this.competition(competitionId);
    assertCompetitionEditable(competition);
    if (!competition.disciplines.includes(input.discipline)) {
      throw new BadRequestException(`La compétition ne comporte pas de ${input.discipline === 'TAOLU' ? 'Taolu' : 'Sanda'}`);
    }
    await this.assertCategoryCodeFree(competitionId, input.code);
    await this.assertRefs(competitionId, input);
    const row = await this.write(auth, meta, competitionId, 'category.create', (tx) =>
      tx.category.create({ data: { competitionId, ...this.categoryData(input) }, include: CATEGORY_INCLUDE }),
    );
    return categoryDto(row);
  }

  async update(auth: AuthContext, competitionId: string, id: string, input: Partial<CategoryInput>, meta: RequestMeta): Promise<CategoryDto> {
    assertCompetitionEditable(await this.competition(competitionId));
    const current = await this.prisma.db.category.findFirst({ where: { id, competitionId }, include: CATEGORY_INCLUDE });
    if (!current) throw new NotFoundException('Catégorie introuvable');
    if (input.code && input.code !== current.code) await this.assertCategoryCodeFree(competitionId, input.code);
    const merged = { ...categoryDto(current), ...input } as CategoryInput;
    await this.assertRefs(competitionId, merged);
    const structural =
      (input.discipline !== undefined && input.discipline !== current.discipline) ||
      (input.sex !== undefined && input.sex !== current.sex) ||
      (input.ageCategoryId !== undefined && (input.ageCategoryId ?? null) !== current.ageCategoryId) ||
      (input.weightCategoryId !== undefined && (input.weightCategoryId ?? null) !== current.weightCategoryId);
    if (structural && current._count.registrations > 0) {
      throw new ConflictException('Des athlètes sont inscrits : la discipline, le sexe et les catégories d’âge ou de poids ne peuvent plus changer.');
    }
    const row = await this.write(auth, meta, competitionId, 'category.update', (tx) =>
      tx.category.update({ where: { id }, data: this.categoryData(merged), include: CATEGORY_INCLUDE }),
    );
    return categoryDto(row);
  }

  async remove(auth: AuthContext, competitionId: string, id: string, meta: RequestMeta): Promise<void> {
    assertCompetitionEditable(await this.competition(competitionId));
    const current = await this.prisma.db.category.findFirst({
      where: { id, competitionId },
      include: { _count: { select: { registrations: true, brackets: true, matches: true, performances: true } } },
    });
    if (!current) throw new NotFoundException('Catégorie introuvable');
    const used = Object.values(current._count).reduce((a, b) => a + b, 0);
    if (used > 0) throw new ConflictException('Cette catégorie a des inscriptions (même annulées) : elle ne peut pas être supprimée.');
    await this.write(auth, meta, competitionId, 'category.delete', (tx) => tx.category.delete({ where: { id } }), { code: current.code });
  }

  /**
   * Copie dans la compétition les catégories d'âge et de poids définies par
   * la version de règlement choisie pour la discipline. Les codes déjà
   * présents sont ignorés (l'opération peut être relancée).
   */
  async importFromRules(auth: AuthContext, competitionId: string, discipline: Discipline, meta: RequestMeta) {
    const competition = await this.prisma.db.competition.findUnique({
      where: { id: competitionId },
      include: { taoluRuleVersion: true, sandaRuleVersion: true },
    });
    if (!competition) throw new NotFoundException('Compétition introuvable');
    assertCompetitionEditable(competition);
    const version = discipline === 'TAOLU' ? competition.taoluRuleVersion : competition.sandaRuleVersion;
    if (!version) throw new ConflictException(`Choisissez d'abord le règlement ${discipline === 'TAOLU' ? 'Taolu' : 'Sanda'} de la compétition`);
    const config = parseStoredConfig(version.config);

    const result = { ageCreated: 0, ageSkipped: [] as string[], weightCreated: 0, weightSkipped: [] as string[] };
    await this.prisma.db.$transaction(async (tx) => {
      const ages = new Map((await tx.ageCategory.findMany({ where: { competitionId } })).map((a) => [a.code, a.id]));
      for (const [index, template] of config.ageCategories.entries()) {
        if (ages.has(template.code)) {
          result.ageSkipped.push(template.code);
          continue;
        }
        const created = await tx.ageCategory.create({
          data: {
            competitionId,
            ruleVersionId: version.id,
            discipline,
            code: template.code,
            name: template.name,
            sex: template.sex,
            minAge: template.minAge,
            maxAge: template.maxAge,
            sortOrder: index,
          },
        });
        ages.set(template.code, created.id);
        result.ageCreated++;
      }
      const existingWeights = await tx.weightCategory.findMany({ where: { competitionId } });
      for (const [index, template] of config.weightCategories.entries()) {
        const ageCategoryId = template.ageCategoryCode ? (ages.get(template.ageCategoryCode) ?? null) : null;
        if (existingWeights.some((w) => w.code === template.code && w.ageCategoryId === ageCategoryId)) {
          result.weightSkipped.push(template.code);
          continue;
        }
        await tx.weightCategory.create({
          data: {
            competitionId,
            ruleVersionId: version.id,
            ageCategoryId,
            code: template.code,
            name: template.name,
            sex: template.sex,
            minWeightKg: template.minWeightKg,
            maxWeightKg: template.maxWeightKg,
            sortOrder: index,
          },
        });
        result.weightCreated++;
      }
      await this.audit.log(
        {
          action: 'category.import_from_rules',
          actorUserId: auth.user.id,
          entityType: 'competition',
          entityId: competitionId,
          competitionId,
          metadata: { discipline, ruleVersionId: version.id, ...result },
        },
        meta,
        tx,
      );
    });
    return result;
  }

  /** Crée une catégorie Sanda par catégorie de poids choisie (âge × sexe × poids). */
  async generateSanda(auth: AuthContext, competitionId: string, input: GenerateSandaCategoriesInput, meta: RequestMeta) {
    const competition = await this.competition(competitionId);
    assertCompetitionEditable(competition);
    if (!competition.disciplines.includes('SANDA')) throw new BadRequestException('La compétition ne comporte pas de Sanda');
    const weights = await this.prisma.db.weightCategory.findMany({
      where: { competitionId, id: { in: input.weightCategoryIds } },
      include: { ageCategory: true },
    });
    if (weights.length !== input.weightCategoryIds.length) throw new BadRequestException('Catégorie de poids inconnue dans cette compétition');
    const result = { created: 0, skipped: [] as string[] };
    await this.prisma.db.$transaction(async (tx) => {
      const existing = new Set((await tx.category.findMany({ where: { competitionId }, select: { code: true } })).map((c) => c.code));
      for (const weight of weights) {
        const sexCode = weight.sex === 'MALE' ? 'M' : 'F';
        const code = ['S', weight.ageCategory?.code, sexCode, weight.code].filter(Boolean).join('_').slice(0, 40);
        if (existing.has(code)) {
          result.skipped.push(code);
          continue;
        }
        await tx.category.create({
          data: {
            competitionId,
            discipline: 'SANDA',
            code,
            name: [weight.ageCategory?.name, SEX_LABEL[weight.sex], weight.name].filter(Boolean).join(' · '),
            sex: weight.sex,
            ageCategoryId: weight.ageCategoryId,
            weightCategoryId: weight.id,
            sortOrder: weight.sortOrder,
          },
        });
        existing.add(code);
        result.created++;
      }
      await this.audit.log(
        { action: 'category.generate_sanda', actorUserId: auth.user.id, entityType: 'competition', entityId: competitionId, competitionId, metadata: result },
        meta,
        tx,
      );
    });
    return result;
  }

  // ----------------------------------------------------------------- outils
  private categoryData(input: CategoryInput) {
    return {
      discipline: input.discipline,
      code: input.code,
      name: input.name,
      sex: input.sex,
      ageCategoryId: input.ageCategoryId ?? null,
      weightCategoryId: input.discipline === 'SANDA' ? (input.weightCategoryId ?? null) : null,
      taoluEvent: input.discipline === 'TAOLU' ? (input.taoluEvent ?? null) : null,
      weapon: input.weapon ?? null,
      level: input.level ?? null,
      technicalCategory: input.technicalCategory ?? null,
      bracketFormat: input.bracketFormat ?? null,
      sortOrder: input.sortOrder ?? 0,
    };
  }

  private async assertRefs(competitionId: string, input: Pick<CategoryInput, 'ageCategoryId' | 'weightCategoryId' | 'sex' | 'discipline'>) {
    await this.assertAgeInCompetition(competitionId, input.ageCategoryId);
    if (input.weightCategoryId) {
      const weight = await this.prisma.db.weightCategory.findFirst({ where: { id: input.weightCategoryId, competitionId } });
      if (!weight) throw new BadRequestException('Catégorie de poids inconnue dans cette compétition');
      if (input.sex !== 'MIXED' && weight.sex !== input.sex) {
        throw new BadRequestException('Le sexe de la catégorie ne correspond pas à celui de la catégorie de poids');
      }
      if (input.ageCategoryId && weight.ageCategoryId && weight.ageCategoryId !== input.ageCategoryId) {
        throw new BadRequestException("La catégorie de poids appartient à une autre catégorie d'âge");
      }
    }
  }

  private async assertAgeInCompetition(competitionId: string, ageCategoryId: string | null | undefined) {
    if (!ageCategoryId) return;
    const age = await this.prisma.db.ageCategory.findFirst({ where: { id: ageCategoryId, competitionId } });
    if (!age) throw new BadRequestException("Catégorie d'âge inconnue dans cette compétition");
  }

  private async assertNoRegistrations(where: Prisma.CategoryWhereInput, message: string) {
    const count = await this.prisma.db.registration.count({ where: { category: where, status: { not: 'CANCELLED' } } });
    if (count > 0) throw new ConflictException(message);
  }

  private async assertAgeCodeFree(competitionId: string, code: string) {
    if (await this.prisma.db.ageCategory.findFirst({ where: { competitionId, code } })) {
      throw new ConflictException(`Le code d'âge ${code} existe déjà`);
    }
  }

  private async assertCategoryCodeFree(competitionId: string, code: string) {
    if (await this.prisma.db.category.findFirst({ where: { competitionId, code } })) {
      throw new ConflictException(`Le code de catégorie ${code} existe déjà`);
    }
  }

  private async competition(competitionId: string) {
    const competition = await this.prisma.db.competition.findUnique({
      where: { id: competitionId },
      select: { id: true, status: true, disciplines: true },
    });
    if (!competition) throw new NotFoundException('Compétition introuvable');
    return competition;
  }

  private async write<T extends { id: string }>(
    auth: AuthContext,
    meta: RequestMeta,
    competitionId: string,
    action: string,
    run: (tx: Prisma.TransactionClient) => Promise<T>,
    metadata?: Record<string, unknown>,
  ): Promise<T> {
    return this.prisma.db.$transaction(async (tx) => {
      const row = await run(tx);
      await this.audit.log(
        { action, actorUserId: auth.user.id, entityType: entityTypeOf(action), entityId: row.id, competitionId, metadata },
        meta,
        tx,
      );
      return row;
    });
  }
}
