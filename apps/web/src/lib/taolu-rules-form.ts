/**
 * Formulaire des règles de notation Taolu d'une version de règlement.
 *
 * Comme pour le Sanda, tout est saisi en texte et rien n'est pré-rempli : un
 * champ vide est envoyé tel quel et refusé par la validation, pour obliger à
 * reporter la valeur du texte officiel.
 */

export interface TaoluComponentRow {
  code: string;
  label: string;
  minScore: string;
  maxScore: string;
}

export interface TaoluDeductionRow {
  code: string;
  label: string;
  value: string;
}

export interface TaoluPanelRow {
  code: string;
  label: string;
  judgesCount: string;
  entry: string;
  minScore: string;
  maxScore: string;
  step: string;
  components: TaoluComponentRow[];
  deductionTypes: TaoluDeductionRow[];
  aggregation: string;
  dropHighest: string;
  dropLowest: string;
  agreementMin: string;
  roundingDecimals: string;
  roundingMode: string;
  weight: string;
}

export interface TaoluTieBreakerRow {
  type: string;
  panelCode: string;
}

export interface TaoluFormState {
  enabled: boolean;
  panels: TaoluPanelRow[];
  /** '' (non choisi), 'true' ou 'false' : pas de valeur implicite. */
  headJudgeRequired: string;
  headDeductionTypes: TaoluDeductionRow[];
  finalDecimals: string;
  finalMode: string;
  finalMinimum: string;
  tieBreakers: TaoluTieBreakerRow[];
  unresolvedTie: string;
}

interface StoredRounding {
  decimals: number;
  mode: string;
}

export interface StoredTaoluRules {
  panels?: {
    code: string;
    label: string;
    judgesCount: number;
    entry: string;
    minScore: string;
    maxScore: string;
    step: string;
    components?: { code: string; label: string; minScore: string; maxScore: string }[];
    deductionTypes?: { code: string; label: string; value: string }[];
    aggregation: string;
    dropHighest: number;
    dropLowest: number;
    agreementMin?: number | null;
    rounding: StoredRounding;
    weight: string;
  }[];
  headJudge: { required: boolean };
  headDeductionTypes?: { code: string; label: string; value: string }[];
  final: { rounding: StoredRounding; minimum?: string | null };
  ranking: { tieBreakers?: { type: string; panelCode?: string }[]; unresolvedTie: string };
}

const str = (value: number | string | null | undefined) => (value === null || value === undefined ? '' : String(value));

export function emptyTaoluForm(): TaoluFormState {
  return {
    enabled: false,
    panels: [],
    headJudgeRequired: '',
    headDeductionTypes: [],
    finalDecimals: '',
    finalMode: '',
    finalMinimum: '',
    tieBreakers: [],
    unresolvedTie: '',
  };
}

export function emptyPanelRow(): TaoluPanelRow {
  return {
    code: '',
    label: '',
    judgesCount: '',
    entry: '',
    minScore: '',
    maxScore: '',
    step: '',
    components: [],
    deductionTypes: [],
    aggregation: '',
    dropHighest: '',
    dropLowest: '',
    agreementMin: '',
    roundingDecimals: '',
    roundingMode: '',
    weight: '',
  };
}

const deductionRow = (d: { code: string; label: string; value: string }): TaoluDeductionRow => ({ code: d.code, label: d.label, value: d.value });

export function taoluFormFromConfig(rules: StoredTaoluRules | null | undefined): TaoluFormState {
  if (!rules) return emptyTaoluForm();
  return {
    enabled: true,
    panels: (rules.panels ?? []).map((p) => ({
      code: p.code,
      label: p.label,
      judgesCount: str(p.judgesCount),
      entry: p.entry,
      minScore: str(p.minScore),
      maxScore: str(p.maxScore),
      step: str(p.step),
      components: (p.components ?? []).map((c) => ({ code: c.code, label: c.label, minScore: str(c.minScore), maxScore: str(c.maxScore) })),
      deductionTypes: (p.deductionTypes ?? []).map(deductionRow),
      aggregation: p.aggregation,
      dropHighest: str(p.dropHighest),
      dropLowest: str(p.dropLowest),
      agreementMin: str(p.agreementMin),
      roundingDecimals: str(p.rounding.decimals),
      roundingMode: p.rounding.mode,
      weight: str(p.weight),
    })),
    headJudgeRequired: rules.headJudge.required ? 'true' : 'false',
    headDeductionTypes: (rules.headDeductionTypes ?? []).map(deductionRow),
    finalDecimals: str(rules.final.rounding.decimals),
    finalMode: rules.final.rounding.mode,
    finalMinimum: str(rules.final.minimum),
    tieBreakers: (rules.ranking.tieBreakers ?? []).map((t) => ({ type: t.type, panelCode: t.panelCode ?? '' })),
    unresolvedTie: rules.ranking.unresolvedTie,
  };
}

