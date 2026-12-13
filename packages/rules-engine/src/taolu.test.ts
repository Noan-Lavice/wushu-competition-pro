import { describe, expect, it } from 'vitest';
import { formatScaled, roundRatio, toScaled } from './rounding.js';
import { medalForRank, medalTable } from './rankings.js';
import {
  checkTaoluEntry,
  computeTaoluScore,
  drawStartOrder,
  rankTaolu,
  taoluBlockers,
  taoluRulesIssues,
  taoluRulesSchema,
  type TaoluRulesInput,
} from './taolu.js';
import { ruleVersionConfigSchema, validationBlockers } from './config.js';

/**
 * Règles de TEST, construites pour couvrir les mécanismes du moteur. Ce ne
 * sont pas des règles officielles.
 */
const singlePanel = (overrides: Partial<TaoluRulesInput['panels'] extends (infer P)[] | undefined ? P : never> = {}): TaoluRulesInput => ({
  panels: [
    {
      code: 'J',
      label: 'Jury',
      judgesCount: 5,
      entry: 'SCORE',
      minScore: '0',
      maxScore: '10',
      step: '0.01',
      aggregation: 'AVERAGE',
      dropHighest: 1,
      dropLowest: 1,
      rounding: { decimals: 3, mode: 'TRUNCATE' },
      weight: '1',
      ...overrides,
    },
  ],
  headJudge: { required: true },
  headDeductionTypes: [{ code: 'TEMPS', label: 'Temps non respecté', value: '0.1' }],
  final: { rounding: { decimals: 3, mode: 'TRUNCATE' }, minimum: '0' },
  ranking: { tieBreakers: [], unresolvedTie: 'SHARED' },
});

const abc: TaoluRulesInput = {
  panels: [
    {
      code: 'A',
      label: 'Qualité des mouvements',
      judgesCount: 3,
      entry: 'DEDUCTIONS',
      minScore: '0',
      maxScore: '5',
      step: '0.1',
      deductionTypes: [
        { code: 'D1', label: 'Erreur légère', value: '0.1' },
        { code: 'D2', label: 'Erreur moyenne', value: '0.2' },
      ],
      aggregation: 'AGREEMENT',
      dropHighest: 0,
      dropLowest: 0,
      agreementMin: 2,
      rounding: { decimals: 2, mode: 'HALF_UP' },
      weight: '1',
    },
    {
      code: 'B',
      label: 'Prestation d’ensemble',
      judgesCount: 3,
      entry: 'SCORE',
      minScore: '0',
      maxScore: '3',
      step: '0.01',
      aggregation: 'AVERAGE',
      dropHighest: 0,
      dropLowest: 0,
      rounding: { decimals: 2, mode: 'TRUNCATE' },
      weight: '1',
    },
    {
      code: 'C',
      label: 'Difficulté',
      judgesCount: 3,
      entry: 'COMPONENTS',
      minScore: '0',
      maxScore: '2',
      step: '0.05',
      components: [
        { code: 'DIF', label: 'Difficulté', minScore: '0', maxScore: '1.5' },
        { code: 'CON', label: 'Liaisons', minScore: '0', maxScore: '0.5' },
      ],
      aggregation: 'MEDIAN',
      dropHighest: 0,
      dropLowest: 0,
      rounding: { decimals: 2, mode: 'HALF_UP' },
      weight: '1',
    },
  ],
  headJudge: { required: true },
  headDeductionTypes: [{ code: 'T1', label: 'Temps', value: '0.1' }],
  final: { rounding: { decimals: 2, mode: 'HALF_UP' }, minimum: '0' },
  ranking: { tieBreakers: [{ type: 'PANEL_HIGHER', panelCode: 'A' }], unresolvedTie: 'DECISION' },
};

const parse = (input: TaoluRulesInput) => taoluRulesSchema.parse(input);

const scores = (panelCode: string, values: string[]) => values.map((score, i) => ({ panelCode, seat: i + 1, score }));

