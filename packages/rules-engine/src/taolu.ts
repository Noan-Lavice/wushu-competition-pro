import { z } from 'zod';
import { createRandom, shuffle } from './brackets.js';
import { ruleCodeSchema } from './codes.js';
import { formatScaled, type RoundingMode, roundRatio, roundScaled, toScaled } from './rounding.js';
import type { RuleIssue } from './sanda.js';

/**
 * Règles de notation Taolu d'une version de règlement, et calcul des notes.
 *
 * Les règlements ne suivent pas tous la même structure : le jury est décrit
 * par groupes de juges (par exemple A, B, C quand le règlement les prévoit, ou
 * un seul groupe). Pour chaque groupe, l'organisateur choisit la façon de
 * saisir (note, composantes, déductions), la façon de combiner les notes des
 * juges (moyenne avec ou sans les notes extrêmes, médiane, somme, déductions
 * retenues par plusieurs juges), l'arrondi et la pondération. Aucune valeur
 * n'a de valeur par défaut.
 *
 * Tous les calculs sont faits en décimal exact (voir rounding.ts) : mêmes
 * notes, même résultat, sans erreur de flottant.
 */

/** Nombre décimal positif saisi avec un point ou une virgule (trois décimales au plus). */
export const scoreDecimalSchema = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).trim().replace(',', '.'))
  .refine((value) => /^\d{1,3}(\.\d{1,3})?$/.test(value), {
    message: 'Nombre invalide (ex. 10 ou 8,5 ; trois décimales au plus)',
  })
  .transform((value) => formatScaled(toScaled(value)));

const roundingSchema = z.object({
  decimals: z.number().int().min(0).max(3),
  mode: z.enum(['HALF_UP', 'HALF_EVEN', 'TRUNCATE']),
});

export const TAOLU_ENTRY_MODES = ['SCORE', 'COMPONENTS', 'DEDUCTIONS'] as const;
export type TaoluEntryMode = (typeof TAOLU_ENTRY_MODES)[number];

export const TAOLU_AGGREGATIONS = ['AVERAGE', 'MEDIAN', 'SUM', 'AGREEMENT'] as const;
export type TaoluAggregation = (typeof TAOLU_AGGREGATIONS)[number];

const labelSchema = z.string().trim().min(1, { message: 'Libellé requis' }).max(80);

export const taoluComponentSchema = z.object({
  code: ruleCodeSchema,
  label: labelSchema,
  minScore: scoreDecimalSchema,
  maxScore: scoreDecimalSchema,
});

export const taoluDeductionTypeSchema = z.object({
  code: ruleCodeSchema,
  label: labelSchema,
  value: scoreDecimalSchema,
});

export const taoluPanelSchema = z.object({
  /** Code du groupe de juges (ex. A, B, C, ou J pour un jury unique). */
  code: ruleCodeSchema,
  label: labelSchema,
  judgesCount: z.number().int().min(1).max(15),
  /**
   * SCORE : chaque juge donne une note ; COMPONENTS : chaque juge note plusieurs
   * composantes, sa note est leur somme ; DEDUCTIONS : chaque juge relève des
   * déductions, sa note est la note maximale moins ses déductions.
   */
  entry: z.enum(TAOLU_ENTRY_MODES),
  /** Bornes de la note d'un juge (pour les déductions : plancher et note de départ). */
  minScore: scoreDecimalSchema,
  maxScore: scoreDecimalSchema,
  /** Pas de saisie (ex. 0,01) : une note doit en être un multiple. */
  step: scoreDecimalSchema,
  components: z.array(taoluComponentSchema).max(10).default([]),
  deductionTypes: z.array(taoluDeductionTypeSchema).max(60).default([]),
  /**
   * AVERAGE : moyenne (après exclusion des notes extrêmes) ; MEDIAN : médiane ;
   * SUM : somme (après exclusion) ; AGREEMENT : une déduction n'est retenue que
   * si au moins `agreementMin` juges du groupe l'ont relevée.
   */
  aggregation: z.enum(TAOLU_AGGREGATIONS),
  dropHighest: z.number().int().min(0).max(5),
  dropLowest: z.number().int().min(0).max(5),
  agreementMin: z.number().int().min(1).max(15).nullable().default(null),
  /** Arrondi de la note du groupe. */
  rounding: roundingSchema,
  /** Coefficient appliqué à la note du groupe dans la note finale. */
  weight: scoreDecimalSchema,
});

