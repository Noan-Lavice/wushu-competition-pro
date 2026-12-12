import { ruleCodeSchema } from '@wcp/rules-engine';
import { z } from 'zod';
import { idSchema } from './common.js';

/** Schémas des requêtes de la phase 4 (Taolu, classements). */

const reasonSchema = (min: number) =>
  z
    .string()
    .trim()
    .min(min, { message: `Motif obligatoire (${min} caractères au moins)` })
    .max(500);

/** Ordre de passage d'une catégorie : tirage au sort, ordre des dossards ou ordre saisi. */
export const startOrderSchema = z
  .object({
    method: z.enum(['DRAW', 'BIB', 'MANUAL']),
    /** Graine imposée (rejouer un tirage). Absente : tirée au hasard par le serveur. */
    seed: z.string().trim().min(8).max(64).optional(),
    /** Ordre complet des inscriptions (méthode MANUAL). */
    registrationIds: z.array(idSchema).max(500).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.method === 'MANUAL' && !value.registrationIds?.length) {
      ctx.addIssue({ code: 'custom', message: 'Indiquez l’ordre de passage', path: ['registrationIds'] });
    }
    if (value.method !== 'MANUAL' && value.registrationIds) {
      ctx.addIssue({ code: 'custom', message: 'Sans objet pour cette méthode', path: ['registrationIds'] });
    }
    if (value.method !== 'DRAW' && value.seed) {
      ctx.addIssue({ code: 'custom', message: 'La graine ne sert qu’au tirage au sort', path: ['seed'] });
    }
    if (value.registrationIds && new Set(value.registrationIds).size !== value.registrationIds.length) {
      ctx.addIssue({ code: 'custom', message: 'Athlète en double', path: ['registrationIds'] });
    }
  });
export type StartOrderInput = z.infer<typeof startOrderSchema>;

export const schedulePerformancesSchema = z.object({
  performanceIds: z.array(idSchema).min(1).max(500),
  /** Aire de destination (passages ajoutés à la fin), null pour retirer du programme. */
  arenaId: idSchema.nullable(),
});
export type SchedulePerformancesInput = z.infer<typeof schedulePerformancesSchema>;

export const reorderPerformancesSchema = z.object({ performanceIds: z.array(idSchema).max(2000) });
export type ReorderPerformancesInput = z.infer<typeof reorderPerformancesSchema>;

export const performanceControlSchema = z.discriminatedUnion('action', [
  /** Appeler l'athlète sur l'aire. */
  z.object({ action: z.literal('CALL') }),
  /** Début du passage (le jury est recopié). */
  z.object({ action: z.literal('START') }),
  /** Fin du passage : les juges terminent leur saisie. */
  z.object({ action: z.literal('FINISH') }),
  /** Annuler un début de passage lancé par erreur (aucune note saisie). */
  z.object({ action: z.literal('CANCEL_START'), reason: reasonSchema(3) }),
  /** Athlète absent : non partant. */
  z.object({ action: z.literal('ABSENT'), reason: reasonSchema(3) }),
  /** Remettre au programme un athlète déclaré absent par erreur. */
  z.object({ action: z.literal('RESTORE'), reason: reasonSchema(3) }),
]);
export type PerformanceControlInput = z.infer<typeof performanceControlSchema>;

const scoreText = z.string().trim().max(10);

/** Note d'un juge : selon le règlement, une note, des composantes ou une liste de déductions. */
export const submitJudgeScoreSchema = z.object({
  /** Identifiant unique créé par l'appareil : un renvoi ne crée pas de doublon. */
  clientEventId: idSchema,
  score: scoreText.optional(),
  components: z.record(ruleCodeSchema, scoreText).optional(),
  deductions: z.array(ruleCodeSchema).max(100).optional(),
});
export type SubmitJudgeScoreInput = z.infer<typeof submitJudgeScoreSchema>;

export const rejectJudgeScoreSchema = z.object({ reason: reasonSchema(3) });
export type RejectJudgeScoreInput = z.infer<typeof rejectJudgeScoreSchema>;

export const headDeductionSchema = z.object({ clientEventId: idSchema, code: ruleCodeSchema });
export type HeadDeductionInput = z.infer<typeof headDeductionSchema>;

export const validatePerformanceSchema = z.object({ reason: z.string().trim().max(500).optional() });
export type ValidatePerformanceInput = z.infer<typeof validatePerformanceSchema>;

export const reopenPerformanceSchema = z.object({ reason: reasonSchema(5) });
export type ReopenPerformanceInput = z.infer<typeof reopenPerformanceSchema>;

/** Publication du classement d'une catégorie ; `decisions` tranche les égalités qui l'exigent. */
export const publishRankingSchema = z.object({
  decisions: z.array(z.array(idSchema).min(2).max(50)).max(20).default([]),
  reason: z.string().trim().max(500).optional(),
});
export type PublishRankingInput = z.infer<typeof publishRankingSchema>;

export const rankingsQuerySchema = z.object({
  discipline: z.enum(['TAOLU', 'SANDA']).optional(),
  sex: z.enum(['MALE', 'FEMALE', 'MIXED']).optional(),
});
export type RankingsQuery = z.infer<typeof rankingsQuerySchema>;