describe('arrondis exacts', () => {
  it('arrondit un quotient sans approximation', () => {
    // 25,57 / 3 = 8,52333…
    expect(formatScaled(roundRatio(toScaled('25.57'), 3n, 2, 'HALF_UP'))).toBe('8.52');
    // 17,03 / 2 = 8,515 : moitié exacte
    expect(formatScaled(roundRatio(toScaled('17.03'), 2n, 2, 'HALF_UP'))).toBe('8.52');
    expect(formatScaled(roundRatio(toScaled('17.05'), 2n, 2, 'HALF_EVEN'))).toBe('8.52');
    expect(formatScaled(roundRatio(toScaled('17.05'), 2n, 2, 'HALF_UP'))).toBe('8.53');
    expect(formatScaled(roundRatio(toScaled('17.05'), 2n, 2, 'TRUNCATE'))).toBe('8.52');
  });

  it('écrit les décimales demandées', () => {
    expect(formatScaled(toScaled('8.5'), 3)).toBe('8.500');
    expect(formatScaled(toScaled('8.500'))).toBe('8.5');
    expect(formatScaled(toScaled('0'), 2)).toBe('0.00');
  });
});

describe('règles Taolu', () => {
  it('accepte des règles complètes et normalise les nombres', () => {
    const rules = parse({ ...singlePanel(), headDeductionTypes: [{ code: 'T', label: 'Temps', value: '0,10' }] });
    expect(rules.headDeductionTypes[0]!.value).toBe('0.1');
    expect(taoluRulesIssues(rules)).toEqual([]);
    expect(taoluRulesIssues(parse(abc))).toEqual([]);
  });

  it('refuse un nombre mal écrit', () => {
    expect(taoluRulesSchema.safeParse(singlePanel({ maxScore: '10.1234' })).success).toBe(false);
    expect(taoluRulesSchema.safeParse(singlePanel({ maxScore: 'dix' })).success).toBe(false);
  });

  it('signale les incohérences', () => {
    const messages = (input: TaoluRulesInput) => taoluRulesIssues(parse(input)).map((i) => i.message);
    expect(messages(singlePanel({ minScore: '10', maxScore: '5' }))).toContain('La note maximale doit dépasser la note minimale');
    expect(messages(singlePanel({ dropHighest: 3, dropLowest: 2 }))).toContain('Il doit rester au moins une note après exclusion des notes extrêmes');
    expect(messages(singlePanel({ aggregation: 'MEDIAN' }))).toContain('Pas d’exclusion de notes avec la médiane');
    expect(messages(singlePanel({ aggregation: 'AGREEMENT', dropHighest: 0, dropLowest: 0 }))).toEqual([
      'L’accord des juges ne s’applique qu’à la saisie par déductions',
      'Indiquez le nombre de juges qui doivent relever la même déduction',
    ]);
    expect(messages(singlePanel({ entry: 'COMPONENTS' }))).toContain('Ajoutez au moins une composante');
    expect(messages(singlePanel({ entry: 'DEDUCTIONS' }))).toContain('Ajoutez au moins un type de déduction');
    expect(
      messages(
        singlePanel({
          entry: 'COMPONENTS',
          components: [
            { code: 'X', label: 'X', minScore: '0', maxScore: '6' },
            { code: 'Y', label: 'Y', minScore: '0', maxScore: '6' },
          ],
        }),
      ),
    ).toContain('La somme des maximums des composantes (12) dépasse la note maximale du groupe (10)');

    const twoPanels: TaoluRulesInput = { ...abc, panels: [abc.panels![0]!, { ...abc.panels![1]!, code: 'A' }] };
    expect(messages(twoPanels)).toContain('Code de groupe en double : A');

    expect(
      messages({ ...abc, ranking: { tieBreakers: [{ type: 'EXCLUDED_AVERAGE_HIGHER', panelCode: 'B' }, { type: 'PANEL_HIGHER', panelCode: 'Z' }], unresolvedTie: 'SHARED' } }),
    ).toEqual(['Le groupe B n’exclut aucune note', 'Groupe de juges inconnu : Z']);
  });

  it('bloque la validation sans règles Taolu ou sans jury', () => {
    expect(taoluBlockers(null)).toEqual(['Les règles de notation Taolu (jury, notes, calcul) doivent être renseignées']);
    expect(taoluBlockers(parse({ ...abc, panels: [] }))).toEqual(['Taolu : il faut au moins un groupe de juges']);
    expect(taoluBlockers(parse(abc))).toEqual([]);
    const config = ruleVersionConfigSchema.parse({ ageCalculationMode: 'EXACT_DATE' });
    expect(validationBlockers('TAOLU', config)).toContain('Les règles de notation Taolu (jury, notes, calcul) doivent être renseignées');
    expect(
      ruleVersionConfigSchema.safeParse({ ageCalculationMode: 'EXACT_DATE', taolu: { ...abc, panels: [], ranking: { tieBreakers: [], unresolvedTie: 'SHARED' } } }).success,
    ).toBe(true);
    const invalid = ruleVersionConfigSchema.safeParse({ ageCalculationMode: 'EXACT_DATE', taolu: singlePanel({ minScore: '10', maxScore: '5' }) });
    expect(invalid.success).toBe(false);
    expect(invalid.error?.issues[0]?.path).toEqual(['taolu', 'panels', 0, 'maxScore']);
  });
});