export const taoluTieBreakerSchema = z.discriminatedUnion('type', [
  /** Meilleure note du groupe. */
  z.object({ type: z.literal('PANEL_HIGHER'), panelCode: ruleCodeSchema }),
  /** Meilleure moyenne des notes exclues du groupe. */
  z.object({ type: z.literal('EXCLUDED_AVERAGE_HIGHER'), panelCode: ruleCodeSchema }),
  /** Meilleure des notes basses exclues (la plus basse exclue la plus haute). */
  z.object({ type: z.literal('EXCLUDED_LOWEST_HIGHER'), panelCode: ruleCodeSchema }),
  /** Meilleure des notes hautes exclues. */
  z.object({ type: z.literal('EXCLUDED_HIGHEST_HIGHER'), panelCode: ruleCodeSchema }),
  /** Meilleure moyenne de toutes les notes du groupe, exclues comprises. */
  z.object({ type: z.literal('ALL_SCORES_AVERAGE_HIGHER'), panelCode: ruleCodeSchema }),
  /** Moins de déductions du juge-arbitre. */
  z.object({ type: z.literal('FEWER_HEAD_DEDUCTIONS') }),
]);

export const taoluRulesSchema = z.object({
  panels: z.array(taoluPanelSchema).max(6).default([]),
  headJudge: z.object({
    /** Un juge-arbitre doit être en place sur l'aire pour commencer un passage. */
    required: z.boolean(),
  }),
  /** Déductions du juge-arbitre (temps, tenue, ...), retirées de la note finale. */
  headDeductionTypes: z.array(taoluDeductionTypeSchema).max(60).default([]),
  final: z.object({
    rounding: roundingSchema,
    /** Plancher de la note finale (null : aucun). */
    minimum: scoreDecimalSchema.nullable().default(null),
  }),
  ranking: z.object({
    tieBreakers: z.array(taoluTieBreakerSchema).max(10).default([]),
    /** Égalité qui subsiste : ex aequo (SHARED) ou décision de la direction de compétition (DECISION). */
    unresolvedTie: z.enum(['SHARED', 'DECISION']),
  }),
});

export type TaoluRules = z.infer<typeof taoluRulesSchema>;
export type TaoluRulesInput = z.input<typeof taoluRulesSchema>;
export type TaoluPanel = z.infer<typeof taoluPanelSchema>;
export type TaoluComponent = z.infer<typeof taoluComponentSchema>;
export type TaoluDeductionType = z.infer<typeof taoluDeductionTypeSchema>;
export type TaoluTieBreaker = z.infer<typeof taoluTieBreakerSchema>;

const scaled = (value: string): bigint => toScaled(value);
const ZERO = 0n;

