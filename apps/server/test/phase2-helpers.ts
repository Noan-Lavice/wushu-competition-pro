import { expect } from 'vitest';
import { type agent, CSRF } from './helpers.js';

type Agent = ReturnType<typeof agent>;

/**
 * Valeurs de règlement ARBITRAIRES, utilisées uniquement par les tests.
 * Elles ne représentent aucun règlement officiel.
 */
export const TEST_TAOLU_CONFIG = {
  ageCalculationMode: 'EXACT_DATE',
  ageCategories: [
    { code: 'A12', name: 'Test 10-12 ans', minAge: 10, maxAge: 12 },
    { code: 'A18', name: 'Test 13-17 ans', minAge: 13, maxAge: 17 },
  ],
  /** Règles de notation de TEST (phase 4) : deux groupes, A par déductions, B par note. */
  taolu: {
    panels: [
      {
        code: 'A',
        label: 'Groupe A (test)',
        judgesCount: 2,
        entry: 'DEDUCTIONS',
        minScore: '0',
        maxScore: '5',
        step: '0.1',
        deductionTypes: [
          { code: 'D1', label: 'Erreur (test)', value: '0.1' },
          { code: 'D2', label: 'Erreur grave (test)', value: '0.3' },
        ],
        aggregation: 'AVERAGE',
        dropHighest: 0,
        dropLowest: 0,
        rounding: { decimals: 2, mode: 'HALF_UP' },
        weight: '1',
      },
      {
        code: 'B',
        label: 'Groupe B (test)',
        judgesCount: 3,
        entry: 'SCORE',
        minScore: '0',
        maxScore: '5',
        step: '0.01',
        aggregation: 'AVERAGE',
        dropHighest: 1,
        dropLowest: 1,
        rounding: { decimals: 2, mode: 'TRUNCATE' },
        weight: '1',
      },
    ],
    headJudge: { required: true },
    headDeductionTypes: [{ code: 'TEMPS', label: 'Temps (test)', value: '0.1' }],
    final: { rounding: { decimals: 2, mode: 'HALF_UP' }, minimum: '0' },
    ranking: { tieBreakers: [{ type: 'PANEL_HIGHER', panelCode: 'B' }], unresolvedTie: 'DECISION' },
  },
};

export const TEST_SANDA_CONFIG = {
  ageCalculationMode: 'CALENDAR_YEAR',
  ageCategories: [{ code: 'SEN', name: 'Test adultes', minAge: 18, maxAge: 40 }],
  weightCategories: [
    { code: 'M56', name: 'Test -56 kg', sex: 'MALE', ageCategoryCode: 'SEN', minWeightKg: '52', maxWeightKg: '56' },
    { code: 'M60', name: 'Test -60 kg', sex: 'MALE', ageCategoryCode: 'SEN', minWeightKg: '56', maxWeightKg: '60' },
  ],
  weighIn: { toleranceAboveMaxKg: '0', toleranceBelowMinKg: '0', minBoundInclusive: false, maxBoundInclusive: true },
  sanda: {
    timing: { roundsCount: 2, roundDurationSec: 60, restDurationSec: 5 },
    judging: { mode: 'JUDGES', judgesCount: 3 },
    eventTypes: [
      { code: 'J1', label: 'Touche 1 pt (test)', kind: 'SCORE', enteredBy: 'JUDGE', points: 1, beneficiary: 'SELF', requiresValidation: false },
      { code: 'J2', label: 'Touche 2 pts (test)', kind: 'SCORE', enteredBy: 'JUDGE', points: 2, beneficiary: 'SELF', requiresValidation: false },
      { code: 'CHUTE', label: 'Chute (test)', kind: 'COUNT', enteredBy: 'REFEREE', points: 2, beneficiary: 'OPPONENT', requiresValidation: false },
      { code: 'AVERT', label: 'Avertissement (test)', kind: 'PENALTY', enteredBy: 'REFEREE', points: 1, beneficiary: 'OPPONENT', requiresValidation: true },
      {
        code: 'COMPTE',
        label: 'Comptage (test)',
        kind: 'COUNT',
        enteredBy: 'REFEREE',
        points: 0,
        beneficiary: 'OPPONENT',
        requiresValidation: false,
        limit: { atCount: 2, per: 'MATCH', outcome: 'TECHNICAL' },
      },
    ],
    decision: {
      unit: 'ROUND',
      voteRule: 'PLURALITY',
      roundsToWin: 2,
      extraRounds: 1,
      extraRoundBeforeTieBreakers: true,
      roundTieBreakers: [{ type: 'FEWER_EVENTS', eventCode: 'AVERT' }],
      matchTieBreakers: [{ type: 'LIGHTER_WEIGHT' }],
    },
    bracket: { thirdPlace: 'MATCH' },
  },
};

let sequence = 0;

/** Crée un règlement et une version validée, renvoie l'id de la version. */
export async function createValidatedRuleVersion(admin: Agent, discipline: 'TAOLU' | 'SANDA', config: object): Promise<string> {
  sequence += 1;
  const code = `TEST-${discipline}-${Date.now().toString(36)}-${sequence}`.toUpperCase();
  const ruleSet = await admin.post('/api/rule-sets').set(CSRF).send({ code, name: `Règlement de test ${code}`, discipline, scope: 'COMPETITION' });
  expect(ruleSet.status, JSON.stringify(ruleSet.body)).toBe(201);
  const version = await admin
    .post(`/api/rule-sets/${ruleSet.body.id}/versions`)
    .set(CSRF)
    .send({ version: '1', sourceTitle: 'Valeurs de test (aucun texte officiel)', config });
  expect(version.status, JSON.stringify(version.body)).toBe(201);
  const validated = await admin.post(`/api/rule-versions/${version.body.id}/validate`).set(CSRF).send({});
  expect(validated.status, JSON.stringify(validated.body)).toBe(200);
  return version.body.id as string;
}

export async function createCompetitionViaApi(
  admin: Agent,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; status: string }> {
  sequence += 1;
  const res = await admin
    .post('/api/competitions')
    .set(CSRF)
    .send({
      name: `Compétition de test ${sequence}`,
      organizerName: 'Organisation de test',
      country: 'FRA',
      city: 'Lyon',
      startDate: '2027-03-06',
      endDate: '2027-03-07',
      ageReferenceDate: '2027-03-06',
      disciplines: ['TAOLU'],
      ...overrides,
    });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}

export async function createAthlete(admin: Agent, data: Record<string, unknown>): Promise<string> {
  const res = await admin.post('/api/athletes').set(CSRF).send(data);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.id as string;
}
