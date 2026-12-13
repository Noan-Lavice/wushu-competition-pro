import { describe, expect, it } from 'vitest';
import { ruleVersionConfigSchema, validationBlockers } from './config.js';
import {
  evaluateSandaMatch,
  type SandaEvent,
  type SandaRules,
  type SandaRulesInput,
  sandaRulesSchema,
  sandaTimingFor,
} from './sanda.js';

/**
 * Valeurs DE TEST uniquement (ce ne sont pas des règles officielles) : elles
 * servent à vérifier le calcul quel que soit le règlement saisi.
 */
function rules(overrides: Partial<SandaRulesInput> = {}): SandaRules {
  return sandaRulesSchema.parse({
    timing: { roundsCount: 3, roundDurationSec: 60, restDurationSec: 30 },
    judging: { mode: 'JUDGES', judgesCount: 3 },
    eventTypes: [
      { code: 'P1', label: 'Action 1 pt', kind: 'SCORE', enteredBy: 'JUDGE', points: 1, beneficiary: 'SELF', requiresValidation: false },
      { code: 'P2', label: 'Action 2 pts', kind: 'SCORE', enteredBy: 'JUDGE', points: 2, beneficiary: 'SELF', requiresValidation: false },
      { code: 'FALL', label: 'Chute', kind: 'COUNT', enteredBy: 'REFEREE', points: 2, beneficiary: 'OPPONENT', requiresValidation: false },
      { code: 'WARN', label: 'Avertissement', kind: 'PENALTY', enteredBy: 'REFEREE', points: 1, beneficiary: 'OPPONENT', requiresValidation: true },
      {
        code: 'CNT',
        label: 'Comptage',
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
      extraRoundBeforeTieBreakers: false,
      roundTieBreakers: [{ type: 'FEWER_EVENTS', eventCode: 'WARN' }],
      matchTieBreakers: [{ type: 'LIGHTER_WEIGHT' }],
    },
    bracket: { thirdPlace: 'SHARED' },
    ...overrides,
  });
}

const ev = (type: string, corner: 'RED' | 'BLUE', roundNumber: number, judgeSeat: number | null = null, status: SandaEvent['status'] = 'RECORDED'): SandaEvent => ({
  type,
  corner,
  roundNumber,
  judgeSeat,
  status,
});

/** Les trois juges donnent `points` au coin indiqué dans le round. */
const allJudges = (type: string, corner: 'RED' | 'BLUE', round: number) => [1, 2, 3].map((seat) => ev(type, corner, round, seat));

describe('Sanda — calcul du résultat', () => {
  it('gagne aux rounds dès que le nombre de rounds gagnants est atteint', () => {
    const r = rules();
    const events = [...allJudges('P2', 'RED', 1), ...allJudges('P1', 'RED', 2)];
    const after1 = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 1, events });
    expect(after1.outcome).toEqual({ kind: 'CONTINUE', nextRound: 2 });
    expect(after1.rounds[0]).toMatchObject({ round: 1, winner: 'RED', votes: { RED: 3, BLUE: 0, DRAW: 0 } });

    const after2 = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 2, events });
    expect(after2.outcome).toEqual({ kind: 'WINNER', winner: 'RED', method: 'POINTS', detail: '2-0 aux rounds' });
  });

  it('compte chaque feuille de juge séparément et applique les voix', () => {
    const r = rules();
    // Juges 1 et 2 voient bleu, juge 3 voit rouge.
    const events = [ev('P1', 'BLUE', 1, 1), ev('P2', 'BLUE', 1, 2), ev('P2', 'RED', 1, 3)];
    const result = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 1, events });
    expect(result.sheets.map((s) => s.total)).toEqual([
      { RED: 0, BLUE: 1 },
      { RED: 0, BLUE: 2 },
      { RED: 2, BLUE: 0 },
    ]);
    expect(result.rounds[0]).toMatchObject({ winner: 'BLUE', votes: { RED: 1, BLUE: 2, DRAW: 0 } });
  });

  it('ajoute les événements de l’arbitre sur toutes les feuilles, au bénéfice de l’adversaire', () => {
    const r = rules();
    const events = [ev('P1', 'RED', 1, 1), ev('FALL', 'RED', 1)];
    const result = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 1, events });
    expect(result.sheets[0]!.total).toEqual({ RED: 1, BLUE: 2 });
    expect(result.sheets[1]!.total).toEqual({ RED: 0, BLUE: 2 });
    expect(result.rounds[0]!.winner).toBe('BLUE');
  });

  it('ne compte un événement à valider qu’une fois validé, et jamais un événement annulé', () => {
    const r = rules();
    const pending = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 0, events: [ev('WARN', 'RED', 1)] });
    expect(pending.sheets[0]!.total).toEqual({ RED: 0, BLUE: 0 });
    const validated = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 0, events: [ev('WARN', 'RED', 1, null, 'VALIDATED')] });
    expect(validated.sheets[0]!.total).toEqual({ RED: 0, BLUE: 1 });
    expect(validated.eventCounts['WARN']).toEqual({ RED: 1, BLUE: 0 });
    const cancelled = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 0, events: [ev('P1', 'RED', 1, 1, 'CANCELLED')] });
    expect(cancelled.sheets[0]!.total).toEqual({ RED: 0, BLUE: 0 });
  });

  it('départage un round nul avec les critères du round, sinon le round est nul', () => {
    const r = rules();
    const tie = [...allJudges('P1', 'RED', 1), ...allJudges('P1', 'BLUE', 1)];
    const draw = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 1, events: tie });
    expect(draw.rounds[0]).toMatchObject({ winner: null, votes: { RED: 0, BLUE: 0, DRAW: 3 } });
    expect(draw.rounds[0]!.detail).toContain('round nul');

    // Un avertissement validé à zéro point ne change pas le score, mais départage.
    const zeroWarn = rules({
      eventTypes: [
        { code: 'P1', label: 'Action 1 pt', kind: 'SCORE', enteredBy: 'JUDGE', points: 1, beneficiary: 'SELF', requiresValidation: false },
        { code: 'WARN', label: 'Avertissement', kind: 'PENALTY', enteredBy: 'REFEREE', points: 0, beneficiary: 'OPPONENT', requiresValidation: false },
      ],
    });
    const broken = evaluateSandaMatch({ rules: zeroWarn, roundsCount: 3, completedRounds: 1, events: [...tie, ev('WARN', 'BLUE', 1)] });
    expect(broken.rounds[0]).toMatchObject({ winner: 'RED' });
    expect(broken.rounds[0]!.detail).toContain('moins de « Avertissement »');
  });

  it('égalité après les rounds prévus : critères du combat puis round supplémentaire puis décision', () => {
    const r = rules();
    // Round 1 rouge, round 2 bleu, round 3 nul → 1-1.
    const events = [...allJudges('P1', 'RED', 1), ...allJudges('P1', 'BLUE', 2)];
    const byWeight = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 3, events, weightsKg: { RED: '59.8', BLUE: '60.1' } });
    expect(byWeight.outcome).toEqual({ kind: 'WINNER', winner: 'RED', method: 'POINTS', detail: 'Égalité 1-1 aux rounds, départage : plus léger à la pesée' });

    const sameWeight = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 3, events, weightsKg: { RED: '60', BLUE: '60.00' } });
    expect(sameWeight.outcome).toEqual({ kind: 'CONTINUE', nextRound: 4 });

    const afterExtraDraw = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 4, events, weightsKg: { RED: '60', BLUE: '60' } });
    expect(afterExtraDraw.outcome.kind).toBe('DECISION_REQUIRED');

    const extraWon = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 4, events: [...events, ...allJudges('P2', 'BLUE', 4)] });
    expect(extraWon.outcome).toEqual({ kind: 'WINNER', winner: 'BLUE', method: 'POINTS', detail: '1-2 aux rounds' });
  });

  it('peut prévoir le round supplémentaire avant les critères de départage', () => {
    const r = rules({
      decision: {
        unit: 'ROUND',
        voteRule: 'PLURALITY',
        roundsToWin: 2,
        extraRounds: 1,
        extraRoundBeforeTieBreakers: true,
        roundTieBreakers: [],
        matchTieBreakers: [{ type: 'LIGHTER_WEIGHT' }],
      },
    });
    const events = [...allJudges('P1', 'RED', 1), ...allJudges('P1', 'BLUE', 2)];
    const result = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 3, events, weightsKg: { RED: '59', BLUE: '60' } });
    expect(result.outcome).toEqual({ kind: 'CONTINUE', nextRound: 4 });
  });

  it('applique une limite d’événements : défaite immédiate, même en cours de round', () => {
    const r = rules();
    const events = [...allJudges('P2', 'BLUE', 1), ev('CNT', 'BLUE', 1), ev('CNT', 'BLUE', 2)];
    const result = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 1, events });
    expect(result.limit).toEqual({ loser: 'BLUE', eventCode: 'CNT', outcome: 'TECHNICAL' });
    expect(result.outcome).toEqual({ kind: 'WINNER', winner: 'RED', method: 'TECHNICAL', detail: 'Limite atteinte : 2 × « Comptage »' });
  });

  it('majorité absolue : une pluralité ne suffit pas', () => {
    const r = rules({
      judging: { mode: 'JUDGES', judgesCount: 5 },
      decision: {
        unit: 'ROUND',
        voteRule: 'ABSOLUTE_MAJORITY',
        roundsToWin: 2,
        extraRounds: 0,
        extraRoundBeforeTieBreakers: false,
        roundTieBreakers: [],
        matchTieBreakers: [],
      },
    });
    // 2 rouge, 1 bleu, 2 nuls : rouge a la pluralité mais pas la majorité absolue.
    const events = [ev('P1', 'RED', 1, 1), ev('P1', 'RED', 1, 2), ev('P1', 'BLUE', 1, 3)];
    const result = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 1, events });
    expect(result.rounds[0]).toMatchObject({ winner: null, votes: { RED: 2, BLUE: 1, DRAW: 2 } });
  });

  it('feuille unique de la table, combat gagné au total des points', () => {
    const r = rules({
      judging: { mode: 'TABLE', judgesCount: null },
      eventTypes: [
        { code: 'P1', label: '1 pt', kind: 'SCORE', enteredBy: 'REFEREE', points: 1, beneficiary: 'SELF', requiresValidation: false },
        { code: 'P3', label: '3 pts', kind: 'SCORE', enteredBy: 'REFEREE', points: 3, beneficiary: 'SELF', requiresValidation: false },
      ],
      decision: {
        unit: 'MATCH',
        voteRule: 'PLURALITY',
        roundsToWin: null,
        extraRounds: 0,
        extraRoundBeforeTieBreakers: false,
        roundTieBreakers: [],
        matchTieBreakers: [{ type: 'MORE_EVENTS', eventCode: 'P3' }],
      },
    });
    const events = [ev('P3', 'RED', 1), ev('P1', 'BLUE', 2), ev('P1', 'BLUE', 2), ev('P1', 'BLUE', 3)];
    const during = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 2, events });
    expect(during.outcome).toEqual({ kind: 'CONTINUE', nextRound: 3 });
    expect(during.sheets).toHaveLength(1);
    const end = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 3, events });
    expect(end.sheets[0]!.total).toEqual({ RED: 3, BLUE: 3 });
    expect(end.outcome).toEqual({ kind: 'WINNER', winner: 'RED', method: 'POINTS', detail: 'Égalité (total du combat) : 0-0 (1 nul), départage : plus de « 3 pts »' });
  });

  it('ignore un événement de juge sans siège valide ou de type inconnu', () => {
    const r = rules();
    const result = evaluateSandaMatch({ rules: r, roundsCount: 3, completedRounds: 0, events: [ev('P1', 'RED', 1, 7), ev('XX', 'RED', 1, 1)] });
    expect(result.ignoredEvents).toBe(2);
    expect(result.sheets.every((s) => s.total.RED === 0)).toBe(true);
  });
});

