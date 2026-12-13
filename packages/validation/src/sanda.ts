import { ruleCodeSchema } from '@wcp/rules-engine';
import { z } from 'zod';
import { idSchema } from './common.js';

/** Schémas des requêtes de la phase 3 (tableaux, programme, jury, combats). */

export const cornerSchema = z.enum(['RED', 'BLUE']);

const reasonSchema = (min: number) =>
  z
    .string()
    .trim()
    .min(min, { message: `Motif obligatoire (${min} caractères au moins)` })
    .max(500);

export const generateBracketSchema = z
  .object({
    categoryId: idSchema,
    format: z.enum(['SINGLE_ELIMINATION', 'ROUND_ROBIN']),
    /** Éviter deux athlètes du même club au premier tour (élimination directe). */
    separateClubs: z.boolean().default(true),
    /** N'inscrire que les athlètes dont la pesée est conforme. */
    requireWeighIn: z.boolean().default(true),
    seeds: z
      .array(z.object({ registrationId: idSchema, seed: z.number().int().min(1).max(64) }))
      .max(64)
      .default([]),
    /** Graine imposée (rejouer un tirage). Absente : tirée au hasard par le serveur. */
    drawSeed: z.string().trim().min(8).max(100).optional(),
  })
  .superRefine((value, ctx) => {
    const ids = new Set<string>();
    const numbers = new Set<number>();
    value.seeds.forEach((s, index) => {
      if (ids.has(s.registrationId)) ctx.addIssue({ code: 'custom', message: 'Athlète en double', path: ['seeds', index] });
      if (numbers.has(s.seed)) ctx.addIssue({ code: 'custom', message: `Tête de série n° ${s.seed} en double`, path: ['seeds', index] });
      ids.add(s.registrationId);
      numbers.add(s.seed);
    });
  });
export type GenerateBracketInput = z.infer<typeof generateBracketSchema>;

export const swapBracketEntriesSchema = z
  .object({ positionA: z.number().int().min(1), positionB: z.number().int().min(1) })
  .refine((v) => v.positionA !== v.positionB, { message: 'Choisissez deux positions différentes', path: ['positionB'] });
export type SwapBracketEntriesInput = z.infer<typeof swapBracketEntriesSchema>;

export const scheduleMatchesSchema = z.object({
  matchIds: z.array(idSchema).min(1).max(500),
  /** Aire de destination (combats ajoutés à la fin), null pour retirer du programme. */
  arenaId: idSchema.nullable(),
});
export type ScheduleMatchesInput = z.infer<typeof scheduleMatchesSchema>;

export const reorderArenaSchema = z.object({ matchIds: z.array(idSchema).max(1000) });
export type ReorderArenaInput = z.infer<typeof reorderArenaSchema>;

export const officialFunctionSchema = z.enum([
  'CENTRAL_REFEREE',
  'SANDA_JUDGE',
  'TAOLU_JUDGE',
  'TAOLU_HEAD_JUDGE',
  'TABLE_SECRETARY',
  'TIMEKEEPER',
  'ARENA_MANAGER',
]);

const SEATED = new Set(['SANDA_JUDGE', 'TAOLU_JUDGE']);

export const arenaOfficialSchema = z
  .object({
    userId: idSchema,
    function: officialFunctionSchema,
    seatNumber: z.number().int().min(1).max(15).nullable().default(null),
    /** Groupe de juges Taolu (code du règlement). */
    panelGroup: ruleCodeSchema.nullable().default(null),
  })
  .superRefine((value, ctx) => {
    if (SEATED.has(value.function) && value.seatNumber === null) {
      ctx.addIssue({ code: 'custom', message: 'Indiquez le siège du juge', path: ['seatNumber'] });
    }
    if (!SEATED.has(value.function) && value.seatNumber !== null) {
      ctx.addIssue({ code: 'custom', message: 'Seuls les juges ont un siège', path: ['seatNumber'] });
    }
    if (value.function === 'TAOLU_JUDGE' && value.panelGroup === null) {
      ctx.addIssue({ code: 'custom', message: 'Indiquez le groupe de juges', path: ['panelGroup'] });
    }
    if (value.function !== 'TAOLU_JUDGE' && value.panelGroup !== null) {
      ctx.addIssue({ code: 'custom', message: 'Seuls les juges Taolu appartiennent à un groupe', path: ['panelGroup'] });
    }
  });
export type ArenaOfficialInput = z.infer<typeof arenaOfficialSchema>;

export const clockActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('START') }),
  z.object({ action: z.literal('PAUSE'), reason: z.string().trim().max(200).optional() }),
  z.object({ action: z.literal('RESUME') }),
  z.object({ action: z.literal('END_ROUND') }),
  z.object({ action: z.literal('END_REST') }),
  z.object({ action: z.literal('ADJUST'), elapsedMs: z.number().int().min(0).max(3_600_000) }),
  z.object({ action: z.literal('RESET_ROUND') }),
]);
export type ClockActionInput = z.infer<typeof clockActionSchema>;

export const recordScoreEventSchema = z.object({
  /** Identifiant unique créé par l'appareil : un renvoi ne crée pas de doublon. */
  clientEventId: idSchema,
  type: ruleCodeSchema,
  corner: cornerSchema,
  /**
   * Round affiché sur l'appareil au moment de la saisie. Une saisie qui arrive
   * après la fin de ce round (renvoi après une coupure) est refusée au lieu
   * d'être comptée dans le round suivant.
   */
  roundNumber: z.number().int().min(1).max(50).optional(),
});
export type RecordScoreEventInput = z.infer<typeof recordScoreEventSchema>;

export const reviewScoreEventSchema = z.object({
  status: z.enum(['VALIDATED', 'REJECTED', 'CANCELLED']),
  reason: z.string().trim().max(300).optional(),
});
export type ReviewScoreEventInput = z.infer<typeof reviewScoreEventSchema>;

/** Décision qui termine le combat sans passer par les points. */
export const matchDecisionSchema = z.object({
  winner: cornerSchema,
  method: z.enum(['TECHNICAL', 'ABANDON', 'DISQUALIFICATION', 'FORFEIT', 'DECISION']),
  reason: reasonSchema(3),
});
export type MatchDecisionInput = z.infer<typeof matchDecisionSchema>;

/** Validation du résultat proposé ; vainqueur et motif obligatoires si une décision est requise. */
export const validateMatchResultSchema = z.object({
  winner: cornerSchema.optional(),
  reason: z.string().trim().max(500).optional(),
});
export type ValidateMatchResultInput = z.infer<typeof validateMatchResultSchema>;

export const correctMatchResultSchema = z.object({
  winner: cornerSchema,
  method: z.enum(['POINTS', 'DECISION', 'TECHNICAL', 'ABANDON', 'DISQUALIFICATION', 'FORFEIT']),
  detail: z.string().trim().max(200).optional(),
  reason: reasonSchema(5),
});
export type CorrectMatchResultInput = z.infer<typeof correctMatchResultSchema>;

export const listMatchesQuerySchema = z.object({
  arenaId: idSchema.optional(),
  categoryId: idSchema.optional(),
  unscheduled: z.enum(['true', 'false']).optional(),
  status: z.string().max(100).optional(),
});
export type ListMatchesQuery = z.infer<typeof listMatchesQuerySchema>;