/** Contrôles de cohérence entre les champs des règles Taolu. */
export function taoluRulesIssues(rules: TaoluRules): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const panelCodes = new Set<string>();
  const dropping = new Set<string>();

  rules.panels.forEach((panel, index) => {
    const at = (...path: (string | number)[]) => ['panels', index, ...path];
    if (panelCodes.has(panel.code)) issues.push({ path: at('code'), message: `Code de groupe en double : ${panel.code}` });
    panelCodes.add(panel.code);

    const min = scaled(panel.minScore);
    const max = scaled(panel.maxScore);
    if (min >= max) issues.push({ path: at('maxScore'), message: 'La note maximale doit dépasser la note minimale' });
    if (scaled(panel.step) === ZERO) issues.push({ path: at('step'), message: 'Le pas de saisie doit être positif' });
    if (scaled(panel.weight) === ZERO) issues.push({ path: at('weight'), message: 'Le coefficient doit être positif' });

    if (panel.entry === 'COMPONENTS') {
      if (panel.components.length === 0) issues.push({ path: at('components'), message: 'Ajoutez au moins une composante' });
      const codes = new Set<string>();
      let sumMax = ZERO;
      panel.components.forEach((component, ci) => {
        if (codes.has(component.code)) issues.push({ path: at('components', ci, 'code'), message: `Composante en double : ${component.code}` });
        codes.add(component.code);
        if (scaled(component.minScore) >= scaled(component.maxScore)) {
          issues.push({ path: at('components', ci, 'maxScore'), message: 'Le maximum doit dépasser le minimum' });
        }
        sumMax += scaled(component.maxScore);
      });
      if (panel.components.length > 0 && sumMax > max) {
        issues.push({
          path: at('components'),
          message: `La somme des maximums des composantes (${formatScaled(sumMax)}) dépasse la note maximale du groupe (${panel.maxScore})`,
        });
      }
    } else if (panel.components.length > 0) {
      issues.push({ path: at('components'), message: 'Les composantes ne servent qu’avec la saisie par composantes' });
    }

    if (panel.entry === 'DEDUCTIONS') {
      if (panel.deductionTypes.length === 0) issues.push({ path: at('deductionTypes'), message: 'Ajoutez au moins un type de déduction' });
      const codes = new Set<string>();
      panel.deductionTypes.forEach((type, di) => {
        if (codes.has(type.code)) issues.push({ path: at('deductionTypes', di, 'code'), message: `Déduction en double : ${type.code}` });
        codes.add(type.code);
        if (scaled(type.value) === ZERO) issues.push({ path: at('deductionTypes', di, 'value'), message: 'La valeur doit être positive' });
      });
    } else if (panel.deductionTypes.length > 0) {
      issues.push({ path: at('deductionTypes'), message: 'Les déductions des juges ne servent qu’avec la saisie par déductions' });
    }

    const drops = panel.dropHighest + panel.dropLowest;
    if (drops > 0) dropping.add(panel.code);
    if (drops >= panel.judgesCount) {
      issues.push({ path: at('dropLowest'), message: 'Il doit rester au moins une note après exclusion des notes extrêmes' });
    }
    if (panel.aggregation === 'AGREEMENT') {
      if (panel.entry !== 'DEDUCTIONS') issues.push({ path: at('aggregation'), message: 'L’accord des juges ne s’applique qu’à la saisie par déductions' });
      if (panel.agreementMin === null) issues.push({ path: at('agreementMin'), message: 'Indiquez le nombre de juges qui doivent relever la même déduction' });
      else if (panel.agreementMin > panel.judgesCount) issues.push({ path: at('agreementMin'), message: 'Plus de juges que le groupe n’en compte' });
      if (drops > 0) issues.push({ path: at('dropLowest'), message: 'Pas d’exclusion de notes avec l’accord des juges' });
    } else if (panel.agreementMin !== null) {
      issues.push({ path: at('agreementMin'), message: 'Sans objet hors accord des juges' });
    }
    if (panel.aggregation === 'MEDIAN' && drops > 0) {
      issues.push({ path: at('dropLowest'), message: 'Pas d’exclusion de notes avec la médiane' });
    }
  });

  const headCodes = new Set<string>();
  rules.headDeductionTypes.forEach((type, index) => {
    if (headCodes.has(type.code)) issues.push({ path: ['headDeductionTypes', index, 'code'], message: `Déduction en double : ${type.code}` });
    headCodes.add(type.code);
    if (scaled(type.value) === ZERO) issues.push({ path: ['headDeductionTypes', index, 'value'], message: 'La valeur doit être positive' });
  });

  rules.ranking.tieBreakers.forEach((tb, index) => {
    if (tb.type === 'FEWER_HEAD_DEDUCTIONS') return;
    if (!panelCodes.has(tb.panelCode)) {
      issues.push({ path: ['ranking', 'tieBreakers', index, 'panelCode'], message: `Groupe de juges inconnu : ${tb.panelCode}` });
    } else if (tb.type.startsWith('EXCLUDED_') && !dropping.has(tb.panelCode)) {
      issues.push({ path: ['ranking', 'tieBreakers', index, 'panelCode'], message: `Le groupe ${tb.panelCode} n’exclut aucune note` });
    }
  });
  return issues;
}

/** Ce qui empêche de valider une version Taolu (en plus des points à valider). */
export function taoluBlockers(rules: TaoluRules | null): string[] {
  if (!rules) return ['Les règles de notation Taolu (jury, notes, calcul) doivent être renseignées'];
  if (rules.panels.length === 0) return ['Taolu : il faut au moins un groupe de juges'];
  return [];
}

// -----------------------------------------------------------------------------
// Saisie d'un juge
// -----------------------------------------------------------------------------

export interface TaoluEntryInput {
  score?: string | null;
  components?: Record<string, string> | null;
  deductions?: readonly string[] | null;
}