describe('Sanda — règlement', () => {
  const base = {
    ageCalculationMode: 'EXACT_DATE' as const,
    ageCategories: [{ code: 'JUN', name: 'Juniors' }],
    weighIn: { toleranceAboveMaxKg: '0', toleranceBelowMinKg: '0', minBoundInclusive: false, maxBoundInclusive: true },
  };

  it('refuse les incohérences (codes inconnus, nombre de juges manquant, rounds gagnants impossibles)', () => {
    const result = ruleVersionConfigSchema.safeParse({
      ...base,
      sanda: {
        timing: { roundsCount: 2, roundDurationSec: 60, restDurationSec: 30 },
        timingOverrides: [{ ageCategoryCode: 'XXX' }],
        judging: { mode: 'JUDGES', judgesCount: null },
        eventTypes: [{ code: 'P1', label: 'Un', kind: 'SCORE', enteredBy: 'JUDGE', points: 1, beneficiary: 'SELF', requiresValidation: false }],
        decision: {
          unit: 'ROUND',
          voteRule: 'PLURALITY',
          roundsToWin: 4,
          extraRounds: 1,
          extraRoundBeforeTieBreakers: false,
          roundTieBreakers: [{ type: 'FEWER_EVENTS', eventCode: 'NOPE' }],
          matchTieBreakers: [],
        },
        bracket: { thirdPlace: 'MATCH' },
      },
    });
    expect(result.success).toBe(false);
    const messages = result.error!.issues.map((i) => i.message);
    expect(messages).toContain("Catégorie d'âge inconnue : XXX");
    expect(messages).toContain('Indiquez le nombre de juges de côté');
    expect(messages).toContain('Ce nombre de rounds gagnants ne peut jamais être atteint');
    expect(messages).toContain("Type d'événement inconnu : NOPE");
  });

  it('bloque la validation d’une version Sanda sans règles de combat ou sans événement à points', () => {
    const noSanda = ruleVersionConfigSchema.parse(base);
    expect(validationBlockers('SANDA', noSanda)).toContain('Les règles de combat Sanda (durées, événements, décision) doivent être renseignées');
    expect(validationBlockers('TAOLU', noSanda)).not.toContain('Les règles de combat Sanda (durées, événements, décision) doivent être renseignées');

    const noPoints = {
      ...rules(),
      eventTypes: [{ code: 'I', label: 'Info', kind: 'INFO', enteredBy: 'REFEREE', points: 0, beneficiary: 'SELF', requiresValidation: false }],
      decision: { ...rules().decision, roundTieBreakers: [], matchTieBreakers: [] },
    };
    const config = ruleVersionConfigSchema.parse({ ...base, sanda: noPoints });
    expect(validationBlockers('SANDA', config)).toContain('Sanda : il faut au moins un type d’événement qui rapporte des points');
    const ok = ruleVersionConfigSchema.parse({ ...base, sanda: rules() });
    expect(validationBlockers('SANDA', ok)).toEqual([]);
  });

  it('applique les durées propres à une catégorie d’âge', () => {
    const r = rules({ timingOverrides: [{ ageCategoryCode: 'JUN', roundDurationSec: 90 }] });
    expect(sandaTimingFor(r, 'JUN')).toEqual({ roundsCount: 3, roundDurationSec: 90, restDurationSec: 30 });
    expect(sandaTimingFor(r, 'SEN')).toEqual({ roundsCount: 3, roundDurationSec: 60, restDurationSec: 30 });
  });
});
