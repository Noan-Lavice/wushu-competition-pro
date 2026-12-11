import { initialClock, pauseClock, startClock, startRest } from '@wcp/rules-engine';
import { updateRuleVersionSchema } from '@wcp/validation';
import { describe, expect, it } from 'vitest';
import { describeConfigPath, friendlyIssueMessage } from './rule-paths';
import { clockView, formatClock } from './sanda-format';
import { emptyEventRow, emptySandaForm, sandaConfigFromForm, sandaFormFromConfig, type SandaFormState } from './sanda-rules-form';

/** Formulaire complet de TEST (valeurs fictives). */
function filledForm(): SandaFormState {
  return {
    ...emptySandaForm(),
    enabled: true,
    roundsCount: '3',
    roundDurationSec: '120',
    restDurationSec: '60',
    overrides: [{ ageCategoryCode: 'JUN', roundsCount: '', roundDurationSec: '90', restDurationSec: '' }],
    judgingMode: 'JUDGES',
    judgesCount: '3',
    eventTypes: [
      { ...emptyEventRow(), code: 'P1', label: 'Coup', kind: 'SCORE', enteredBy: 'JUDGE', points: '1', beneficiary: 'SELF' },
      {
        ...emptyEventRow(),
        code: 'CMPT',
        label: 'Compte',
        kind: 'COUNT',
        enteredBy: 'REFEREE',
        points: '0',
        beneficiary: 'SELF',
        limitEnabled: true,
        limitAtCount: '2',
        limitPer: 'MATCH',
        limitOutcome: 'TECHNICAL',
      },
    ],
    unit: 'ROUND',
    voteRule: 'PLURALITY',
    roundsToWin: '2',
    extraRounds: '0',
    roundTieBreakers: [{ type: 'FEWER_EVENTS', eventCode: 'CMPT' }],
    matchTieBreakers: [{ type: 'LIGHTER_WEIGHT', eventCode: '' }],
    thirdPlace: 'SHARED',
  };
}

const baseConfig = {
  ageCalculationMode: 'EXACT_DATE',
  pendingValidation: [],
  ageCategories: [{ code: 'JUN', name: 'Juniors', sex: null, minAge: 15, maxAge: 17 }],
  weightCategories: [],
  weighIn: null,
};

describe('formulaire des règles de combat Sanda', () => {
  it("n'envoie rien tant que la case n'est pas cochée, et ne pré-remplit aucune valeur", () => {
    expect(sandaConfigFromForm(emptySandaForm())).toBeNull();
    const empty = { ...emptySandaForm(), enabled: true };
    const result = updateRuleVersionSchema.safeParse({ config: { ...baseConfig, sanda: sandaConfigFromForm(empty) } });
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((i) => i.path.join('.'));
    expect(paths).toContain('config.sanda.timing.roundsCount');
    expect(paths).toContain('config.sanda.judging.mode');
    expect(paths).toContain('config.sanda.decision.unit');
  });

  it('convertit un formulaire complet en règles valides, et inversement sans perte', () => {
    const body = sandaConfigFromForm(filledForm());
    const result = updateRuleVersionSchema.safeParse({ config: { ...baseConfig, sanda: body } });
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
    const sanda = result.data!.config!.sanda!;
    expect(sanda.timing).toEqual({ roundsCount: 3, roundDurationSec: 120, restDurationSec: 60 });
    expect(sanda.timingOverrides[0]).toEqual({ ageCategoryCode: 'JUN', roundsCount: null, roundDurationSec: 90, restDurationSec: null });
    expect(sanda.eventTypes[1]!.limit).toEqual({ atCount: 2, per: 'MATCH', outcome: 'TECHNICAL' });
    expect(sanda.decision.matchTieBreakers).toEqual([{ type: 'LIGHTER_WEIGHT' }]);
    expect(sandaFormFromConfig(sanda)).toEqual(filledForm());
  });

  it('signale les références incohérentes (critère de départage sur un événement inconnu)', () => {
    const form = filledForm();
    form.roundTieBreakers = [{ type: 'FEWER_EVENTS', eventCode: 'INCONNU' }];
    const result = updateRuleVersionSchema.safeParse({ config: { ...baseConfig, sanda: sandaConfigFromForm(form) } });
    expect(result.success).toBe(false);
  });

  it('décrit les erreurs en français lisible', () => {
    expect(describeConfigPath('config.sanda.timing.roundsCount')).toBe('Sanda — nombre de rounds');
    expect(describeConfigPath('config.sanda.eventTypes.1.limit.atCount')).toBe('Sanda — événement n°2 — limite — nombre');
    expect(describeConfigPath('config.sanda.decision.matchTieBreakers.0')).toBe('Sanda — départage du combat n°1');
    expect(friendlyIssueMessage('Entrée invalide : nombre attendu, chaîne de caractères reçu')).toBe('nombre requis');
    expect(friendlyIssueMessage('Option invalide : une valeur parmi "A"|"B" attendue')).toBe('choix requis');
  });
});

describe('affichage du chronomètre', () => {
  it('formate en minutes:secondes, avec les dixièmes sous 10 secondes', () => {
    expect(formatClock(120_000)).toBe('2:00');
    expect(formatClock(65_400)).toBe('1:06');
    expect(formatClock(9_450)).toBe('9,4');
    expect(formatClock(9_450, false)).toBe('0:10');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-50)).toBe('0:00');
  });

  it("calcule le temps restant à partir de l'état du serveur et de l'heure serveur estimée", () => {
    const t0 = 1_000_000;
    let clock = startClock(initialClock(120_000, 60_000, t0), t0);
    expect(clockView(clock, t0 + 30_000)).toMatchObject({ mainMs: 90_000, label: 'Round 1', ticking: true });
    clock = pauseClock(clock, t0 + 40_000, 'Soins');
    expect(clockView(clock, t0 + 100_000)).toMatchObject({ mainMs: 80_000, label: 'Round 1 — arrêt (Soins)', ticking: false });
    const rest = startRest({ ...clock, completedRounds: 1 }, t0 + 100_000, 2);
    expect(clockView(rest, t0 + 110_000)).toMatchObject({ mainMs: 50_000, label: 'Repos — round 2 ensuite', ticking: true });
    expect(clockView(null, t0)).toBeNull();
  });
});