export type TaoluEntryCheck = { ok: true; judgeScore: string; deductionsTotal: string | null } | { ok: false; error: string };

function parseDecimal(value: string | null | undefined): bigint | null {
  if (value === null || value === undefined) return null;
  try {
    const result = toScaled(value.replace(',', '.'));
    return result < ZERO ? null : result;
  } catch {
    return null;
  }
}

/** Contrôle la saisie d'un juge et calcule sa note (sans arrondi : la saisie respecte déjà le pas). */
export function checkTaoluEntry(panel: TaoluPanel, entry: TaoluEntryInput): TaoluEntryCheck {
  const min = scaled(panel.minScore);
  const max = scaled(panel.maxScore);
  const step = scaled(panel.step);
  const onStep = (value: bigint) => step === ZERO || value % step === ZERO;

  if (panel.entry === 'SCORE') {
    const value = parseDecimal(entry.score);
    if (value === null) return { ok: false, error: 'Note invalide' };
    if (value < min || value > max) return { ok: false, error: `La note doit être comprise entre ${panel.minScore} et ${panel.maxScore}` };
    if (!onStep(value)) return { ok: false, error: `La note doit être un multiple de ${panel.step}` };
    return { ok: true, judgeScore: formatScaled(value), deductionsTotal: null };
  }

  if (panel.entry === 'COMPONENTS') {
    const given = entry.components ?? {};
    const known = new Set(panel.components.map((c) => c.code));
    const unknown = Object.keys(given).find((code) => !known.has(code));
    if (unknown) return { ok: false, error: `Composante inconnue : ${unknown}` };
    let sum = ZERO;
    for (const component of panel.components) {
      const value = parseDecimal(given[component.code]);
      if (value === null) return { ok: false, error: `Note manquante ou invalide : ${component.label}` };
      if (value < scaled(component.minScore) || value > scaled(component.maxScore)) {
        return { ok: false, error: `${component.label} : entre ${component.minScore} et ${component.maxScore}` };
      }
      if (!onStep(value)) return { ok: false, error: `${component.label} : multiple de ${panel.step}` };
      sum += value;
    }
    if (sum < min || sum > max) return { ok: false, error: `Le total doit être compris entre ${panel.minScore} et ${panel.maxScore}` };
    return { ok: true, judgeScore: formatScaled(sum), deductionsTotal: null };
  }

  const values = new Map(panel.deductionTypes.map((t) => [t.code, scaled(t.value)]));
  const list = entry.deductions ?? [];
  if (list.length > 100) return { ok: false, error: 'Trop de déductions' };
  let total = ZERO;
  for (const code of list) {
    const value = values.get(code);
    if (value === undefined) return { ok: false, error: `Déduction inconnue : ${code}` };
    total += value;
  }
  const score = max - total < min ? min : max - total;
  return { ok: true, judgeScore: formatScaled(score), deductionsTotal: formatScaled(total) };
}

// -----------------------------------------------------------------------------
// Calcul de la note d'un passage
// -----------------------------------------------------------------------------

export interface TaoluJudgeEntry extends TaoluEntryInput {
  panelCode: string;
  seat: number;
}

export interface TaoluJudgeResult {
  seat: number;
  /** Note du juge (null : saisie invalide au regard des règles). */
  score: string | null;
  /** Note écartée (note extrême). */
  excluded: boolean;
  error: string | null;
}

export interface TaoluAgreedDeduction {
  code: string;
  label: string;
  /** Nombre de fois où la déduction est retenue. */
  count: number;
  value: string;
}

export interface TaoluPanelResult {
  code: string;
  label: string;
  weight: string;
  expected: number;
  missingSeats: number[];
  judges: TaoluJudgeResult[];
  agreedDeductions: TaoluAgreedDeduction[] | null;
  /** Valeur avant arrondi (tronquée à 6 décimales, pour l'affichage). */
  raw: string | null;
  /** Note du groupe arrondie. */
  score: string | null;
  /** Note du groupe multipliée par son coefficient. */
  weighted: string | null;
  /** Explication du calcul, en français. */
  detail: string;
}

export interface TaoluAppliedDeduction {
  code: string;
  label: string;
  value: string;
}

