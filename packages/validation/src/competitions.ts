import { decimalKgSchema, ruleVersionConfigSchema } from '@wcp/rules-engine';
import { z } from 'zod';
import { idSchema, nullableText, optionalText, paginationSchema } from './common.js';

/** Date civile AAAA-MM-JJ (sans heure). */
export const dateOnlySchema = z
  .string({ message: 'Date requise' })
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Date attendue au format AAAA-MM-JJ' })
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, { message: 'Date inexistante' });

const optionalDateOnly = z.preprocess(
  (value) => (value === '' ? null : value),
  dateOnlySchema.nullable().optional(),
);

/** Code pays ISO 3166-1 alpha-3 (FRA, CHN...). */
export const countryCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, { message: 'Code pays sur 3 lettres (ex. FRA)' });

export const disciplineSchema = z.enum(['TAOLU', 'SANDA']);
export const sexSchema = z.enum(['MALE', 'FEMALE']);
export const categorySexSchema = z.enum(['MALE', 'FEMALE', 'MIXED']);

const optionalId = z.preprocess((value) => (value === '' ? null : value), idSchema.nullable().optional());

// ---------------------------------------------------------------------------
// Compétitions
// ---------------------------------------------------------------------------

const competitionFields = {
  name: z.string().trim().min(3, { message: 'Nom requis (3 caractères minimum)' }).max(200),
  organizerName: z.string().trim().min(1, { message: 'Organisateur requis' }).max(200),
  federationId: optionalId,
  country: countryCodeSchema,
  city: z.string().trim().min(1, { message: 'Ville requise' }).max(120),
  address: nullableText(300),
  startDate: dateOnlySchema,
  endDate: dateOnlySchema,
  ageReferenceDate: dateOnlySchema,
  disciplines: z.array(disciplineSchema).min(1, { message: 'Choisissez au moins une discipline' }).max(2),
  taoluRuleVersionId: optionalId,
  sandaRuleVersionId: optionalId,
};

export const createCompetitionSchema = z
  .object(competitionFields)
  .refine((c) => c.endDate >= c.startDate, { message: 'La date de fin précède la date de début', path: ['endDate'] });

export type CreateCompetitionInput = z.infer<typeof createCompetitionSchema>;

export const updateCompetitionSchema = z
  .object(competitionFields)
  .partial()
  .refine((c) => !c.startDate || !c.endDate || c.endDate >= c.startDate, {
    message: 'La date de fin précède la date de début',
    path: ['endDate'],
  });

export type UpdateCompetitionInput = z.infer<typeof updateCompetitionSchema>;

export const duplicateCompetitionSchema = z
  .object({
    name: competitionFields.name,
    startDate: dateOnlySchema,
    endDate: dateOnlySchema,
    ageReferenceDate: dateOnlySchema,
  })
  .refine((c) => c.endDate >= c.startDate, { message: 'La date de fin précède la date de début', path: ['endDate'] });

export type DuplicateCompetitionInput = z.infer<typeof duplicateCompetitionSchema>;

export const competitionStatusSchema = z.enum([
  'PREPARATION',
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'IN_PROGRESS',
  'FINISHED',
  'ARCHIVED',
]);

export const changeCompetitionStatusSchema = z.object({ status: competitionStatusSchema });
export type ChangeCompetitionStatusInput = z.infer<typeof changeCompetitionStatusSchema>;

export const listCompetitionsQuerySchema = paginationSchema.extend({
  search: optionalText(100),
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});
export type ListCompetitionsQuery = z.infer<typeof listCompetitionsQuerySchema>;

// ---------------------------------------------------------------------------
// Aires
// ---------------------------------------------------------------------------

export const arenaSchema = z.object({
  number: z.coerce.number().int().min(1).max(99),
  name: z.string().trim().min(1, { message: 'Nom requis' }).max(80),
  color: z.preprocess(
    (value) => (value === '' ? null : value),
    z.string().regex(/^#[0-9a-fA-F]{6}$/, { message: 'Couleur au format #RRGGBB' }).nullable().optional(),
  ),
  status: z.enum(['ACTIVE', 'PAUSED', 'CLOSED']).optional(),
});
export type ArenaInput = z.infer<typeof arenaSchema>;
export const updateArenaSchema = arenaSchema.partial();
export type UpdateArenaInput = z.infer<typeof updateArenaSchema>;

// ---------------------------------------------------------------------------
// Règlements
// ---------------------------------------------------------------------------

export const createRuleSetSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9_-]{1,59}$/, { message: 'Code en majuscules, chiffres, - et _ (2 à 60 caractères)' }),
  name: z.string().trim().min(3).max(200),
  description: nullableText(2000),
  discipline: disciplineSchema,
  scope: z.enum(['IWUF', 'FEDERAL', 'NATIONAL', 'REGIONAL', 'COMPETITION']),
  federationId: optionalId,
});
export type CreateRuleSetInput = z.infer<typeof createRuleSetSchema>;

