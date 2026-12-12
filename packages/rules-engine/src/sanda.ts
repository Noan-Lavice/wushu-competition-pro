import { z } from 'zod';
import { ruleCodeSchema } from './codes.js';
import { toScaled } from './rounding.js';

/**
 * Règles de combat Sanda d'une version de règlement, et calcul du résultat.
 *
 * Aucune valeur n'a de valeur par défaut : durées, points, limites et critères
 * de départage sont ceux que l'organisateur saisit à partir de son règlement.
 * Le calcul est une fonction pure : mêmes événements → même résultat.
 */

export type Corner = 'RED' | 'BLUE';
export const CORNERS: readonly Corner[] = ['RED', 'BLUE'];

export function opposite(corner: Corner): Corner {
  return corner === 'RED' ? 'BLUE' : 'RED';
}

const roundsCountSchema = z.number().int().min(1).max(10);
const durationSchema = z.number().int().min(5).max(3600);
const restSchema = z.number().int().min(0).max(3600);

export const sandaTimingSchema = z.object({
  roundsCount: roundsCountSchema,
  roundDurationSec: durationSchema,
  restDurationSec: restSchema,
});

/** Durées propres à une catégorie d'âge (valeurs absentes = valeurs générales). */
export const sandaTimingOverrideSchema = z.object({
  ageCategoryCode: ruleCodeSchema,
  roundsCount: roundsCountSchema.nullable().default(null),
  roundDurationSec: durationSchema.nullable().default(null),
  restDurationSec: restSchema.nullable().default(null),
});

export const SANDA_EVENT_KINDS = ['SCORE', 'PENALTY', 'COUNT', 'INFO'] as const;
export type SandaEventKind = (typeof SANDA_EVENT_KINDS)[number];

export const sandaEventLimitSchema = z.object({
  /** Au N-ième événement de ce type (par round ou par combat), l'athlète concerné perd le combat. */
  atCount: z.number().int().min(1).max(50),
  per: z.enum(['ROUND', 'MATCH']),
  /** Méthode de victoire attribuée à l'adversaire. */
  outcome: z.enum(['TECHNICAL', 'DISQUALIFICATION']),
});

export const sandaEventTypeSchema = z.object({
  code: ruleCodeSchema,
  label: z.string().trim().min(1, { message: 'Libellé requis' }).max(80),
  kind: z.enum(SANDA_EVENT_KINDS),
  /** JUDGE : juge de côté, compté sur sa seule feuille. REFEREE : arbitre ou table, compté sur toutes les feuilles. */
  enteredBy: z.enum(['JUDGE', 'REFEREE']),
  points: z.number().int().min(0).max(100),
  /** SELF : points à l'athlète désigné ; OPPONENT : points à son adversaire (pénalité, chute...). */
  beneficiary: z.enum(['SELF', 'OPPONENT']),
  /** L'événement ne compte qu'après validation par l'arbitre central. */
  requiresValidation: z.boolean(),
  limit: sandaEventLimitSchema.nullable().default(null),
});

export const sandaTieBreakerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('FEWER_EVENTS'), eventCode: ruleCodeSchema }),
  z.object({ type: z.literal('MORE_EVENTS'), eventCode: ruleCodeSchema }),
  z.object({ type: z.literal('MORE_POINTS') }),
  z.object({ type: z.literal('LIGHTER_WEIGHT') }),
]);

export const sandaDecisionSchema = z.object({
  /** ROUND : le combat se gagne aux rounds ; MATCH : au total des points du combat. */
  unit: z.enum(['ROUND', 'MATCH']),
  /** PLURALITY : plus de voix que l'adversaire ; ABSOLUTE_MAJORITY : plus de la moitié des feuilles. */
  voteRule: z.enum(['PLURALITY', 'ABSOLUTE_MAJORITY']),
  /** Rounds gagnés qui donnent la victoire (fin anticipée). Unité ROUND seulement. */
  roundsToWin: z.number().int().min(1).max(10).nullable().default(null),
  /** Rounds supplémentaires possibles en cas d'égalité. */
  extraRounds: z.number().int().min(0).max(5),
  /** En cas d'égalité : round supplémentaire avant les critères de départage (sinon après). */
  extraRoundBeforeTieBreakers: z.boolean(),
  roundTieBreakers: z.array(sandaTieBreakerSchema).max(10).default([]),
  matchTieBreakers: z.array(sandaTieBreakerSchema).max(10).default([]),
});