export interface TaoluScoreResult {
  /** Toutes les notes attendues sont arrivées. */
  complete: boolean;
  panels: TaoluPanelResult[];
  headDeductions: TaoluAppliedDeduction[];
  headDeductionsTotal: string;
  /** Somme des notes de groupe pondérées. */
  subtotal: string | null;
  final: string | null;
  /** Valeurs utilisées pour départager les égalités (6 décimales). */
  metrics: Record<string, string | null>;
  /** Saisies ignorées : groupe inconnu ou siège hors du jury prévu. */
  ignored: number;
}

const ROUNDING_LABELS: Record<RoundingMode, string> = {
  HALF_UP: 'arrondi au plus proche',
  HALF_EVEN: 'arrondi au pair le plus proche',
  TRUNCATE: 'tronqué',
};

function decimalsLabel(decimals: number): string {
  return decimals === 0 ? "à l'unité" : `à ${decimals} décimale${decimals > 1 ? 's' : ''}`;
}

const fr = (value: string) => value.replace('.', ',');

function average(values: readonly bigint[]): bigint | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, ZERO) / BigInt(values.length);
}

/** Sièges classés : les notes exclues sont les plus hautes et les plus basses (siège en cas d'égalité). */
function splitExtremes(judges: { seat: number; value: bigint }[], dropHighest: number, dropLowest: number) {
  const sorted = [...judges].sort((a, b) => (a.value === b.value ? a.seat - b.seat : a.value < b.value ? -1 : 1));
  const low = sorted.slice(0, dropLowest);
  const high = dropHighest > 0 ? sorted.slice(sorted.length - dropHighest) : [];
  const excluded = new Set([...low, ...high].map((j) => j.seat));
  return { kept: sorted.filter((j) => !excluded.has(j.seat)), low, high, excluded };
}

