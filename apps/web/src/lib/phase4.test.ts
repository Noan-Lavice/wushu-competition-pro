import { updateRuleVersionSchema } from '@wcp/validation';
import { describe, expect, it } from 'vitest';
import { describeConfigPath } from './rule-paths';
import { decimalsOf, formatScore, keypadInput, moveItem } from './taolu-format';
import { emptyPanelRow, emptyTaoluForm, taoluConfigFromForm, taoluFormFromConfig, type TaoluFormState } from './taolu-rules-form';

/** Formulaire complet de TEST (valeurs fictives, aucun texte officiel). */
function filledForm(): TaoluFormState {
  return {
    ...emptyTaoluForm(),
    enabled: true,
    panels: [
      {
        ...emptyPanelRow(),
        code: 'A',
        label: 'Exécution',
        judgesCount: '3',
        entry: 'DEDUCTIONS',
        minScore: '0',
        maxScore: '5',
        step: '0.1',
        deductionTypes: [
          { code: 'D1', label: 'Déséquilibre', value: '0.1' },
          { code: 'D2', label: 'Chute', value: '0.3' },
        ],
        aggregation: 'AGREEMENT',
        dropHighest: '',
        dropLowest: '',
        agreementMin: '2',
        roundingDecimals: '2',
        roundingMode: 'HALF_UP',
        weight: '1',
      },
      {
        ...emptyPanelRow(),
        code: 'B',
        label: 'Qualité',
        judgesCount: '3',
        entry: 'COMPONENTS',
        minScore: '0',
        maxScore: '3',
        step: '0.01',
        components: [
          { code: 'PUI', label: 'Puissance', minScore: '0', maxScore: '1.5' },
          { code: 'RYT', label: 'Rythme', minScore: '0', maxScore: '1.5' },
        ],
        aggregation: 'AVERAGE',
        dropHighest: '1',
        dropLowest: '1',
        agreementMin: '',
        roundingDecimals: '3',
        roundingMode: 'TRUNCATE',
        weight: '1',
      },
    ],
    headJudgeRequired: 'true',
    headDeductionTypes: [{ code: 'TEMPS', label: 'Temps', value: '0.1' }],
    finalDecimals: '2',
    finalMode: 'HALF_UP',
    finalMinimum: '',
    tieBreakers: [
      { type: 'PANEL_HIGHER', panelCode: 'A' },
      { type: 'EXCLUDED_AVERAGE_HIGHER', panelCode: 'B' },
      { type: 'FEWER_HEAD_DEDUCTIONS', panelCode: '' },
    ],
    unresolvedTie: 'DECISION',
  };
}

const baseConfig = {
  ageCalculationMode: 'EXACT_DATE',
  pendingValidation: [],
  ageCategories: [{ code: 'A18', name: '13-17 ans', sex: null, minAge: 13, maxAge: 17 }],
  weightCategories: [],
  weighIn: null,
};

