import { z } from 'zod';

// Messages d'erreur par défaut en français (ceux qui n'ont pas de message dédié).
z.config(z.locales.fr());

export const idSchema = z.uuid({ message: 'Identifiant invalide' });

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export type PaginationInput = z.infer<typeof paginationSchema>;

/** Chaîne optionnelle : '' devient undefined (formulaires HTML). */
export const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(max).optional(),
  );

/**
 * Texte facultatif d'une colonne qui peut être vidée : '' devient null
 * (effacement en modification), absent reste undefined (inchangé).
 */
export const nullableText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.string().trim().max(max).nullable().optional(),
  );