export const sandaRulesSchema = z.object({
  timing: sandaTimingSchema,
  timingOverrides: z.array(sandaTimingOverrideSchema).max(50).default([]),
  judging: z.object({
    /** JUDGES : une feuille par juge de côté ; TABLE : une seule feuille tenue par la table. */
    mode: z.enum(['JUDGES', 'TABLE']),
    judgesCount: z.number().int().min(1).max(9).nullable().default(null),
  }),
  eventTypes: z.array(sandaEventTypeSchema).max(40).default([]),
  decision: sandaDecisionSchema,
  bracket: z.object({
    /** MATCH : combat pour la 3e place ; SHARED : deux médailles de bronze ; NONE : pas de 3e place. */
    thirdPlace: z.enum(['MATCH', 'SHARED', 'NONE']),
  }),
});

export type SandaRules = z.infer<typeof sandaRulesSchema>;
export type SandaRulesInput = z.input<typeof sandaRulesSchema>;
export type SandaEventType = z.infer<typeof sandaEventTypeSchema>;
export type SandaTieBreaker = z.infer<typeof sandaTieBreakerSchema>;
export type SandaTiming = z.infer<typeof sandaTimingSchema>;

export interface RuleIssue {
  path: (string | number)[];
  message: string;
}

/** Contrôles de cohérence entre les champs (codes référencés, combinaisons impossibles). */
export function sandaRulesIssues(rules: SandaRules, ageCategoryCodes: ReadonlySet<string>): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const codes = new Set<string>();
  rules.eventTypes.forEach((type, index) => {
    if (codes.has(type.code)) issues.push({ path: ['eventTypes', index, 'code'], message: `Code d'événement en double : ${type.code}` });
    codes.add(type.code);
    if (rules.judging.mode === 'TABLE' && type.enteredBy === 'JUDGE') {
      issues.push({
        path: ['eventTypes', index, 'enteredBy'],
        message: 'Feuille unique : tous les événements sont saisis par la table ou l’arbitre',
      });
    }
  });

  const overrideCodes = new Set<string>();
  rules.timingOverrides.forEach((override, index) => {
    if (overrideCodes.has(override.ageCategoryCode)) {
      issues.push({ path: ['timingOverrides', index, 'ageCategoryCode'], message: `Catégorie d'âge en double : ${override.ageCategoryCode}` });
    }
    overrideCodes.add(override.ageCategoryCode);
    if (!ageCategoryCodes.has(override.ageCategoryCode)) {
      issues.push({ path: ['timingOverrides', index, 'ageCategoryCode'], message: `Catégorie d'âge inconnue : ${override.ageCategoryCode}` });
    }
  });

  if (rules.judging.mode === 'JUDGES' && rules.judging.judgesCount === null) {
    issues.push({ path: ['judging', 'judgesCount'], message: 'Indiquez le nombre de juges de côté' });
  }

  const { decision } = rules;
  if (decision.unit === 'MATCH' && decision.roundsToWin !== null) {
    issues.push({ path: ['decision', 'roundsToWin'], message: 'Sans objet quand le combat se gagne au total des points' });
  }
  if (decision.unit === 'MATCH' && decision.roundTieBreakers.length > 0) {
    issues.push({ path: ['decision', 'roundTieBreakers'], message: 'Sans objet quand le combat se gagne au total des points' });
  }
  const maxRounds = Math.max(
    rules.timing.roundsCount,
    ...rules.timingOverrides.map((o) => o.roundsCount ?? rules.timing.roundsCount),
  );
  if (decision.roundsToWin !== null && decision.roundsToWin > maxRounds + decision.extraRounds) {
    issues.push({ path: ['decision', 'roundsToWin'], message: 'Ce nombre de rounds gagnants ne peut jamais être atteint' });
  }

  const checkTieBreakers = (list: SandaTieBreaker[], key: 'roundTieBreakers' | 'matchTieBreakers') =>
    list.forEach((tb, index) => {
      if ((tb.type === 'FEWER_EVENTS' || tb.type === 'MORE_EVENTS') && !codes.has(tb.eventCode)) {
        issues.push({ path: ['decision', key, index, 'eventCode'], message: `Type d'événement inconnu : ${tb.eventCode}` });
      }
    });
  checkTieBreakers(decision.roundTieBreakers, 'roundTieBreakers');
  checkTieBreakers(decision.matchTieBreakers, 'matchTieBreakers');
  return issues;
}

