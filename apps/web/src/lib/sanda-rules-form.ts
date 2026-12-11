/**
 * Formulaire des règles de combat Sanda d'une version de règlement.
 *
 * Tout est saisi en texte et converti à l'enregistrement. Aucune valeur n'est
 * proposée par défaut : un champ vide est envoyé tel quel et refusé par la
 * validation, pour obliger à reporter la valeur du texte officiel.
 */

export interface SandaOverrideRow {
  ageCategoryCode: string;
  roundsCount: string;
  roundDurationSec: string;
  restDurationSec: string;
}

export interface SandaEventRow {
  code: string;
  label: string;
  kind: string;
  enteredBy: string;
  points: string;
  beneficiary: string;
  requiresValidation: boolean;
  limitEnabled: boolean;
  limitAtCount: string;
  limitPer: string;
  limitOutcome: string;
}

export interface SandaTieBreakerRow {
  type: string;
  eventCode: string;
}

export interface SandaFormState {
  enabled: boolean;
  roundsCount: string;
  roundDurationSec: string;
  restDurationSec: string;
  overrides: SandaOverrideRow[];
  judgingMode: string;
  judgesCount: string;
  eventTypes: SandaEventRow[];
  unit: string;
  voteRule: string;
  roundsToWin: string;
  extraRounds: string;
  extraRoundBeforeTieBreakers: boolean;
  roundTieBreakers: SandaTieBreakerRow[];
  matchTieBreakers: SandaTieBreakerRow[];
  thirdPlace: string;
}

interface StoredTieBreaker {
  type: string;
  eventCode?: string;
}

export interface StoredSandaRules {
  timing: { roundsCount: number; roundDurationSec: number; restDurationSec: number };
  timingOverrides?: { ageCategoryCode: string; roundsCount: number | null; roundDurationSec: number | null; restDurationSec: number | null }[];
  judging: { mode: string; judgesCount: number | null };
  eventTypes?: {
    code: string;
    label: string;
    kind: string;
    enteredBy: string;
    points: number;
    beneficiary: string;
    requiresValidation: boolean;
    limit: { atCount: number; per: string; outcome: string } | null;
  }[];
  decision: {
    unit: string;
    voteRule: string;
    roundsToWin: number | null;
    extraRounds: number;
    extraRoundBeforeTieBreakers: boolean;
    roundTieBreakers?: StoredTieBreaker[];
    matchTieBreakers?: StoredTieBreaker[];
  };
  bracket: { thirdPlace: string };
}

const str = (value: number | null | undefined) => (value === null || value === undefined ? '' : String(value));

export function emptySandaForm(): SandaFormState {
  return {
    enabled: false,
    roundsCount: '',
    roundDurationSec: '',
    restDurationSec: '',
    overrides: [],
    judgingMode: '',
    judgesCount: '',
    eventTypes: [],
    unit: '',
    voteRule: '',
    roundsToWin: '',
    extraRounds: '',
    extraRoundBeforeTieBreakers: false,
    roundTieBreakers: [],
    matchTieBreakers: [],
    thirdPlace: '',
  };
}

export function emptyEventRow(): SandaEventRow {
  return {
    code: '',
    label: '',
    kind: '',
    enteredBy: '',
    points: '',
    beneficiary: '',
    requiresValidation: false,
    limitEnabled: false,
    limitAtCount: '',
    limitPer: '',
    limitOutcome: '',
  };
}

const tieBreakerRow = (t: StoredTieBreaker): SandaTieBreakerRow => ({ type: t.type, eventCode: t.eventCode ?? '' });

export function sandaFormFromConfig(rules: StoredSandaRules | null | undefined): SandaFormState {
  if (!rules) return emptySandaForm();
  return {
    enabled: true,
    roundsCount: str(rules.timing.roundsCount),
    roundDurationSec: str(rules.timing.roundDurationSec),
    restDurationSec: str(rules.timing.restDurationSec),
    overrides: (rules.timingOverrides ?? []).map((o) => ({
      ageCategoryCode: o.ageCategoryCode,
      roundsCount: str(o.roundsCount),
      roundDurationSec: str(o.roundDurationSec),
      restDurationSec: str(o.restDurationSec),
    })),
    judgingMode: rules.judging.mode,
    judgesCount: str(rules.judging.judgesCount),
    eventTypes: (rules.eventTypes ?? []).map((e) => ({
      code: e.code,
      label: e.label,
      kind: e.kind,
      enteredBy: e.enteredBy,
      points: str(e.points),
      beneficiary: e.beneficiary,
      requiresValidation: e.requiresValidation,
      limitEnabled: e.limit !== null,
      limitAtCount: str(e.limit?.atCount),
      limitPer: e.limit?.per ?? '',
      limitOutcome: e.limit?.outcome ?? '',
    })),
    unit: rules.decision.unit,
    voteRule: rules.decision.voteRule,
    roundsToWin: str(rules.decision.roundsToWin),
    extraRounds: str(rules.decision.extraRounds),
    extraRoundBeforeTieBreakers: rules.decision.extraRoundBeforeTieBreakers,
    roundTieBreakers: (rules.decision.roundTieBreakers ?? []).map(tieBreakerRow),
    matchTieBreakers: (rules.decision.matchTieBreakers ?? []).map(tieBreakerRow),
    thirdPlace: rules.bracket.thirdPlace,
  };
}