describe('formulaire des règles de notation Taolu', () => {
  it("n'envoie rien tant que la case n'est pas cochée, et ne pré-remplit aucune valeur", () => {
    expect(taoluConfigFromForm(emptyTaoluForm())).toBeNull();
    const form = { ...emptyTaoluForm(), enabled: true, panels: [emptyPanelRow()] };
    const result = updateRuleVersionSchema.safeParse({ config: { ...baseConfig, taolu: taoluConfigFromForm(form) } });
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((i) => i.path.join('.'));
    expect(paths).toContain('config.taolu.panels.0.judgesCount');
    expect(paths).toContain('config.taolu.panels.0.entry');
    expect(paths).toContain('config.taolu.panels.0.maxScore');
    expect(paths).toContain('config.taolu.headJudge.required');
    expect(paths).toContain('config.taolu.ranking.unresolvedTie');
  });

  it('convertit un formulaire complet en règles valides, et inversement sans perte', () => {
    const result = updateRuleVersionSchema.safeParse({ config: { ...baseConfig, taolu: taoluConfigFromForm(filledForm()) } });
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
    const taolu = result.data!.config!.taolu!;
    expect(taolu.panels[0]).toMatchObject({ entry: 'DEDUCTIONS', aggregation: 'AGREEMENT', agreementMin: 2, dropHighest: 0, dropLowest: 0, components: [] });
    expect(taolu.panels[1]).toMatchObject({ entry: 'COMPONENTS', dropHighest: 1, dropLowest: 1, agreementMin: null, deductionTypes: [], maxScore: '3' });
    expect(taolu.ranking.tieBreakers).toEqual([
      { type: 'PANEL_HIGHER', panelCode: 'A' },
      { type: 'EXCLUDED_AVERAGE_HIGHER', panelCode: 'B' },
      { type: 'FEWER_HEAD_DEDUCTIONS' },
    ]);
    const back = taoluFormFromConfig(taolu);
    // Les exclusions forcées à 0 (accord des juges) reviennent en « 0 ».
    expect(back).toEqual({ ...filledForm(), panels: [{ ...filledForm().panels[0]!, dropHighest: '0', dropLowest: '0' }, filledForm().panels[1]!] });
  });

  it('ne garde que les déductions ou composantes du mode de saisie choisi', () => {
    const form = filledForm();
    form.panels[0] = { ...form.panels[0]!, entry: 'SCORE', aggregation: 'AVERAGE', dropHighest: '0', dropLowest: '0' };
    const body = taoluConfigFromForm(form)!;
    expect(body.panels[0]!.deductionTypes).toEqual([]);
  });

  it('signale les incohérences entre champs (critère sur un groupe qui n’exclut aucune note)', () => {
    const form = filledForm();
    form.tieBreakers = [{ type: 'EXCLUDED_LOWEST_HIGHER', panelCode: 'A' }];
    const result = updateRuleVersionSchema.safeParse({ config: { ...baseConfig, taolu: taoluConfigFromForm(form) } });
    expect(result.success).toBe(false);
    expect(result.error!.issues.map((i) => i.path.join('.'))).toContain('config.taolu.ranking.tieBreakers.0.panelCode');
  });

  it('décrit les erreurs en français lisible', () => {
    expect(describeConfigPath('config.taolu.panels.1.rounding.decimals')).toBe('Taolu — groupe de juges n°2 — décimales');
    expect(describeConfigPath('config.taolu.panels.0.deductionTypes.2.value')).toBe('Taolu — groupe de juges n°1 — déduction n°3 — valeur');
    expect(describeConfigPath('config.taolu.headDeductionTypes.0.code')).toBe('Taolu — déduction du juge-arbitre n°1 — code');
    expect(describeConfigPath('config.taolu.ranking.tieBreakers.1.panelCode')).toBe('Taolu — critère de départage n°2');
    expect(describeConfigPath('config.taolu.headJudge.required')).toBe('Taolu — juge-arbitre obligatoire');
  });
});

describe('saisie et affichage des notes', () => {
  it('pavé numérique : virgule unique, trois décimales et trois chiffres au plus', () => {
    const type = (keys: string[]) => keys.reduce((s, k) => keypadInput(s, k), '');
    expect(type(['8', ',', '5'])).toBe('8,5');
    expect(type([',', '5'])).toBe('0,5');
    expect(type(['0', '7'])).toBe('7');
    expect(type(['9', ',', '1', '2', '3', '4'])).toBe('9,123');
    expect(type(['1', '2', '3', '4'])).toBe('123');
    expect(type(['8', ',', ','])).toBe('8,');
    expect(type(['8', ',', '5', '←'])).toBe('8,');
    expect(type(['8', ',', '5', 'C'])).toBe('');
  });

  it('formate les notes sans erreur de flottant', () => {
    expect(formatScore('8.9', 2)).toBe('8,90');
    expect(formatScore('8.955', 2)).toBe('8,95');
    expect(formatScore('10')).toBe('10');
    expect(formatScore('4.25')).toBe('4,25');
    expect(formatScore(null)).toBe('—');
    expect(decimalsOf('0.01')).toBe(2);
    expect(decimalsOf('0.10')).toBe(1);
    expect(decimalsOf('1')).toBe(0);
  });

  it('déplace un élément vers le haut ou le bas sans sortir de la liste', () => {
    expect(moveItem(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
  });
});