/** Ce qui empêche de valider une version Sanda (en plus des points à valider). */
export function sandaBlockers(rules: SandaRules | null): string[] {
  if (!rules) return ['Les règles de combat Sanda (durées, événements, décision) doivent être renseignées'];
  const blockers: string[] = [];
  if (!rules.eventTypes.some((t) => t.kind === 'SCORE' && t.points > 0)) {
    blockers.push('Sanda : il faut au moins un type d’événement qui rapporte des points');
  }
  if (rules.judging.mode === 'JUDGES' && !rules.eventTypes.some((t) => t.enteredBy === 'JUDGE' && t.points > 0)) {
    blockers.push('Sanda : avec des juges de côté, il faut au moins un événement à points saisi par les juges');
  }
  return blockers;
}

/** Durées applicables à une catégorie d'âge (ou générales). */
export function sandaTimingFor(rules: SandaRules, ageCategoryCode: string | null | undefined): SandaTiming {
  const override = ageCategoryCode ? rules.timingOverrides.find((o) => o.ageCategoryCode === ageCategoryCode) : undefined;
  return {
    roundsCount: override?.roundsCount ?? rules.timing.roundsCount,
    roundDurationSec: override?.roundDurationSec ?? rules.timing.roundDurationSec,
    restDurationSec: override?.restDurationSec ?? rules.timing.restDurationSec,
  };
}

// -----------------------------------------------------------------------------
// Calcul du résultat
// -----------------------------------------------------------------------------

export type SandaEventStatus = 'RECORDED' | 'VALIDATED' | 'REJECTED' | 'CANCELLED';

export interface SandaEvent {
  type: string;
  corner: Corner;
  roundNumber: number;
  /** Siège du juge qui a saisi l'événement (événements « JUDGE »). */
  judgeSeat: number | null;
  status: SandaEventStatus;
}

export interface SandaEvaluationInput {
  rules: SandaRules;
  /** Nombre de rounds prévus pour ce combat (copie faite à la création du combat). */
  roundsCount: number;
  /** Rounds entièrement disputés (le chronomètre les a terminés). */
  completedRounds: number;
  /** Événements dans l'ordre chronologique. */
  events: readonly SandaEvent[];
  /** Poids officiels (pesée), pour le critère « plus léger ». */
  weightsKg?: Partial<Record<Corner, string | null>>;
}

export type Score = Record<Corner, number>;
export type Votes = { RED: number; BLUE: number; DRAW: number };

export interface SandaSheet {
  /** Siège du juge ; null pour la feuille unique de la table. */
  seat: number | null;
  rounds: Record<number, Score>;
  total: Score;
}

export interface SandaRoundResult {
  round: number;
  votes: Votes;
  winner: Corner | null;
  detail: string;
}

/**
 * Méthodes de victoire. Le moteur ne produit que POINTS, TECHNICAL et
 * DISQUALIFICATION ; les autres viennent des décisions saisies par l'arbitre
 * ou la direction de compétition.
 */
export type SandaWinMethod = 'POINTS' | 'TECHNICAL' | 'DISQUALIFICATION' | 'DECISION' | 'ABANDON' | 'FORFEIT';

export type SandaOutcome =
  | { kind: 'CONTINUE'; nextRound: number }
  | { kind: 'WINNER'; winner: Corner; method: SandaWinMethod; detail: string }
  | { kind: 'DECISION_REQUIRED'; detail: string };

export interface SandaEvaluation {
  sheets: SandaSheet[];
  rounds: SandaRoundResult[];
  /** Voix sur l'ensemble du combat (unité MATCH, une fois les rounds prévus disputés). */
  matchVotes: Votes | null;
  roundsWon: Score;
  /** Nombre d'événements actifs par type et par coin (athlète concerné). */
  eventCounts: Record<string, Score>;
  limit: { loser: Corner; eventCode: string; outcome: 'TECHNICAL' | 'DISQUALIFICATION' } | null;
  outcome: SandaOutcome;
  /** Événements ignorés : type inconnu du règlement ou siège de juge invalide. */
  ignoredEvents: number;
}

const zero = (): Score => ({ RED: 0, BLUE: 0 });

/** Un événement compte s'il est validé, ou enregistré quand son type ne demande pas de validation. */
export function isEventActive(event: Pick<SandaEvent, 'status'>, type: Pick<SandaEventType, 'requiresValidation'>): boolean {
  return event.status === 'VALIDATED' || (event.status === 'RECORDED' && !type.requiresValidation);
}

function compare(score: Score): Corner | 'DRAW' {
  if (score.RED > score.BLUE) return 'RED';
  if (score.BLUE > score.RED) return 'BLUE';
  return 'DRAW';
}