describe('saisie d’un juge', () => {
  const rules = parse(abc);
  const [a, b, c] = rules.panels as [typeof rules.panels[0], typeof rules.panels[0], typeof rules.panels[0]];

  it('note directe : bornes et pas de saisie', () => {
    expect(checkTaoluEntry(b, { score: '2,55' })).toEqual({ ok: true, judgeScore: '2.55', deductionsTotal: null });
    expect(checkTaoluEntry(b, { score: '3.01' })).toEqual({ ok: false, error: 'La note doit être comprise entre 0 et 3' });
    expect(checkTaoluEntry(b, { score: '2.555' })).toEqual({ ok: false, error: 'La note doit être un multiple de 0.01' });
    expect(checkTaoluEntry(b, { score: null })).toEqual({ ok: false, error: 'Note invalide' });
    expect(checkTaoluEntry(b, { score: '-1' })).toEqual({ ok: false, error: 'Note invalide' });
  });

  it('composantes : chacune dans ses bornes, note = somme', () => {
    expect(checkTaoluEntry(c, { components: { DIF: '1.2', CON: '0.3' } })).toEqual({ ok: true, judgeScore: '1.5', deductionsTotal: null });
    expect(checkTaoluEntry(c, { components: { DIF: '1.2' } })).toEqual({ ok: false, error: 'Note manquante ou invalide : Liaisons' });
    expect(checkTaoluEntry(c, { components: { DIF: '1.6', CON: '0' } })).toEqual({ ok: false, error: 'Difficulté : entre 0 et 1.5' });
    expect(checkTaoluEntry(c, { components: { DIF: '1.22', CON: '0' } })).toEqual({ ok: false, error: 'Difficulté : multiple de 0.05' });
    expect(checkTaoluEntry(c, { components: { DIF: '1', CON: '0', X: '1' } })).toEqual({ ok: false, error: 'Composante inconnue : X' });
  });

  it('déductions : note de départ moins les déductions, jamais sous le minimum', () => {
    expect(checkTaoluEntry(a, { deductions: ['D1', 'D2', 'D2'] })).toEqual({ ok: true, judgeScore: '4.5', deductionsTotal: '0.5' });
    expect(checkTaoluEntry(a, { deductions: [] })).toEqual({ ok: true, judgeScore: '5', deductionsTotal: '0' });
    expect(checkTaoluEntry(a, { deductions: Array(30).fill('D2') })).toEqual({ ok: true, judgeScore: '0', deductionsTotal: '6' });
    expect(checkTaoluEntry(a, { deductions: ['X'] })).toEqual({ ok: false, error: 'Déduction inconnue : X' });
  });
});

