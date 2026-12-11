import { toScaled } from './rounding.js';
import type { WeighInRules } from './config.js';

/**
 * Contrôles d'éligibilité utilisés à l'inscription et à la pesée. Ils ne
 * contiennent aucune valeur réglementaire : bornes et tolérances viennent de
 * la version de règlement de la compétition.
 */

export type AthleteSex = 'MALE' | 'FEMALE';
export type CategorySex = 'MALE' | 'FEMALE' | 'MIXED';

export function sexAccepts(categorySex: CategorySex | null | undefined, athleteSex: AthleteSex): boolean {
  return !categorySex || categorySex === 'MIXED' || categorySex === athleteSex;
}

export interface AgeBounds {
  minAge: number | null;
  maxAge: number | null;
}

/** Les bornes d'âge sont inclusives : « 12 à 14 ans » accepte 12, 13 et 14. */
export function ageAccepts(bounds: AgeBounds, age: number): boolean {
  if (bounds.minAge !== null && age < bounds.minAge) return false;
  if (bounds.maxAge !== null && age > bounds.maxAge) return false;
  return true;
}

export interface WeightBounds {
  minWeightKg: string | number | null;
  maxWeightKg: string | number | null;
}

export type WeightCheck =
  | { compliant: true }
  | { compliant: false; reason: 'TOO_LIGHT' | 'TOO_HEAVY'; limitKg: string };

/**
 * Pesée : compare le poids mesuré aux bornes de la catégorie, avec la
 * tolérance et l'inclusivité des bornes définies par le règlement. Calcul en
 * décimal exact (pas d'erreur d'arrondi binaire).
 */
export function checkWeight(measuredKg: string | number, bounds: WeightBounds, rules: WeighInRules): WeightCheck {
  const measured = toScaled(measuredKg);

  if (bounds.minWeightKg !== null) {
    const min = toScaled(bounds.minWeightKg) - toScaled(rules.toleranceBelowMinKg);
    const ok = rules.minBoundInclusive ? measured >= min : measured > min;
    if (!ok) return { compliant: false, reason: 'TOO_LIGHT', limitKg: String(bounds.minWeightKg) };
  }
  if (bounds.maxWeightKg !== null) {
    const max = toScaled(bounds.maxWeightKg) + toScaled(rules.toleranceAboveMaxKg);
    const ok = rules.maxBoundInclusive ? measured <= max : measured < max;
    if (!ok) return { compliant: false, reason: 'TOO_HEAVY', limitKg: String(bounds.maxWeightKg) };
  }
  return { compliant: true };
}