function voteWinner(votes: Votes, sheets: number, rule: SandaRules['decision']['voteRule']): Corner | null {
  if (rule === 'ABSOLUTE_MAJORITY') {
    if (votes.RED * 2 > sheets) return 'RED';
    if (votes.BLUE * 2 > sheets) return 'BLUE';
    return null;
  }
  if (votes.RED > votes.BLUE) return 'RED';
  if (votes.BLUE > votes.RED) return 'BLUE';
  return null;
}

function formatVotes(votes: Votes): string {
  return votes.DRAW > 0 ? `${votes.RED}-${votes.BLUE} (${votes.DRAW} nul)` : `${votes.RED}-${votes.BLUE}`;
}

export function evaluateSandaMatch(input: SandaEvaluationInput): SandaEvaluation {
  const { rules, roundsCount, completedRounds } = input;
  const types = new Map(rules.eventTypes.map((t) => [t.code, t]));
  const judges = rules.judging.mode === 'JUDGES' ? (rules.judging.judgesCount ?? 0) : 0;
  const sheets: SandaSheet[] =
    rules.judging.mode === 'TABLE'
      ? [{ seat: null, rounds: {}, total: zero() }]
      : Array.from({ length: judges }, (_, i) => ({ seat: i + 1, rounds: {}, total: zero() }));

  const eventCounts: Record<string, Score> = {};
  let ignoredEvents = 0;
  let limit: SandaEvaluation['limit'] = null;
  const limitCounters = new Map<string, number>();
  // Événements actifs avec leur type, pour les critères de départage.
  const active: { event: SandaEvent; type: SandaEventType }[] = [];

  for (const event of input.events) {
    const type = types.get(event.type);
    if (!type) {
      ignoredEvents += 1;
      continue;
    }
    if (!isEventActive(event, type)) continue;

    let targets: SandaSheet[];
    if (rules.judging.mode === 'TABLE' || type.enteredBy === 'REFEREE') {
      targets = sheets;
    } else {
      const sheet = sheets.find((s) => s.seat === event.judgeSeat);
      if (!sheet) {
        ignoredEvents += 1;
        continue;
      }
      targets = [sheet];
    }

    active.push({ event, type });
    (eventCounts[type.code] ??= zero())[event.corner] += 1;

    if (type.points > 0) {
      const to = type.beneficiary === 'SELF' ? event.corner : opposite(event.corner);
      for (const sheet of targets) {
        (sheet.rounds[event.roundNumber] ??= zero())[to] += type.points;
        sheet.total[to] += type.points;
      }
    }

    if (type.limit && !limit) {
      const key = `${type.code}|${event.corner}|${type.limit.per === 'ROUND' ? event.roundNumber : 'M'}`;
      const count = (limitCounters.get(key) ?? 0) + 1;
      limitCounters.set(key, count);
      if (count >= type.limit.atCount) {
        limit = { loser: event.corner, eventCode: type.code, outcome: type.limit.outcome };
      }
    }
  }

  const pointsIn = (sheet: SandaSheet, round: number | null): Score => {
    if (round === null) return sheet.total;
    return sheet.rounds[round] ?? zero();
  };

  const tally = (round: number | null, upTo?: number): Votes => {
    const votes: Votes = { RED: 0, BLUE: 0, DRAW: 0 };
    for (const sheet of sheets) {
      let score: Score;
      if (round !== null) score = pointsIn(sheet, round);
      else {
        score = zero();
        for (let r = 1; r <= (upTo ?? roundsCount); r += 1) {
          const s = pointsIn(sheet, r);
          score.RED += s.RED;
          score.BLUE += s.BLUE;
        }
      }
      votes[compare(score)] += 1;
    }
    return votes;
  };

  const breakTie = (list: SandaTieBreaker[], round: number | null): { winner: Corner; label: string } | null => {
    const inScope = active.filter(({ event }) => round === null || event.roundNumber === round);
    for (const tb of list) {
      let score: Score | null = null;
      let label = '';
      let prefer: 'MORE' | 'FEWER' = 'MORE';
      if (tb.type === 'FEWER_EVENTS' || tb.type === 'MORE_EVENTS') {
        score = zero();
        for (const { event } of inScope) if (event.type === tb.eventCode) score[event.corner] += 1;
        const name = types.get(tb.eventCode)?.label ?? tb.eventCode;
        prefer = tb.type === 'FEWER_EVENTS' ? 'FEWER' : 'MORE';
        label = tb.type === 'FEWER_EVENTS' ? `moins de « ${name} »` : `plus de « ${name} »`;
      } else if (tb.type === 'MORE_POINTS') {
        score = zero();
        for (const sheet of sheets) {
          const s = round === null ? sheet.total : pointsIn(sheet, round);
          score.RED += s.RED;
          score.BLUE += s.BLUE;
        }
        label = 'plus de points';
      } else {
        const red = input.weightsKg?.RED;
        const blue = input.weightsKg?.BLUE;
        if (!red || !blue) continue;
        const r = toScaled(red);
        const b = toScaled(blue);
        if (r !== b) return { winner: r < b ? 'RED' : 'BLUE', label: 'plus léger à la pesée' };
        continue;
      }
      const result = compare(score);
      if (result !== 'DRAW') {
        const winner = prefer === 'MORE' ? result : opposite(result);
        return { winner, label };
      }
    }
    return null;
  };

  const rounds: SandaRoundResult[] = [];
  const roundsWon = zero();
  let matchVotes: Votes | null = null;
  let outcome: SandaOutcome | null = null;
  const sheetWord = rules.judging.mode === 'TABLE' ? 'Points' : 'Voix des juges';
  const extraLeft = Math.max(0, roundsCount + rules.decision.extraRounds - completedRounds);

  const resolveTie = (detailPrefix: string): SandaOutcome => {
    const extra: SandaOutcome = { kind: 'CONTINUE', nextRound: completedRounds + 1 };
    if (rules.decision.extraRoundBeforeTieBreakers && extraLeft > 0) return extra;
    const tb = breakTie(rules.decision.matchTieBreakers, null);
    if (tb) return { kind: 'WINNER', winner: tb.winner, method: 'POINTS', detail: `${detailPrefix}, départage : ${tb.label}` };
    if (extraLeft > 0) return extra;
    return { kind: 'DECISION_REQUIRED', detail: `${detailPrefix} : aucun critère ne départage, décision requise` };
  };

  if (rules.decision.unit === 'ROUND') {
    for (let round = 1; round <= completedRounds; round += 1) {
      const votes = tally(round);
      let winner = voteWinner(votes, sheets.length, rules.decision.voteRule);
      let detail = `${sheetWord} : ${formatVotes(votes)}`;
      if (!winner) {
        const tb = breakTie(rules.decision.roundTieBreakers, round);
        if (tb) {
          winner = tb.winner;
          detail += `, départage : ${tb.label}`;
        } else {
          detail += ', round nul';
        }
      }
      rounds.push({ round, votes, winner, detail });
      if (winner) roundsWon[winner] += 1;
      const target = rules.decision.roundsToWin;
      if (winner && target !== null && roundsWon[winner] >= target) {
        outcome = { kind: 'WINNER', winner, method: 'POINTS', detail: `${roundsWon.RED}-${roundsWon.BLUE} aux rounds` };
        break;
      }
    }
    if (!outcome) {
      if (completedRounds < roundsCount) outcome = { kind: 'CONTINUE', nextRound: completedRounds + 1 };
      else if (roundsWon.RED !== roundsWon.BLUE) {
        const winner: Corner = roundsWon.RED > roundsWon.BLUE ? 'RED' : 'BLUE';
        outcome = { kind: 'WINNER', winner, method: 'POINTS', detail: `${roundsWon.RED}-${roundsWon.BLUE} aux rounds` };
      } else {
        outcome = resolveTie(`Égalité ${roundsWon.RED}-${roundsWon.BLUE} aux rounds`);
      }
    }
  } else if (completedRounds < roundsCount) {
    outcome = { kind: 'CONTINUE', nextRound: completedRounds + 1 };
  } else {
    // Unité MATCH : total des rounds prévus ; un round supplémentaire se juge seul.
    matchVotes = completedRounds > roundsCount ? tally(completedRounds) : tally(null, roundsCount);
    const winner = voteWinner(matchVotes, sheets.length, rules.decision.voteRule);
    const what = completedRounds > roundsCount ? `round supplémentaire ${completedRounds - roundsCount}` : 'total du combat';
    if (winner) {
      outcome = { kind: 'WINNER', winner, method: 'POINTS', detail: `${sheetWord} (${what}) : ${formatVotes(matchVotes)}` };
    } else {
      outcome = resolveTie(`Égalité (${what}) : ${formatVotes(matchVotes)}`);
    }
  }

  if (limit) {
    const type = types.get(limit.eventCode)!;
    outcome = {
      kind: 'WINNER',
      winner: opposite(limit.loser),
      method: limit.outcome,
      detail: `Limite atteinte : ${type.limit!.atCount} × « ${type.label} »${type.limit!.per === 'ROUND' ? ' dans un round' : ''}`,
    };
  }

  return { sheets, rounds, matchVotes, roundsWon, eventCounts, limit, outcome, ignoredEvents };
}