/** Entier obligatoire : un champ vide reste vide (la validation le signale). */
function requiredInteger(value: string): number | string {
  const trimmed = value.trim();
  if (trimmed === '') return '';
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : trimmed;
}

const choice = (value: string) => (value === '' ? undefined : value);
const decimal = (value: string) => value.trim();

export function taoluConfigFromForm(s: TaoluFormState) {
  if (!s.enabled) return null;
  return {
    panels: s.panels.map((p) => ({
      code: p.code,
      label: p.label,
      judgesCount: requiredInteger(p.judgesCount),
      entry: choice(p.entry),
      minScore: decimal(p.minScore),
      maxScore: decimal(p.maxScore),
      step: decimal(p.step),
      components: p.entry === 'COMPONENTS' ? p.components.map((c) => ({ code: c.code, label: c.label, minScore: decimal(c.minScore), maxScore: decimal(c.maxScore) })) : [],
      deductionTypes: p.entry === 'DEDUCTIONS' ? p.deductionTypes.map((d) => ({ code: d.code, label: d.label, value: decimal(d.value) })) : [],
      aggregation: choice(p.aggregation),
      dropHighest: p.aggregation === 'AGREEMENT' || p.aggregation === 'MEDIAN' ? 0 : requiredInteger(p.dropHighest),
      dropLowest: p.aggregation === 'AGREEMENT' || p.aggregation === 'MEDIAN' ? 0 : requiredInteger(p.dropLowest),
      agreementMin: p.aggregation === 'AGREEMENT' ? requiredInteger(p.agreementMin) : null,
      rounding: { decimals: requiredInteger(p.roundingDecimals), mode: choice(p.roundingMode) },
      weight: decimal(p.weight),
    })),
    headJudge: { required: s.headJudgeRequired === '' ? undefined : s.headJudgeRequired === 'true' },
    headDeductionTypes: s.headDeductionTypes.map((d) => ({ code: d.code, label: d.label, value: decimal(d.value) })),
    final: {
      rounding: { decimals: requiredInteger(s.finalDecimals), mode: choice(s.finalMode) },
      minimum: s.finalMinimum.trim() === '' ? null : decimal(s.finalMinimum),
    },
    ranking: {
      tieBreakers: s.tieBreakers.map((t) => (t.type === 'FEWER_HEAD_DEDUCTIONS' ? { type: t.type } : { type: choice(t.type), panelCode: t.panelCode })),
      unresolvedTie: choice(s.unresolvedTie),
    },
  };
}

export const TAOLU_ENTRY_LABELS: Record<string, string> = {
  SCORE: 'Une note par juge',
  COMPONENTS: 'Plusieurs composantes par juge (additionnées)',
  DEDUCTIONS: 'Déductions relevées par chaque juge (note maximale moins déductions)',
};

export const TAOLU_AGGREGATION_LABELS: Record<string, string> = {
  AVERAGE: 'Moyenne des notes retenues',
  MEDIAN: 'Médiane',
  SUM: 'Somme des notes retenues',
  AGREEMENT: 'Déductions retenues si plusieurs juges les relèvent',
};

export const ROUNDING_MODE_LABELS: Record<string, string> = {
  HALF_UP: 'Au plus proche (5 arrondi au-dessus)',
  HALF_EVEN: 'Au plus proche (5 arrondi au pair)',
  TRUNCATE: 'Troncature (décimales en trop supprimées)',
};

export const TAOLU_TIE_BREAKER_LABELS: Record<string, string> = {
  PANEL_HIGHER: 'Meilleure note du groupe…',
  EXCLUDED_AVERAGE_HIGHER: 'Meilleure moyenne des notes exclues du groupe…',
  EXCLUDED_LOWEST_HIGHER: 'Meilleure note basse exclue du groupe…',
  EXCLUDED_HIGHEST_HIGHER: 'Meilleure note haute exclue du groupe…',
  ALL_SCORES_AVERAGE_HIGHER: 'Meilleure moyenne de toutes les notes du groupe…',
  FEWER_HEAD_DEDUCTIONS: 'Moins de déductions du juge-arbitre',
};

export const TAOLU_UNRESOLVED_TIE_LABELS: Record<string, string> = {
  SHARED: 'Ex aequo (même rang)',
  DECISION: 'Décision de la direction de compétition',
};
