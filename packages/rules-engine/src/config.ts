import { z } from 'zod';
import { ruleCodeSchema } from './codes.js';
import { pendingValidationPointSchema } from './rule-version.js';
import { sandaBlockers, sandaRulesIssues, sandaRulesSchema } from './sanda.js';
import { taoluBlockers, taoluRulesIssues, taoluRulesSchema } from './taolu.js';

/**
 * Contenu d'une version de règlement : âge, catégories, pesée (phase 2), règles
 * de combat Sanda (phase 3), règles de notation Taolu (phase 4).
 *
 * Aucune valeur réglementaire n'a de valeur par défaut : l'organisateur saisit
 * celles de son règlement. Ce qui n'est pas encore confirmé va dans
 * `pendingValidation`, et la version ne peut pas être validée tant que cette
 * liste n'est pas vide.
 */

/** Décimal positif saisi avec un point ou une virgule, normalisé avec un point. */
export const decimalKgSchema = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).trim().replace(',', '.'))
  .refine((value) => /^\d{1,3}(\.\d{1,2})?$/.test(value), {
    message: 'Poids invalide (ex. 60 ou 60,5 ; deux décimales au plus)',
  });

const codeSchema = ruleCodeSchema;

const ageSchema = z.number().int().min(0).max(120).nullable();

export const ageCategoryTemplateSchema = z
  .object({
    code: codeSchema,
    name: z.string().trim().min(1).max(120),
    sex: z.enum(['MALE', 'FEMALE', 'MIXED']).nullable().default(null),
    minAge: ageSchema.default(null),
    maxAge: ageSchema.default(null),
  })
  .refine((c) => c.minAge === null || c.maxAge === null || c.minAge <= c.maxAge, {
    message: "L'âge minimum dépasse l'âge maximum",
    path: ['maxAge'],
  });

export const weightCategoryTemplateSchema = z.object({
  code: codeSchema,
  name: z.string().trim().min(1).max(120),
  sex: z.enum(['MALE', 'FEMALE']),
  /** Code de la catégorie d'âge à laquelle ce poids s'applique. */
  ageCategoryCode: codeSchema.nullable().default(null),
  minWeightKg: decimalKgSchema.nullable().default(null),
  maxWeightKg: decimalKgSchema.nullable().default(null),
});

/**
 * Règles de pesée. Les bornes (inclusives ou non) et les tolérances varient selon
 * les règlements : elles sont toujours explicites, sans valeur par défaut.
 */
export const weighInRulesSchema = z.object({
  /** Dépassement admis au-dessus du maximum de la catégorie (0 si aucun). */
  toleranceAboveMaxKg: decimalKgSchema,
  /** Écart admis en dessous du minimum de la catégorie (0 si aucun). */
  toleranceBelowMinKg: decimalKgSchema,
  minBoundInclusive: z.boolean(),
  maxBoundInclusive: z.boolean(),
});

export const ruleVersionConfigSchema = z
  .object({
    ageCalculationMode: z.enum(['EXACT_DATE', 'CALENDAR_YEAR']),
    pendingValidation: z.array(pendingValidationPointSchema).default([]),
    ageCategories: z.array(ageCategoryTemplateSchema).max(200).default([]),
    weightCategories: z.array(weightCategoryTemplateSchema).max(500).default([]),
    weighIn: weighInRulesSchema.nullable().default(null),
    /** Règles de combat Sanda (phase 3). */
    sanda: sandaRulesSchema.nullable().default(null),
    /** Règles de notation Taolu (phase 4). */
    taolu: taoluRulesSchema.nullable().default(null),
  })
  .superRefine((config, ctx) => {
    const ageCodes = new Set<string>();
    config.ageCategories.forEach((category, index) => {
      if (ageCodes.has(category.code)) {
        ctx.addIssue({ code: 'custom', message: `Code d'âge en double : ${category.code}`, path: ['ageCategories', index, 'code'] });
      }
      ageCodes.add(category.code);
    });
    const weightCodes = new Set<string>();
    config.weightCategories.forEach((category, index) => {
      const key = `${category.ageCategoryCode ?? ''}/${category.code}`;
      if (weightCodes.has(key)) {
        ctx.addIssue({ code: 'custom', message: `Catégorie de poids en double : ${category.code}`, path: ['weightCategories', index, 'code'] });
      }
      weightCodes.add(key);
      if (category.ageCategoryCode && !ageCodes.has(category.ageCategoryCode)) {
        ctx.addIssue({
          code: 'custom',
          message: `Catégorie d'âge inconnue : ${category.ageCategoryCode}`,
          path: ['weightCategories', index, 'ageCategoryCode'],
        });
      }
      if (
        category.minWeightKg !== null &&
        category.maxWeightKg !== null &&
        Number(category.minWeightKg) >= Number(category.maxWeightKg)
      ) {
        ctx.addIssue({ code: 'custom', message: 'Le poids minimum doit être inférieur au maximum', path: ['weightCategories', index, 'maxWeightKg'] });
      }
    });
    if (config.sanda) {
      for (const issue of sandaRulesIssues(config.sanda, ageCodes)) {
        ctx.addIssue({ code: 'custom', message: issue.message, path: ['sanda', ...issue.path] });
      }
    }
    if (config.taolu) {
      for (const issue of taoluRulesIssues(config.taolu)) {
        ctx.addIssue({ code: 'custom', message: issue.message, path: ['taolu', ...issue.path] });
      }
    }
  });

export type RuleVersionConfig = z.infer<typeof ruleVersionConfigSchema>;
export type RuleVersionConfigInput = z.input<typeof ruleVersionConfigSchema>;
export type AgeCategoryTemplate = z.infer<typeof ageCategoryTemplateSchema>;
export type WeightCategoryTemplate = z.infer<typeof weightCategoryTemplateSchema>;
export type WeighInRules = z.infer<typeof weighInRulesSchema>;

export type Discipline = 'TAOLU' | 'SANDA';

/**
 * Raisons qui empêchent de valider une version (liste vide = validable) :
 * points en attente, et éléments indispensables à la discipline.
 */
export function validationBlockers(discipline: Discipline, config: RuleVersionConfig): string[] {
  const blockers = config.pendingValidation.map((point) => `Point à valider : ${point.question}`);
  if (discipline === 'SANDA' && !config.weighIn) {
    blockers.push('Les règles de pesée (tolérance et bornes) doivent être renseignées pour le Sanda');
  }
  if (discipline === 'SANDA') blockers.push(...sandaBlockers(config.sanda));
  if (discipline === 'TAOLU') blockers.push(...taoluBlockers(config.taolu));
  return blockers;
}
