import { z } from 'zod';

/**
 * En-tête commun à toute version de règlement.
 *
 * Le contenu réglementaire détaillé (catégories, durées, points, formules...)
 * sera décrit par discipline dans les phases 2 à 4. Ce schéma pose les
 * principes qui ne changeront pas :
 *  - une version est identifiée et datée ;
 *  - elle référence le texte officiel dont elle est issue ;
 *  - elle liste explicitement les points restant à valider par l'organisateur ;
 *  - une version validée devient immuable (contrôlé par le serveur et la base).
 */
export const ruleSourceSchema = z.object({
  /** Exemple : « Règlement IWUF Taolu », « Règlement fédéral FFKDA 2026 ». */
  title: z.string().min(1),
  /** Édition ou date du texte officiel, telle qu'indiquée par l'organisateur. */
  edition: z.string().min(1),
  /** Référence libre : URL locale, nom de fichier PDF fourni, article. */
  reference: z.string().optional(),
});

export const pendingValidationPointSchema = z.object({
  key: z.string().min(1),
  /** Ce qui doit être confirmé par l'organisateur à partir du texte officiel. */
  question: z.string().min(1),
  /** Valeur actuellement paramétrée, provisoire tant que non validée. */
  currentValue: z.unknown().optional(),
});

export const ruleVersionHeaderSchema = z.object({
  discipline: z.enum(['TAOLU', 'SANDA']),
  source: ruleSourceSchema,
  ageCalculationMode: z.enum(['EXACT_DATE', 'CALENDAR_YEAR']),
  pendingValidation: z.array(pendingValidationPointSchema).default([]),
});

export type RuleVersionHeader = z.infer<typeof ruleVersionHeaderSchema>;
export type PendingValidationPoint = z.infer<typeof pendingValidationPointSchema>;

/** Une version ne peut être validée que si plus aucun point n'est en attente. */
export function canBeValidated(header: RuleVersionHeader): { ok: boolean; blocking: string[] } {
  const blocking = header.pendingValidation.map((point) => point.key);
  return { ok: blocking.length === 0, blocking };
}
