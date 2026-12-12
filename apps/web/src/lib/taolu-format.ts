import type { JudgeScoreStatus, Medal, PerformanceStatus, PerformanceSummaryDto, StartOrderMethod } from '@wcp/types';

/** Libellés et calculs d'affichage du module Taolu et des classements (sans dépendance au navigateur). */

type BadgeVariant = 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'destructive';

export const PERFORMANCE_STATUS_LABELS: Record<PerformanceStatus, string> = {
  SCHEDULED: 'Programmé',
  CALLED: 'Appelé',
  IN_PROGRESS: 'En cours',
  SCORING: 'Notation',
  SCORED: 'Noté',
  VALIDATED: 'Validé',
  PUBLISHED: 'Publié',
  DID_NOT_START: 'Non partant',
  CANCELLED: 'Annulé',
};

export const PERFORMANCE_STATUS_VARIANTS: Record<PerformanceStatus, BadgeVariant> = {
  SCHEDULED: 'outline',
  CALLED: 'secondary',
  IN_PROGRESS: 'default',
  SCORING: 'warning',
  SCORED: 'warning',
  VALIDATED: 'success',
  PUBLISHED: 'success',
  DID_NOT_START: 'destructive',
  CANCELLED: 'destructive',
};

export const JUDGE_SCORE_STATUS_LABELS: Record<JudgeScoreStatus, string> = {
  DRAFT: 'Brouillon',
  SUBMITTED: 'Reçue',
  ACCEPTED: 'Retenue',
  SUPERSEDED: 'Remplacée',
  REJECTED: 'Renvoyée au juge',
};

export const START_ORDER_METHOD_LABELS: Record<StartOrderMethod, string> = {
  DRAW: 'Tirage au sort',
  BIB: 'Ordre des dossards',
  MANUAL: 'Ordre saisi',
};

export const MEDAL_LABELS: Record<Medal, string> = { GOLD: 'Or', SILVER: 'Argent', BRONZE: 'Bronze' };

export const MEDAL_CLASSES: Record<Medal, string> = {
  GOLD: 'bg-amber-400 text-amber-950',
  SILVER: 'bg-slate-300 text-slate-900',
  BRONZE: 'bg-orange-700 text-orange-50',
};

/** « 8.9 » → « 8,90 » avec le nombre de décimales voulu (sans passer par un flottant). */
export function formatScore(value: string | null | undefined, decimals?: number): string {
  if (value === null || value === undefined || value === '') return '—';
  const negative = value.startsWith('-');
  const [int = '0', frac = ''] = (negative ? value.slice(1) : value).split('.');
  const digits = decimals === undefined ? frac : frac.padEnd(decimals, '0').slice(0, decimals);
  return `${negative ? '-' : ''}${int}${digits ? `,${digits}` : ''}`;
}

/** Nombre de décimales d'un pas de saisie : « 0.01 » → 2, « 1 » → 0. */
export function decimalsOf(step: string | null | undefined): number {
  if (!step) return 0;
  const frac = step.split('.')[1] ?? '';
  return frac.replace(/0+$/, '').length;
}

/** Libellé court d'un passage : « n° 3 · NOM Prénom (dossard) ». */
export function performanceLabel(p: Pick<PerformanceSummaryDto, 'order' | 'athlete'>): string {
  return `n° ${p.order} · ${p.athlete.athleteName}${p.athlete.bibNumber ? ` (${p.athlete.bibNumber})` : ''}`;
}

/** Le passage a un résultat qui ne bouge plus sans réouverture. */
export const isFinalPerformance = (status: PerformanceStatus) => status === 'VALIDATED' || status === 'PUBLISHED';

/** Passage pas encore commencé (peut changer d'aire, d'ordre, être déclaré non partant). */
export const isNotStarted = (status: PerformanceStatus) => status === 'SCHEDULED' || status === 'CALLED';

/** Déplace un élément d'une liste (réordonnancement par boutons haut / bas). */
export function moveItem<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return [...list];
  const copy = [...list];
  const [item] = copy.splice(index, 1);
  copy.splice(target, 0, item as T);
  return copy;
}

/** Applique une touche du pavé numérique à une note en cours de saisie (virgule, 3 décimales au plus). */
export function keypadInput(current: string, key: string): string {
  if (key === 'C') return '';
  if (key === '←') return current.slice(0, -1);
  if (key === ',') {
    if (current.includes(',')) return current;
    return current === '' ? '0,' : `${current},`;
  }
  if (!/^\d$/.test(key)) return current;
  const [int = '', frac] = current.split(',');
  if (frac !== undefined) return frac.length >= 3 ? current : `${current}${key}`;
  if (int === '0') return key;
  return int.length >= 3 ? current : `${current}${key}`;
}
