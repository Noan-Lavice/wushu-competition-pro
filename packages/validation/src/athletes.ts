import { decimalKgSchema } from '@wcp/rules-engine';
import { z } from 'zod';
import { idSchema, nullableText, optionalText, paginationSchema } from './common.js';
import { countryCodeSchema, dateOnlySchema, disciplineSchema, sexSchema } from './competitions.js';

const optionalId = z.preprocess((value) => (value === '' ? null : value), idSchema.nullable().optional());
const optionalCountry = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  countryCodeSchema.nullable().optional(),
);
const optionalEmail = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z.email({ message: 'Adresse e-mail invalide' }).max(200).nullable().optional(),
);

// ---------------------------------------------------------------------------
// Fédérations et clubs
// ---------------------------------------------------------------------------

export const federationSchema = z.object({
  name: z.string().trim().min(2, { message: 'Nom requis' }).max(200),
  shortName: nullableText(40),
  code: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.string().trim().toUpperCase().max(20).nullable().optional(),
  ),
  country: optionalCountry,
});
export type FederationInput = z.infer<typeof federationSchema>;

export const clubSchema = z.object({
  name: z.string().trim().min(2, { message: 'Nom du club requis' }).max(200),
  shortName: nullableText(40),
  federationId: optionalId,
  country: optionalCountry,
  city: nullableText(120),
  contactName: nullableText(120),
  contactEmail: optionalEmail,
  contactPhone: nullableText(40),
});
export type ClubInput = z.infer<typeof clubSchema>;
export const updateClubSchema = clubSchema.partial();
export type UpdateClubInput = z.infer<typeof updateClubSchema>;

export const listClubsQuerySchema = paginationSchema.extend({ search: optionalText(100) });
export type ListClubsQuery = z.infer<typeof listClubsQuerySchema>;

// ---------------------------------------------------------------------------
// Athlètes
// ---------------------------------------------------------------------------

const personName = (label: string) =>
  z.string().trim().min(1, { message: `${label} requis` }).max(100);

export const athleteSchema = z.object({
  firstName: personName('Prénom'),
  lastName: personName('Nom'),
  birthDate: dateOnlySchema.refine((value) => value <= new Date().toISOString().slice(0, 10), {
    message: 'La date de naissance est dans le futur',
  }),
  sex: sexSchema,
  nationality: optionalCountry,
  country: optionalCountry,
  clubId: optionalId,
  federationId: optionalId,
  licenseNumber: nullableText(60),
  level: nullableText(80),
  administrativeStatus: z.enum(['INCOMPLETE', 'COMPLETE', 'VERIFIED']).optional(),
  notes: nullableText(2000),
});
export type AthleteInput = z.infer<typeof athleteSchema>;
export const updateAthleteSchema = athleteSchema.partial();
export type UpdateAthleteInput = z.infer<typeof updateAthleteSchema>;

export const listAthletesQuerySchema = paginationSchema.extend({
  search: optionalText(100),
  clubId: idSchema.optional(),
});
export type ListAthletesQuery = z.infer<typeof listAthletesQuerySchema>;

// ---------------------------------------------------------------------------
// Inscriptions
// ---------------------------------------------------------------------------

const optionalKg = z.preprocess(
  (value) => (value === '' || value === undefined ? null : value),
  decimalKgSchema.nullable().optional(),
);

export const createRegistrationSchema = z.object({
  athleteId: idSchema,
  categoryId: idSchema,
  declaredWeightKg: optionalKg,
  feeAmountCents: z.preprocess(
    (value) => (value === '' ? null : value),
    z.coerce.number().int().min(0).max(10_000_000).nullable().optional(),
  ),
  notes: nullableText(2000),
});
export type CreateRegistrationInput = z.infer<typeof createRegistrationSchema>;

export const updateRegistrationSchema = z.object({
  categoryId: idSchema.optional(),
  declaredWeightKg: optionalKg,
  feeAmountCents: z.preprocess(
    (value) => (value === '' ? null : value),
    z.coerce.number().int().min(0).max(10_000_000).nullable().optional(),
  ),
  paymentStatus: z.enum(['NOT_REQUIRED', 'DUE', 'PAID', 'WAIVED', 'REFUNDED']).optional(),
  administrativeStatus: z.enum(['INCOMPLETE', 'COMPLETE', 'VERIFIED']).optional(),
  notes: nullableText(2000),
});
export type UpdateRegistrationInput = z.infer<typeof updateRegistrationSchema>;

export const registrationDecisionSchema = z.object({ reason: optionalText(500) });
export type RegistrationDecisionInput = z.infer<typeof registrationDecisionSchema>;

export const listRegistrationsQuerySchema = paginationSchema.extend({
  search: optionalText(100),
  status: z.enum(['PENDING', 'VALIDATED', 'REJECTED', 'CANCELLED']).optional(),
  discipline: disciplineSchema.optional(),
  categoryId: idSchema.optional(),
  clubId: idSchema.optional(),
  weighInStatus: z.enum(['NOT_REQUIRED', 'PENDING', 'PASSED', 'FAILED']).optional(),
});
export type ListRegistrationsQuery = z.infer<typeof listRegistrationsQuerySchema>;

// ---------------------------------------------------------------------------
// Pesées
// ---------------------------------------------------------------------------

export const recordWeighInSchema = z.object({
  registrationId: idSchema,
  measuredWeightKg: decimalKgSchema.refine((value) => Number(value) > 0, { message: 'Poids invalide' }),
  notes: optionalText(500),
});
export type RecordWeighInInput = z.infer<typeof recordWeighInSchema>;

export const listWeighInsQuerySchema = paginationSchema.extend({
  categoryId: idSchema.optional(),
  registrationId: idSchema.optional(),
});
export type ListWeighInsQuery = z.infer<typeof listWeighInsQuerySchema>;