describe('note d’un passage', () => {
  it('moyenne sans la note la plus haute ni la plus basse', () => {
    const rules = parse(singlePanel());
    const result = computeTaoluScore(rules, scores('J', ['8.60', '8.70', '8.65', '8.55', '8.75']));
    expect(result.complete).toBe(true);
    const panel = result.panels[0]!;
    expect(panel.judges.map((j) => j.excluded)).toEqual([false, false, false, true, true]);
    expect(panel.score).toBe('8.650');
    expect(result.final).toBe('8.650');
    expect(panel.detail).toBe('Moyenne de 3 note(s) (sans la note la plus haute ni la plus basse) = 8,65 → 8,650 (tronqué à 3 décimales)');
    expect(result.metrics).toMatchObject({
      'PANEL:J': '8.65',
      'EXCLUDED_AVG:J': '8.65',
      'EXCLUDED_LOW:J': '8.55',
      'EXCLUDED_HIGH:J': '8.75',
      'ALL_AVG:J': '8.65',
      HEAD_DED: '0',
    });
  });

  it('évite les erreurs de flottant (2,675 arrondi à 2 décimales = 2,68)', () => {
    const rules = parse(singlePanel({ judgesCount: 1, dropHighest: 0, dropLowest: 0, step: '0.005', rounding: { decimals: 2, mode: 'HALF_UP' } }));
    expect((2.675).toFixed(2)).toBe('2.67'); // ce que donne un calcul en flottants
    const result = computeTaoluScore(rules, scores('J', ['2.675']));
    expect(result.panels[0]!.score).toBe('2.68');
  });

  it('moyenne qui tombe juste à la moitié : arrondi au plus proche ou au pair', () => {
    const base = { judgesCount: 2, dropHighest: 0, dropLowest: 0 } as const;
    const up = parse(singlePanel({ ...base, rounding: { decimals: 2, mode: 'HALF_UP' } }));
    const even = parse(singlePanel({ ...base, rounding: { decimals: 2, mode: 'HALF_EVEN' } }));
    expect(computeTaoluScore(up, scores('J', ['8.52', '8.53'])).panels[0]!.score).toBe('8.53');
    expect(computeTaoluScore(even, scores('J', ['8.52', '8.53'])).panels[0]!.score).toBe('8.52');
    expect(computeTaoluScore(even, scores('J', ['8.51', '8.52'])).panels[0]!.score).toBe('8.52');
  });

  it('jury A / B / C : accord des juges, moyenne, médiane de composantes, déduction du juge-arbitre', () => {
    const rules = parse(abc);
    const result = computeTaoluScore(
      rules,
      [
        { panelCode: 'A', seat: 1, deductions: ['D1', 'D1', 'D2'] },
        { panelCode: 'A', seat: 2, deductions: ['D1', 'D2', 'D2'] },
        { panelCode: 'A', seat: 3, deductions: ['D1'] },
        ...scores('B', ['2.51', '2.48', '2.55']),
        { panelCode: 'C', seat: 1, components: { DIF: '1.2', CON: '0.3' } },
        { panelCode: 'C', seat: 2, components: { DIF: '1.1', CON: '0.35' } },
        { panelCode: 'C', seat: 3, components: { DIF: '1.3', CON: '0.4' } },
      ],
      ['T1'],
    );
    const [a, b, c] = result.panels;
    // A : D1 relevée 2, 1 et 1 fois → retenue 1 fois ; D2 relevée 1, 2 et 0 fois → retenue 1 fois.
    expect(a!.agreedDeductions).toEqual([
      { code: 'D1', label: 'Erreur légère', count: 1, value: '0.1' },
      { code: 'D2', label: 'Erreur moyenne', count: 1, value: '0.2' },
    ]);
    expect(a!.judges.map((j) => j.score)).toEqual(['4.6', '4.5', '4.9']);
    expect(a!.score).toBe('4.70');
    // B : 7,54 / 3 = 2,5133… tronqué → 2,51.
    expect(b!.score).toBe('2.51');
    expect(b!.raw).toBe('2.513333');
    // C : notes 1,5 / 1,45 / 1,7 → médiane 1,5.
    expect(c!.score).toBe('1.50');
    expect(result.subtotal).toBe('8.71');
    expect(result.headDeductions).toEqual([{ code: 'T1', label: 'Temps', value: '0.1' }]);
    expect(result.final).toBe('8.61');
  });

  it('applique le coefficient du groupe', () => {
    const rules = parse({ ...abc, panels: [{ ...abc.panels![1]!, weight: '2' }] });
    const result = computeTaoluScore(rules, scores('B', ['2.51', '2.48', '2.55']));
    expect(result.panels[0]!.weighted).toBe('5.02');
    expect(result.panels[0]!.detail).toContain('× 2 = 5,02');
    expect(result.final).toBe('5.02');
  });

  it('attend toutes les notes, signale les saisies invalides et ignorées', () => {
    const rules = parse(singlePanel());
    const partial = computeTaoluScore(rules, [...scores('J', ['8.60', '8.70', '8.65']), { panelCode: 'J', seat: 9, score: '9' }, { panelCode: 'X', seat: 1, score: '9' }]);
    expect(partial.complete).toBe(false);
    expect(partial.final).toBeNull();
    expect(partial.panels[0]!.missingSeats).toEqual([4, 5]);
    expect(partial.panels[0]!.detail).toBe('En attente de 2 note(s)');
    expect(partial.ignored).toBe(2);

    const invalid = computeTaoluScore(rules, scores('J', ['8.60', '8.70', '8.65', '8.55', '11']));
    expect(invalid.complete).toBe(false);
    expect(invalid.panels[0]!.judges[4]).toEqual({ seat: 5, score: null, excluded: false, error: 'La note doit être comprise entre 0 et 10' });
  });

  it('ne descend pas sous le plancher de la note finale', () => {
    const rules = parse({ ...singlePanel({ judgesCount: 1, dropHighest: 0, dropLowest: 0 }), headDeductionTypes: [{ code: 'X', label: 'X', value: '1' }] });
    expect(computeTaoluScore(rules, scores('J', ['0.5']), ['X']).final).toBe('0.000');
    const noFloor = parse({ ...singlePanel({ judgesCount: 1, dropHighest: 0, dropLowest: 0 }), headDeductionTypes: [{ code: 'X', label: 'X', value: '1' }], final: { rounding: { decimals: 1, mode: 'HALF_UP' }, minimum: null } });
    expect(computeTaoluScore(noFloor, scores('J', ['0.5']), ['X']).final).toBe('-0.5');
  });
});

