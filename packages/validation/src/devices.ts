import { z } from 'zod';
import { idSchema, optionalText } from './common.js';
import { recordScoreEventSchema } from './sanda.js';
import { headDeductionSchema, submitJudgeScoreSchema } from './taolu.js';

// -----------------------------------------------------------------------------
// Appareils et appairage (phase 5)
// -----------------------------------------------------------------------------

export const DEVICE_PLATFORMS = ['ANDROID', 'IOS', 'WINDOWS', 'MACOS', 'LINUX', 'WEB', 'OTHER'] as const;
export const DEVICE_KINDS = ['MOBILE', 'TABLET', 'ARENA_COMPUTER', 'PUBLIC_DISPLAY'] as const;

/** Secret aléatoire (jeton d'appairage, secret d'appareil) : base64url. */
export const secretTokenSchema = z
  .string()
  .trim()
  .min(20, { message: 'Jeton invalide' })
  .max(200, { message: 'Jeton invalide' })
  .regex(/^[A-Za-z0-9_-]+$/, { message: 'Jeton invalide' });

export const createPairingSessionSchema = z
  .object({
    competitionId: idSchema.optional(),
    arenaId: idSchema.optional(),
    /** Nombre d'appareils qui peuvent utiliser ce QR code. */
    maxUses: z.coerce.number().int().min(1).max(50),
    /** Durée de validité du QR code, en minutes. */
    validityMinutes: z.coerce.number().int().min(1).max(240),
  })
  .refine((v) => !v.arenaId || v.competitionId, { message: 'Choisissez la compétition de l’aire', path: ['competitionId'] });
export type CreatePairingSessionInput = z.infer<typeof createPairingSessionSchema>;

const deviceIdentitySchema = z.object({
  name: z.string().trim().min(1, { message: 'Nom de l’appareil requis' }).max(120),
  platform: z.enum(DEVICE_PLATFORMS),
  kind: z.enum(DEVICE_KINDS),
  appVersion: optionalText(40),
});

/** Appairage par QR code : l'appareil est autorisé directement. */
export const pairDeviceSchema = deviceIdentitySchema.extend({ pairingToken: secretTokenSchema });
export type PairDeviceInput = z.infer<typeof pairDeviceSchema>;

/** Enregistrement sans QR code : l'appareil attend l'autorisation d'un administrateur. */
export const registerDeviceSchema = deviceIdentitySchema;
export type RegisterDeviceInput = z.infer<typeof registerDeviceSchema>;

// -----------------------------------------------------------------------------
// Synchronisation des saisies faites sur un appareil
// -----------------------------------------------------------------------------

const syncBase = {
  clientEventId: idSchema,
  competitionId: idSchema,
  /** Heure de la saisie sur l'appareil (information, jamais utilisée comme heure officielle). */
  clientCreatedAt: z.iso.datetime({ offset: true }),
};

export const syncEventSchema = z.discriminatedUnion('kind', [
  z.object({
    ...syncBase,
    kind: z.literal('sanda.event'),
    matchId: idSchema,
    payload: recordScoreEventSchema.omit({ clientEventId: true }),
  }),
  z.object({
    ...syncBase,
    kind: z.literal('taolu.score'),
    performanceId: idSchema,
    payload: submitJudgeScoreSchema.omit({ clientEventId: true }),
  }),
  z.object({
    ...syncBase,
    kind: z.literal('taolu.deduction'),
    performanceId: idSchema,
    payload: headDeductionSchema.omit({ clientEventId: true }),
  }),
]);
export type SyncEventInput = z.infer<typeof syncEventSchema>;

export const syncBatchSchema = z.object({
  events: z.array(syncEventSchema).min(1).max(100),
});
export type SyncBatchInput = z.infer<typeof syncBatchSchema>;
