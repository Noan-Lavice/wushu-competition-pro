import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import {
  ageAccepts,
  checkWeight,
  computeAge,
  type RuleVersionConfig,
  sexAccepts,
} from '@wcp/rules-engine';
import type { Discipline } from '@wcp/types';
import { decimalToString } from '../common/competition-access.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { parseStoredConfig } from '../rules/rules.service.js';

type Db = Prisma.TransactionClient | PrismaService['db'];

export interface CompetitionRules {
  id: string;
  name: string;
  status: string;
  disciplines: Discipline[];
  ageReferenceDate: Date | null;
  rules: Partial<Record<Discipline, RuleVersionConfig>>;
}

export const CATEGORY_INCLUDE = {
  ageCategory: true,
  weightCategory: true,
} as const;

export type CategoryWithRefs = Prisma.CategoryGetPayload<{ include: typeof CATEGORY_INCLUDE }>;

export interface EligibilityResult {
  age: number | null;
  errors: string[];
  warnings: string[];
}

const LABEL: Record<Discipline, string> = { TAOLU: 'Taolu', SANDA: 'Sanda' };

/**
 * Contrôle qu'un athlète peut être inscrit dans une catégorie, selon la
 * version de règlement de la compétition (mode de calcul de l'âge) et les
 * bornes de la catégorie. Aucune règle n'est supposée : sans règlement validé
 * ou sans date de référence, l'inscription est refusée avec la raison.
 */
@Injectable()
export class EligibilityService {
  constructor(private readonly prisma: PrismaService) {}

  async competitionRules(competitionId: string, db: Db = this.prisma.db): Promise<CompetitionRules> {
    const competition = await db.competition.findUnique({
      where: { id: competitionId },
      include: { taoluRuleVersion: { select: { config: true } }, sandaRuleVersion: { select: { config: true } } },
    });
    if (!competition) throw new NotFoundException('Compétition introuvable');
    const rules: Partial<Record<Discipline, RuleVersionConfig>> = {};
    if (competition.taoluRuleVersion) rules.TAOLU = parseStoredConfig(competition.taoluRuleVersion.config);
    if (competition.sandaRuleVersion) rules.SANDA = parseStoredConfig(competition.sandaRuleVersion.config);
    return {
      id: competition.id,
      name: competition.name,
      status: competition.status,
      disciplines: competition.disciplines as Discipline[],
      ageReferenceDate: competition.ageReferenceDate,
      rules,
    };
  }

  check(
    athlete: { birthDate: Date; sex: 'MALE' | 'FEMALE' },
    category: CategoryWithRefs,
    competition: CompetitionRules,
    declaredWeightKg?: string | null,
  ): EligibilityResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const discipline = category.discipline as Discipline;
    const config = competition.rules[discipline];
    let age: number | null = null;

    if (!competition.disciplines.includes(discipline)) {
      errors.push(`La compétition ne comporte pas de ${LABEL[discipline]}`);
    }
    if (!config) errors.push(`Aucun règlement ${LABEL[discipline]} validé n'est choisi pour la compétition`);
    if (!competition.ageReferenceDate) errors.push("La date de référence de l'âge n'est pas définie");

    if (config && competition.ageReferenceDate) {
      try {
        age = computeAge(athlete.birthDate, competition.ageReferenceDate, config.ageCalculationMode);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }

    if (!sexAccepts(category.sex, athlete.sex)) errors.push(`Catégorie réservée au sexe ${category.sex === 'MALE' ? 'masculin' : 'féminin'}`);

    if (category.ageCategory && age !== null) {
      const bounds = { minAge: category.ageCategory.minAge, maxAge: category.ageCategory.maxAge };
      if (!ageAccepts(bounds, age)) {
        errors.push(`Âge ${age} ans hors de la catégorie « ${category.ageCategory.name} » (${describeAge(bounds)})`);
      }
      if (category.ageCategory.sex && !sexAccepts(category.ageCategory.sex, athlete.sex)) {
        errors.push(`La catégorie d'âge « ${category.ageCategory.name} » ne correspond pas au sexe de l'athlète`);
      }
    }

    if (discipline === 'SANDA') {
      if (!category.weightCategory) {
        errors.push("Cette catégorie Sanda n'a pas de catégorie de poids");
      } else {
        if (!sexAccepts(category.weightCategory.sex, athlete.sex)) {
          errors.push(`La catégorie de poids « ${category.weightCategory.name} » ne correspond pas au sexe de l'athlète`);
        }
        if (declaredWeightKg && config?.weighIn) {
          const result = checkWeight(declaredWeightKg, weightBounds(category.weightCategory), config.weighIn);
          if (!result.compliant) {
            warnings.push(
              `Poids déclaré ${declaredWeightKg} kg hors de la catégorie (${result.reason === 'TOO_HEAVY' ? 'au-dessus de' : 'en dessous de'} ${result.limitKg} kg) : la pesée officielle tranchera`,
            );
          }
        }
      }
    }
    return { age, errors, warnings };
  }

  async loadCategory(competitionId: string, categoryId: string, db: Db = this.prisma.db): Promise<CategoryWithRefs> {
    const category = await db.category.findFirst({ where: { id: categoryId, competitionId }, include: CATEGORY_INCLUDE });
    if (!category) throw new NotFoundException('Catégorie introuvable dans cette compétition');
    return category;
  }
}

export function weightBounds(weight: { minWeightKg: { toString(): string } | null; maxWeightKg: { toString(): string } | null }) {
  return { minWeightKg: decimalToString(weight.minWeightKg), maxWeightKg: decimalToString(weight.maxWeightKg) };
}

function describeAge(bounds: { minAge: number | null; maxAge: number | null }): string {
  if (bounds.minAge !== null && bounds.maxAge !== null) return `${bounds.minAge} à ${bounds.maxAge} ans`;
  if (bounds.minAge !== null) return `${bounds.minAge} ans et plus`;
  if (bounds.maxAge !== null) return `${bounds.maxAge} ans au plus`;
  return 'sans limite';
}