describe('classement d’une catégorie', () => {
  const metrics = (panelA: string, headDed = '0') => ({ 'PANEL:A': panelA, HEAD_DED: headDed });

  it('classe par note finale ; ex aequo : même rang, le suivant saute', () => {
    const rules = parse({ ...abc, ranking: { tieBreakers: [], unresolvedTie: 'SHARED' } });
    const ranking = rankTaolu(rules, [
      { id: 'a', final: '8.6', metrics: metrics('4.5') },
      { id: 'b', final: '8.7', metrics: metrics('4.5') },
      { id: 'c', final: '8.6', metrics: metrics('4.6') },
      { id: 'd', final: null, metrics: {} },
    ]);
    expect(ranking.rows.map((r) => [r.id, r.rank, r.tied])).toEqual([
      ['b', 1, false],
      ['a', 2, true],
      ['c', 2, true],
      ['d', null, false],
    ]);
    expect(ranking.unresolved).toEqual([]);
  });

  it('départage avec les critères du règlement, dans l’ordre', () => {
    const rules = parse({
      ...abc,
      ranking: { tieBreakers: [{ type: 'PANEL_HIGHER', panelCode: 'A' }, { type: 'FEWER_HEAD_DEDUCTIONS' }], unresolvedTie: 'SHARED' },
    });
    const ranking = rankTaolu(rules, [
      { id: 'a', final: '8.6', metrics: metrics('4.5', '0.1') },
      { id: 'b', final: '8.6', metrics: metrics('4.6', '0.1') },
      { id: 'c', final: '8.6', metrics: metrics('4.5', '0') },
    ]);
    expect(ranking.rows.map((r) => [r.id, r.rank, r.decidedBy])).toEqual([
      ['b', 1, 'meilleure note du groupe A'],
      ['c', 2, 'meilleure note du groupe A'],
      ['a', 3, 'meilleure note du groupe A'],
    ]);
  });

  it('égalité non tranchée : attend une décision, puis l’applique', () => {
    const rules = parse(abc);
    const entries = [
      { id: 'a', final: '8.6', metrics: metrics('4.5') },
      { id: 'b', final: '8.6', metrics: metrics('4.5') },
      { id: 'c', final: '9', metrics: metrics('4.8') },
    ];
    const pending = rankTaolu(rules, entries);
    expect(pending.unresolved).toEqual([['a', 'b']]);
    expect(pending.rows.find((r) => r.id === 'a')).toMatchObject({ rank: 2, unresolvedGroup: 0 });

    const decided = rankTaolu(rules, entries, [['b', 'a']]);
    expect(decided.unresolved).toEqual([]);
    expect(decided.rows.map((r) => [r.id, r.rank, r.decidedBy])).toEqual([
      ['c', 1, null],
      ['b', 2, 'décision de la direction de compétition'],
      ['a', 3, 'décision de la direction de compétition'],
    ]);
    // Une décision qui ne porte pas exactement sur le groupe à égalité est ignorée.
    expect(rankTaolu(rules, entries, [['b', 'a', 'c']]).unresolved).toEqual([['a', 'b']]);
  });

  it('saute un critère sans valeur pour l’un des athlètes', () => {
    const rules = parse({ ...singlePanel(), ranking: { tieBreakers: [{ type: 'EXCLUDED_AVERAGE_HIGHER', panelCode: 'J' }, { type: 'FEWER_HEAD_DEDUCTIONS' }], unresolvedTie: 'SHARED' } });
    const ranking = rankTaolu(rules, [
      { id: 'a', final: '8', metrics: { 'EXCLUDED_AVG:J': null, HEAD_DED: '0.1' } },
      { id: 'b', final: '8', metrics: { 'EXCLUDED_AVG:J': '7', HEAD_DED: '0' } },
    ]);
    expect(ranking.rows.map((r) => [r.id, r.rank, r.decidedBy])).toEqual([
      ['b', 1, 'moins de déductions du juge-arbitre'],
      ['a', 2, 'moins de déductions du juge-arbitre'],
    ]);
  });
});