function computePanel(panel: TaoluPanel, entries: TaoluJudgeEntry[], metrics: Record<string, string | null>): TaoluPanelResult {
  const bySeat = new Map<number, TaoluJudgeEntry>();
  for (const entry of entries) if (entry.seat >= 1 && entry.seat <= panel.judgesCount) bySeat.set(entry.seat, entry);
  const missingSeats: number[] = [];
  for (let seat = 1; seat <= panel.judgesCount; seat += 1) if (!bySeat.has(seat)) missingSeats.push(seat);

  const judges: TaoluJudgeResult[] = [];
  const valid: { seat: number; value: bigint }[] = [];
  for (const [seat, entry] of [...bySeat.entries()].sort((a, b) => a[0] - b[0])) {
    const check = checkTaoluEntry(panel, entry);
    if (check.ok) {
      judges.push({ seat, score: check.judgeScore, excluded: false, error: null });
      valid.push({ seat, value: scaled(check.judgeScore) });
    } else {
      judges.push({ seat, score: null, excluded: false, error: check.error });
    }
  }

  const base = {
    code: panel.code,
    label: panel.label,
    weight: panel.weight,
    expected: panel.judgesCount,
    missingSeats,
    judges,
  };
  const complete = missingSeats.length === 0 && valid.length === panel.judgesCount;
  const { decimals, mode } = panel.rounding;
  const roundingText = `${ROUNDING_LABELS[mode]} ${decimalsLabel(decimals)}`;

  for (const key of ['PANEL', 'EXCLUDED_AVG', 'EXCLUDED_LOW', 'EXCLUDED_HIGH', 'ALL_AVG']) metrics[`${key}:${panel.code}`] = null;
  if (!complete) {
    return { ...base, agreedDeductions: null, raw: null, score: null, weighted: null, detail: `En attente de ${panel.judgesCount - valid.length} note(s)` };
  }

  metrics[`ALL_AVG:${panel.code}`] = formatScaled(average(valid.map((j) => j.value))!);
  let raw: bigint;
  let rounded: bigint;
  let detail: string;
  let agreedDeductions: TaoluAgreedDeduction[] | null = null;

  if (panel.aggregation === 'AGREEMENT') {
    const threshold = panel.agreementMin ?? panel.judgesCount;
    agreedDeductions = [];
    let total = ZERO;
    for (const type of panel.deductionTypes) {
      const counts = [...bySeat.values()].map((e) => (e.deductions ?? []).filter((c) => c === type.code).length).sort((a, b) => b - a);
      const count = counts[threshold - 1] ?? 0;
      if (count > 0) {
        agreedDeductions.push({ code: type.code, label: type.label, count, value: formatScaled(scaled(type.value) * BigInt(count)) });
        total += scaled(type.value) * BigInt(count);
      }
    }
    const min = scaled(panel.minScore);
    const max = scaled(panel.maxScore);
    raw = max - total < min ? min : max - total;
    rounded = roundScaled(raw, decimals, mode);
    detail = `${fr(panel.maxScore)} moins les déductions relevées par au moins ${threshold} juge(s) (${fr(formatScaled(total))})`;
  } else {
    const { kept, low, high, excluded } = splitExtremes(valid, panel.dropHighest, panel.dropLowest);
    for (const judge of judges) judge.excluded = excluded.has(judge.seat);
    const excludedValues = [...low, ...high].map((j) => j.value);
    if (excludedValues.length > 0) {
      metrics[`EXCLUDED_AVG:${panel.code}`] = formatScaled(average(excludedValues)!);
      metrics[`EXCLUDED_LOW:${panel.code}`] = formatScaled(excludedValues.reduce((a, b) => (a < b ? a : b)));
      metrics[`EXCLUDED_HIGH:${panel.code}`] = formatScaled(excludedValues.reduce((a, b) => (a > b ? a : b)));
    }
    const values = kept.map((j) => j.value);
    const sum = values.reduce((a, b) => a + b, ZERO);
    const dropText =
      excluded.size > 0
        ? ` (sans ${[panel.dropHighest > 0 ? `${panel.dropHighest === 1 ? 'la note la plus haute' : `les ${panel.dropHighest} plus hautes`}` : null, panel.dropLowest > 0 ? `${panel.dropLowest === 1 ? 'la plus basse' : `les ${panel.dropLowest} plus basses`}` : null].filter(Boolean).join(' ni ')})`
        : '';
    if (panel.aggregation === 'SUM') {
      raw = sum;
      rounded = roundScaled(sum, decimals, mode);
      detail = `Somme de ${values.length} note(s)${dropText}`;
    } else if (panel.aggregation === 'MEDIAN') {
      const sorted = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      const middle = Math.floor(sorted.length / 2);
      const pair = sorted.length % 2 === 1 ? [sorted[middle]!] : [sorted[middle - 1]!, sorted[middle]!];
      const pairSum = pair.reduce((a, b) => a + b, ZERO);
      raw = pairSum / BigInt(pair.length);
      rounded = roundRatio(pairSum, BigInt(pair.length), decimals, mode);
      detail = `Médiane de ${values.length} note(s)`;
    } else {
      raw = sum / BigInt(values.length);
      rounded = roundRatio(sum, BigInt(values.length), decimals, mode);
      detail = `Moyenne de ${values.length} note(s)${dropText}`;
    }
  }
  detail += ` = ${fr(formatScaled(raw))} → ${fr(formatScaled(rounded, decimals))} (${roundingText})`;
  const weighted = rounded * scaled(panel.weight) / 1_000_000n;
  if (panel.weight !== '1') detail += `, × ${fr(panel.weight)} = ${fr(formatScaled(weighted))}`;
  metrics[`PANEL:${panel.code}`] = formatScaled(rounded);
  return {
    ...base,
    agreedDeductions,
    raw: formatScaled(raw),
    score: formatScaled(rounded, decimals),
    weighted: formatScaled(weighted),
    detail,
  };
}

/**
 * Note d'un passage : notes de chaque groupe (exclusions, combinaison, arrondi,
 * coefficient), somme, déductions du juge-arbitre, plancher et arrondi final.
 * La note finale reste nulle tant qu'une note attendue manque.
 */