const ruleVersionFields = {
  version: z.string().trim().min(1, { message: 'Numéro de version requis' }).max(40),
  sourceTitle: z.string().trim().min(3, { message: 'Titre du texte officiel requis' }).max(300),
  sourceEdition: nullableText(100),
  sourceReference: nullableText(500),
  effectiveFrom: optionalDateOnly,
  notes: nullableText(5000),
  config: ruleVersionConfigSchema,
};

export const createRuleVersionSchema = z.object(ruleVersionFields);
export type CreateRuleVersionInput = z.infer<typeof createRuleVersionSchema>;
export const updateRuleVersionSchema = z.object(ruleVersionFields).partial();
export type UpdateRuleVersionInput = z.infer<typeof updateRuleVersionSchema>;

// ---------------------------------------------------------------------------
// Catégories de la compétition
// ---------------------------------------------------------------------------

const categoryCode = z
  .string()
  .trim()
  .min(1, { message: 'Code requis' })
  .max(40)
  .regex(/^[A-Za-z0-9._+-]+$/, { message: 'Code : lettres, chiffres, . _ + - (sans espace)' });

const optionalAge = z.preprocess(
  (value) => (value === '' || value === undefined ? null : value),
  z.coerce.number().int().min(0).max(120).nullable(),
);

export const ageCategorySchema = z
  .object({
    code: categoryCode,
    name: z.string().trim().min(1).max(120),
    discipline: disciplineSchema.nullable().optional(),
    sex: z.preprocess((v) => (v === '' ? null : v), categorySexSchema.nullable().optional()),
    minAge: optionalAge,
    maxAge: optionalAge,
    sortOrder: z.coerce.number().int().min(0).max(10_000).optional(),
  })
  .refine((c) => c.minAge === null || c.maxAge === null || c.minAge <= c.maxAge, {
    message: "L'âge minimum dépasse l'âge maximum",
    path: ['maxAge'],
  });
export type AgeCategoryInput = z.infer<typeof ageCategorySchema>;

const optionalKg = z.preprocess(
  (value) => (value === '' || value === undefined ? null : value),
  decimalKgSchema.nullable(),
);

export const weightCategorySchema = z
  .object({
    code: categoryCode,
    name: z.string().trim().min(1).max(120),
    sex: sexSchema,
    ageCategoryId: optionalId,
    minWeightKg: optionalKg,
    maxWeightKg: optionalKg,
    isFederalException: z.boolean().optional(),
    notes: nullableText(500),
    sortOrder: z.coerce.number().int().min(0).max(10_000).optional(),
  })
  .refine((c) => c.minWeightKg === null || c.maxWeightKg === null || Number(c.minWeightKg) < Number(c.maxWeightKg), {
    message: 'Le poids minimum doit être inférieur au maximum',
    path: ['maxWeightKg'],
  });
export type WeightCategoryInput = z.infer<typeof weightCategorySchema>;

export const categorySchema = z
  .object({
    discipline: disciplineSchema,
    code: categoryCode,
    name: z.string().trim().min(1).max(200),
    sex: categorySexSchema,
    ageCategoryId: optionalId,
    weightCategoryId: optionalId,
    taoluEvent: nullableText(80),
    weapon: nullableText(80),
    level: nullableText(80),
    technicalCategory: nullableText(80),
    bracketFormat: z.preprocess(
      (v) => (v === '' ? null : v),
      z.enum(['SINGLE_ELIMINATION', 'ROUND_ROBIN', 'QUALIFICATION', 'COMBINED']).nullable().optional(),
    ),
    sortOrder: z.coerce.number().int().min(0).max(10_000).optional(),
  })
  .refine((c) => c.discipline !== 'SANDA' || !!c.weightCategoryId, {
    message: 'Une catégorie Sanda doit avoir une catégorie de poids',
    path: ['weightCategoryId'],
  })
  .refine((c) => c.discipline !== 'TAOLU' || !!c.taoluEvent, {
    message: 'Indiquez l’épreuve Taolu (ex. Changquan)',
    path: ['taoluEvent'],
  });
export type CategoryInput = z.infer<typeof categorySchema>;

/** Copie dans la compétition des catégories d'âge et de poids d'une version de règlement. */
export const importCategoriesFromRulesSchema = z.object({ discipline: disciplineSchema });
export type ImportCategoriesFromRulesInput = z.infer<typeof importCategoriesFromRulesSchema>;

/** Génère les catégories Sanda (âge × poids) à partir des catégories de poids. */
export const generateSandaCategoriesSchema = z.object({
  weightCategoryIds: z.array(idSchema).min(1).max(500),
});
export type GenerateSandaCategoriesInput = z.infer<typeof generateSandaCategoriesSchema>;