describe('ordre de passage', () => {
  it('même graine, mêmes inscrits → même ordre, quel que soit l’ordre fourni', () => {
    const ids = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'];
    const first = drawStartOrder(ids, 'graine-1');
    expect([...first].sort()).toEqual(ids);
    expect(drawStartOrder([...ids].reverse(), 'graine-1')).toEqual(first);
    expect(drawStartOrder(ids, 'graine-2')).not.toEqual(first);
  });
});

describe('médailles', () => {
  it('suivent le rang et se partagent en cas d’égalité', () => {
    expect([1, 2, 3, 4, null].map(medalForRank)).toEqual(['GOLD', 'SILVER', 'BRONZE', null, null]);
  });

  it('tableau des médailles : or, puis argent, puis bronze', () => {
    const table = medalTable([
      { key: 'c1', label: 'Club A', medal: 'GOLD' },
      { key: 'c2', label: 'Club B', medal: 'SILVER' },
      { key: 'c2', label: 'Club B', medal: 'SILVER' },
      { key: 'c3', label: 'Club C', medal: 'GOLD' },
      { key: 'c3', label: 'Club C', medal: 'BRONZE' },
      { key: 'c4', label: 'Club D', medal: null },
      { key: 'c5', label: 'Club E', medal: 'SILVER' },
      { key: 'c5', label: 'Club E', medal: 'SILVER' },
    ]);
    expect(table.map((r) => [r.label, r.rank, r.gold, r.silver, r.bronze, r.total])).toEqual([
      ['Club C', 1, 1, 0, 1, 2],
      ['Club A', 2, 1, 0, 0, 1],
      ['Club B', 3, 0, 2, 0, 2],
      ['Club E', 3, 0, 2, 0, 2],
    ]);
  });
});