export function computeTaoluScore(
  rules: TaoluRules,
  entries: readonly TaoluJudgeEntry[],
  headDeductionCodes: readonly string[] = [],
): TaoluScoreResult {
  const metrics: Record<string, string | null> = {};
  const panelCodes = new Set(rules.panels.map((p) => p.code));
  const ignored = entries.filter((e) => {
    const panel = rules.panels.find((p) => p.code === e.panelCode);
    return !panelCodes.has(e.panelCode) || !panel || e.seat < 1 || e.seat > panel.judgesCount;
  }).length;

  const panels = rules.panels.map((panel) =>
    computePanel(
      panel,
      entries.filter((e) => e.panelCode === panel.code),
      metrics,
    ),
  );

  const headTypes = new Map(rules.headDeductionTypes.map((t) => [t.code, t]));
  const headDeductions: TaoluAppliedDeduction[] = [];
  let headTotal = ZERO;
  for (const code of headDeductionCodes) {
    const type = headTypes.get(code);
    if (!type) continue;
    headDeductions.push({ code: type.code, label: type.label, value: type.value });
    headTotal += scaled(type.value);
  }
  metrics['HEAD_DED'] = formatScaled(headTotal);

  const complete = panels.every((p) => p.score !== null);
  let subtotal: string | null = null;
  let final: string | null = null;
  if (complete) {
    const sum = panels.reduce((acc, p) => acc + scaled(p.weighted!), ZERO);
    subtotal = formatScaled(sum);
    let value = sum - headTotal;
    if (rules.final.minimum !== null && value < scaled(rules.final.minimum)) value = scaled(rules.final.minimum);
    final = formatScaled(roundScaled(value, rules.final.rounding.decimals, rules.final.rounding.mode), rules.final.rounding.decimals);
  }
  return {
    complete,
    panels,
    headDeductions,
    headDeductionsTotal: formatScaled(headTotal),
    subtotal,
    final,
    metrics,
    ignored,
  };
}

// -----------------------------------------------------------------------------
// Classement d'une catégorie
// -----------------------------------------------------------------------------

export interface TaoluRankingEntry {
  /** Identifiant de l'inscription (ou du passage). */
  id: string;
  /** Note finale (null : pas classé, ex. absent). */
  final: string | null;
  metrics: Record<string, string | null>;
}

export interface TaoluRankingRow {
  id: string;
  /** Rang (1 = premier ; ex aequo : même rang, le suivant saute). Null : non classé. */
  rank: number | null;
  /** À égalité de note finale avec au moins un autre athlète. */
  tied: boolean;
  /** Ce qui a départagé l'athlète de ceux à égalité de note. */
  decidedBy: string | null;
  /** Égalité non tranchée qui attend une décision (numéro du groupe dans `unresolved`). */
  unresolvedGroup: number | null;
}

export interface TaoluRanking {
  rows: TaoluRankingRow[];
  /** Groupes d'athlètes encore à égalité quand le règlement demande une décision. */
  unresolved: string[][];
}

interface MetricSpec {
  key: string;
  higherIsBetter: boolean;
  label: string;
}

export function tieBreakerLabel(tb: TaoluTieBreaker): string {
  switch (tb.type) {
    case 'PANEL_HIGHER':
      return `meilleure note du groupe ${tb.panelCode}`;
    case 'EXCLUDED_AVERAGE_HIGHER':
      return `meilleure moyenne des notes exclues (groupe ${tb.panelCode})`;
    case 'EXCLUDED_LOWEST_HIGHER':
      return `meilleure note basse exclue (groupe ${tb.panelCode})`;
    case 'EXCLUDED_HIGHEST_HIGHER':
      return `meilleure note haute exclue (groupe ${tb.panelCode})`;
    case 'ALL_SCORES_AVERAGE_HIGHER':
      return `meilleure moyenne de toutes les notes (groupe ${tb.panelCode})`;
    case 'FEWER_HEAD_DEDUCTIONS':
      return 'moins de déductions du juge-arbitre';
  }
}

function metricOf(tb: TaoluTieBreaker): MetricSpec {
  const label = tieBreakerLabel(tb);
  switch (tb.type) {
    case 'PANEL_HIGHER':
      return { key: `PANEL:${tb.panelCode}`, higherIsBetter: true, label };
    case 'EXCLUDED_AVERAGE_HIGHER':
      return { key: `EXCLUDED_AVG:${tb.panelCode}`, higherIsBetter: true, label };
    case 'EXCLUDED_LOWEST_HIGHER':
      return { key: `EXCLUDED_LOW:${tb.panelCode}`, higherIsBetter: true, label };
    case 'EXCLUDED_HIGHEST_HIGHER':
      return { key: `EXCLUDED_HIGH:${tb.panelCode}`, higherIsBetter: true, label };
    case 'ALL_SCORES_AVERAGE_HIGHER':
      return { key: `ALL_AVG:${tb.panelCode}`, higherIsBetter: true, label };
    case 'FEWER_HEAD_DEDUCTIONS':
      return { key: 'HEAD_DED', higherIsBetter: false, label };
  }
}

