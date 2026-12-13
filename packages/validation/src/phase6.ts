import { z } from 'zod';
import { idSchema } from './common.js';

// -----------------------------------------------------------------------------
// Phase 6 : planning des aires et écrans publics
// -----------------------------------------------------------------------------

/**
 * Estimations de durée saisies par l'organisation. Ce ne sont pas des règles
 * IWUF : aucune valeur par défaut, l'organisateur les renseigne.
 */
export const planningSettingsSchema = z.object({
  sandaChangeoverSec: z.coerce.number().int().min(0).max(3600),
  taoluPerformanceSec: z.coerce.number().int().min(30).max(3600),
  delayThresholdMin: z.coerce.number().int().min(1).max(120),
});
export type PlanningSettingsInput = z.infer<typeof planningSettingsSchema>;

/** Heure de début prévue d'une aire ; null pour l'effacer. */
export const arenaPlannedStartSchema = z.object({
  plannedStartAt: z.iso.datetime({ offset: true }).nullable(),
});
export type ArenaPlannedStartInput = z.infer<typeof arenaPlannedStartSchema>;

/**
 * Calcul des horaires prévus des éléments qui n'ont pas commencé.
 * - PLANNED_START : à partir de l'heure de début prévue de chaque aire ;
 * - CURRENT_PROGRESS : à partir de l'avancement réel (recalage après un retard).
 */
export const applySchedulesSchema = z.object({
  mode: z.enum(['PLANNED_START', 'CURRENT_PROGRESS']),
  /** Aires concernées ; toutes les aires si absent. */
  arenaIds: z.array(idSchema).max(99).optional(),
});
export type ApplySchedulesInput = z.infer<typeof applySchedulesSchema>;

export const DISPLAY_MODES = ['SANDA', 'TAOLU', 'GENERAL'] as const;
export const DISPLAY_GENERAL_PAGES = ['ARENAS', 'RESULTS', 'PODIUMS', 'MEDALS'] as const;

/** Réglages d'affichage (présentation) ; les valeurs absentes gardent la valeur actuelle. */
export const displayConfigSchema = z.object({
  showClubs: z.boolean(),
  showCountry: z.boolean(),
  showLiveSheets: z.boolean(),
  showScoresBeforeValidation: z.boolean(),
  showRanking: z.boolean(),
  publishedOnly: z.boolean(),
  generalPages: z
    .array(z.enum(DISPLAY_GENERAL_PAGES))
    .min(1, { message: 'Choisissez au moins une page' })
    .max(DISPLAY_GENERAL_PAGES.length)
    .refine((pages) => new Set(pages).size === pages.length, { message: 'Page en double' }),
  rotateSeconds: z.coerce.number().int().min(5).max(600),
  theme: z.enum(['DARK', 'LIGHT']),
});
export type DisplayConfigInput = z.infer<typeof displayConfigSchema>;

const displayName = z.string().trim().min(1, { message: 'Nom requis' }).max(120);

export const createDisplaySchema = z
  .object({
    name: displayName,
    mode: z.enum(DISPLAY_MODES),
    arenaId: idSchema.nullable().optional(),
    config: displayConfigSchema.partial().optional(),
  })
  .refine((v) => v.mode === 'GENERAL' || !!v.arenaId, { message: 'Choisissez l’aire de cet écran', path: ['arenaId'] })
  .refine((v) => v.mode !== 'GENERAL' || !v.arenaId, { message: 'L’écran général montre toutes les aires', path: ['arenaId'] });
export type CreateDisplayInput = z.infer<typeof createDisplaySchema>;

export const updateDisplaySchema = z.object({
  name: displayName.optional(),
  mode: z.enum(DISPLAY_MODES).optional(),
  arenaId: idSchema.nullable().optional(),
  config: displayConfigSchema.partial().optional(),
  isActive: z.boolean().optional(),
});
export type UpdateDisplayInput = z.infer<typeof updateDisplaySchema>;

/** Jeton d'écran public (base64url, 43 caractères pour 32 octets). */
export const displayTokenSchema = z
  .string()
  .trim()
  .min(20, { message: 'Lien d’écran invalide' })
  .max(200, { message: 'Lien d’écran invalide' })
  .regex(/^[A-Za-z0-9_-]+$/, { message: 'Lien d’écran invalide' });
