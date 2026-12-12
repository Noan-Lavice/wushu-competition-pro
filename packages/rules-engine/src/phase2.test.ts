import { describe, expect, it } from 'vitest';
import { ruleVersionConfigSchema, validationBlockers, type WeighInRules } from './config.js';
import { ageAccepts, checkWeight, sexAccepts } from './eligibility.js';

/** Valeurs de test arbitraires : elles ne représentent aucun règlement réel. */
const RULES: WeighInRules = {
  toleranceAboveMaxKg: '0',
  toleranceBelowMinKg: '0',
  minBoundInclusive: false,
  maxBoundInclusive: true,
};

describe('configuration de règlement', () => {
  it('accepte une configuration complète et normalise les poids', () => {
    const config = ruleVersionConfigSchema.parse({
      ageCalculationMode: 'EXACT_DATE',
      ageCategories: [{ code: 'A', name: 'Catégorie A', minAge: 10, maxAge: 12 }],
      weightCategories: [{ code: 'W1', name: 'Poids 1', sex: 'MALE', ageCategoryCode: 'A', minWeightKg: '40,5', maxWeightKg: 45 }],
      weighIn: { toleranceAboveMaxKg: '0,2', toleranceBelowMinKg: 0, minBoundInclusive: false, maxBoundInclusive: true },
    });
    expect(config.weightCategories[0]?.minWeightKg).toBe('40.5');
    expect(config.weightCategories[0]?.maxWeightKg).toBe('45');
    expect(config.weighIn?.toleranceAboveMaxKg).toBe('0.2');
    expect(config.pendingValidation).toEqual([]);
  });

  it('refuse les codes en double, une catégorie d’âge inconnue et des bornes inversées', () => {
    const result = ruleVersionConfigSchema.safeParse({
      ageCalculationMode: 'CALENDAR_YEAR',
      ageCategories: [
        { code: 'A', name: 'A', minAge: 14, maxAge: 12 },
        { code: 'A', name: 'A bis' },
      ],
      weightCategories: [{ code: 'W', name: 'W', sex: 'FEMALE', ageCategoryCode: 'Z', minWeightKg: 50, maxWeightKg: 48 }],
    });
    expect(result.success).toBe(false);
    const messages = result.error!.issues.map((i) => i.message);
    expect(messages).toContain("L'âge minimum dépasse l'âge maximum");
    expect(messages).toContain("Code d'âge en double : A");
    expect(messages).toContain("Catégorie d'âge inconnue : Z");
    expect(messages).toContain('Le poids minimum doit être inférieur au maximum');
  });

  it('bloque la validation tant que des points sont en attente', () => {
    const config = ruleVersionConfigSchema.parse({
      ageCalculationMode: 'EXACT_DATE',
      pendingValidation: [{ key: 'age', question: "Date de référence de l'âge ?" }],
    });
    expect(validationBlockers('TAOLU', config)).toEqual([
      "Point à valider : Date de référence de l'âge ?",
      'Les règles de notation Taolu (jury, notes, calcul) doivent être renseignées',
    ]);
  });

  it('exige les règles de pesée pour le Sanda, pas pour le Taolu', () => {
    const config = ruleVersionConfigSchema.parse({ ageCalculationMode: 'EXACT_DATE' });
    expect(validationBlockers('TAOLU', config)).not.toContain('Les règles de pesée (tolérance et bornes) doivent être renseignées pour le Sanda');
    expect(validationBlockers('SANDA', config)).toContain('Les règles de pesée (tolérance et bornes) doivent être renseignées pour le Sanda');
  });
});

describe('éligibilité', () => {
  it('contrôle le sexe', () => {
    expect(sexAccepts('MIXED', 'FEMALE')).toBe(true);
    expect(sexAccepts(null, 'MALE')).toBe(true);
    expect(sexAccepts('MALE', 'FEMALE')).toBe(false);
  });

  it('contrôle l’âge avec des bornes inclusives', () => {
    expect(ageAccepts({ minAge: 12, maxAge: 14 }, 12)).toBe(true);
    expect(ageAccepts({ minAge: 12, maxAge: 14 }, 14)).toBe(true);
    expect(ageAccepts({ minAge: 12, maxAge: 14 }, 15)).toBe(false);
    expect(ageAccepts({ minAge: 18, maxAge: null }, 40)).toBe(true);
  });
});

describe('pesée', () => {
  const bounds = { minWeightKg: '56', maxWeightKg: '60' };

  it('applique l’inclusivité des bornes définie par le règlement', () => {
    expect(checkWeight('60', bounds, RULES)).toEqual({ compliant: true });
    expect(checkWeight('56', bounds, RULES)).toEqual({ compliant: false, reason: 'TOO_LIGHT', limitKg: '56' });
    expect(checkWeight('56', bounds, { ...RULES, minBoundInclusive: true })).toEqual({ compliant: true });
    expect(checkWeight('60', bounds, { ...RULES, maxBoundInclusive: false })).toMatchObject({ compliant: false, reason: 'TOO_HEAVY' });
  });

  it('applique les tolérances en décimal exact', () => {
    const rules = { ...RULES, toleranceAboveMaxKg: '0.1' };
    // 60 + 0,1 = 60,1 exactement (en flottant binaire : 60.099999…)
    expect(checkWeight('60.1', bounds, rules)).toEqual({ compliant: true });
    expect(checkWeight('60.11', bounds, rules)).toMatchObject({ compliant: false, reason: 'TOO_HEAVY' });
    expect(checkWeight('55.9', bounds, { ...RULES, toleranceBelowMinKg: '0.2' })).toEqual({ compliant: true });
  });

  it('accepte une catégorie sans borne (ex. poids lourds)', () => {
    expect(checkWeight('130', { minWeightKg: '90', maxWeightKg: null }, RULES)).toEqual({ compliant: true });
  });
});