const sameMembers = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id) => b.includes(id));

/**
 * Classement d'une catégorie : note finale décroissante, puis critères de
 * départage du règlement dans l'ordre. Les égalités restantes sont ex aequo, ou
 * attendent une décision (fournie par `decisions` : liste ordonnée des
 * athlètes du groupe à égalité).
 *
 * Les comparaisons se font sur des valeurs à 6 décimales : les notes saisies
 * ont au plus 3 décimales et les moyennes portent sur 15 notes au plus, donc
 * deux valeurs différentes ne peuvent pas se confondre à cette précision.
 */
export function rankTaolu(rules: TaoluRules, entries: readonly TaoluRankingEntry[], decisions: readonly (readonly string[])[] = []): TaoluRanking {
  const ranked = entries.filter((e) => e.final !== null);
  const unranked = entries.filter((e) => e.final === null);
  const specs = rules.ranking.tieBreakers.map(metricOf);
  const decidedBy = new Map<string, string>();
  const unresolved: string[][] = [];
  const unresolvedOf = new Map<string, number>();

  // Ordre de groupes successifs ; chaque groupe partage un rang.
  const resolve = (group: TaoluRankingEntry[], specIndex: number): TaoluRankingEntry[][] => {
    if (group.length < 2) return [group];
    if (specIndex >= specs.length) {
      if (rules.ranking.unresolvedTie === 'SHARED') return [group];
      const ids = group.map((e) => e.id);
      const decision = decisions.find((d) => sameMembers(d, ids));
      if (decision) {
        for (const entry of group) decidedBy.set(entry.id, 'décision de la direction de compétition');
        return decision.map((id) => [group.find((e) => e.id === id)!]);
      }
      const index = unresolved.length;
      unresolved.push(ids);
      for (const id of ids) unresolvedOf.set(id, index);
      return [group];
    }
    const spec = specs[specIndex]!;
    if (group.some((e) => e.metrics[spec.key] === null || e.metrics[spec.key] === undefined)) return resolve(group, specIndex + 1);
    const byValue = new Map<bigint, TaoluRankingEntry[]>();
    for (const entry of group) {
      const value = scaled(entry.metrics[spec.key]!);
      byValue.set(value, [...(byValue.get(value) ?? []), entry]);
    }
    if (byValue.size === 1) return resolve(group, specIndex + 1);
    const ordered = [...byValue.entries()].sort((a, b) => {
      const diff = a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
      return spec.higherIsBetter ? -diff : diff;
    });
    const result: TaoluRankingEntry[][] = [];
    for (const [, sub] of ordered) {
      for (const entry of sub) if (!decidedBy.has(entry.id)) decidedBy.set(entry.id, spec.label);
      result.push(...resolve(sub, specIndex + 1));
    }
    return result;
  };

  const byFinal = new Map<bigint, TaoluRankingEntry[]>();
  for (const entry of ranked) {
    const value = scaled(entry.final!);
    byFinal.set(value, [...(byFinal.get(value) ?? []), entry]);
  }
  const finals = [...byFinal.entries()].sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0));

  const rows: TaoluRankingRow[] = [];
  let position = 1;
  for (const [, group] of finals) {
    const tied = group.length > 1;
    const sorted = [...group].sort((a, b) => a.id.localeCompare(b.id));
    for (const sub of resolve(sorted, 0)) {
      for (const entry of sub) {
        rows.push({
          id: entry.id,
          rank: position,
          tied,
          decidedBy: tied ? (decidedBy.get(entry.id) ?? null) : null,
          unresolvedGroup: unresolvedOf.get(entry.id) ?? null,
        });
      }
      position += sub.length;
    }
  }
  for (const entry of unranked) rows.push({ id: entry.id, rank: null, tied: false, decidedBy: null, unresolvedGroup: null });
  return { rows, unresolved };
}

// -----------------------------------------------------------------------------
// Ordre de passage
// -----------------------------------------------------------------------------

/**
 * Ordre de passage tiré au sort avec une graine : la même graine et les mêmes
 * inscrits donnent toujours le même ordre (l'entrée est d'abord triée).
 */
export function drawStartOrder(ids: readonly string[], seed: string): string[] {
  return shuffle([...ids].sort(), createRandom(seed));
}