/** Nombre obligatoire : un champ vide reste vide (la validation le signale). */
function requiredNumber(value: string): number | string {
  const trimmed = value.trim();
  if (trimmed === '') return '';
  const n = Number(trimmed.replace(',', '.'));
  return Number.isFinite(n) ? n : trimmed;
}

function optionalNumber(value: string): number | string | null {
  return value.trim() === '' ? null : requiredNumber(value);
}

const choice = (value: string) => (value === '' ? undefined : value);

function tieBreakerBody(row: SandaTieBreakerRow) {
  if (row.type === 'FEWER_EVENTS' || row.type === 'MORE_EVENTS') return { type: row.type, eventCode: row.eventCode };
  return { type: choice(row.type) };
}

export function sandaConfigFromForm(s: SandaFormState) {
  if (!s.enabled) return null;
  return {
    timing: {
      roundsCount: requiredNumber(s.roundsCount),
      roundDurationSec: requiredNumber(s.roundDurationSec),
      restDurationSec: requiredNumber(s.restDurationSec),
    },
    timingOverrides: s.overrides.map((o) => ({
      ageCategoryCode: o.ageCategoryCode,
      roundsCount: optionalNumber(o.roundsCount),
      roundDurationSec: optionalNumber(o.roundDurationSec),
      restDurationSec: optionalNumber(o.restDurationSec),
    })),
    judging: {
      mode: choice(s.judgingMode),
      judgesCount: s.judgingMode === 'TABLE' ? null : optionalNumber(s.judgesCount),
    },
    eventTypes: s.eventTypes.map((e) => ({
      code: e.code,
      label: e.label,
      kind: choice(e.kind),
      enteredBy: choice(e.enteredBy),
      points: requiredNumber(e.points),
      beneficiary: choice(e.beneficiary),
      requiresValidation: e.requiresValidation,
      limit: e.limitEnabled
        ? { atCount: requiredNumber(e.limitAtCount), per: choice(e.limitPer), outcome: choice(e.limitOutcome) }
        : null,
    })),
    decision: {
      unit: choice(s.unit),
      voteRule: choice(s.voteRule),
      roundsToWin: s.unit === 'MATCH' ? null : optionalNumber(s.roundsToWin),
      extraRounds: requiredNumber(s.extraRounds),
      extraRoundBeforeTieBreakers: s.extraRoundBeforeTieBreakers,
      roundTieBreakers: s.unit === 'MATCH' ? [] : s.roundTieBreakers.map(tieBreakerBody),
      matchTieBreakers: s.matchTieBreakers.map(tieBreakerBody),
    },
    bracket: { thirdPlace: choice(s.thirdPlace) },
  };
}

export const SANDA_EVENT_KIND_LABELS: Record<string, string> = {
  SCORE: 'Technique (points)',
  PENALTY: 'Pénalité',
  COUNT: 'Compte / constat',
  INFO: 'Information',
};

export const SANDA_ENTERED_BY_LABELS: Record<string, string> = {
  JUDGE: 'Juges de côté',
  REFEREE: 'Arbitre / table',
};

export const SANDA_BENEFICIARY_LABELS: Record<string, string> = {
  SELF: 'À l’athlète désigné',
  OPPONENT: 'À son adversaire',
};

export const SANDA_LIMIT_PER_LABELS: Record<string, string> = { ROUND: 'par round', MATCH: 'par combat' };

export const SANDA_LIMIT_OUTCOME_LABELS: Record<string, string> = {
  TECHNICAL: 'Victoire technique de l’adversaire',
  DISQUALIFICATION: 'Disqualification',
};

export const SANDA_JUDGING_MODE_LABELS: Record<string, string> = {
  JUDGES: 'Une feuille par juge de côté',
  TABLE: 'Feuille unique tenue par la table',
};

export const SANDA_UNIT_LABELS: Record<string, string> = {
  ROUND: 'Aux rounds gagnés',
  MATCH: 'Au total des points du combat',
};

export const SANDA_VOTE_RULE_LABELS: Record<string, string> = {
  PLURALITY: 'Plus de voix que l’adversaire',
  ABSOLUTE_MAJORITY: 'Majorité absolue des feuilles',
};

export const SANDA_TIE_BREAKER_LABELS: Record<string, string> = {
  FEWER_EVENTS: 'Le moins d’événements du type…',
  MORE_EVENTS: 'Le plus d’événements du type…',
  MORE_POINTS: 'Le plus de points',
  LIGHTER_WEIGHT: 'Le plus léger à la pesée',
};

export const SANDA_THIRD_PLACE_LABELS: Record<string, string> = {
  MATCH: 'Combat pour la 3e place',
  SHARED: 'Deux médailles de bronze',
  NONE: 'Pas de 3e place',
};
