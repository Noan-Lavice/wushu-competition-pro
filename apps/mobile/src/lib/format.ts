import { clockElapsedMs, clockRemainingMs, restRemainingMs, type SandaClockState } from '@wcp/rules-engine';
import type { Corner, MatchStatus, MatchSummaryDto, PerformanceStatus } from '@wcp/types';

/** Libellés et calculs d'affichage, repris de l'interface web. */

export const CORNER_LABELS: Record<Corner, string> = { RED: 'Rouge', BLUE: 'Bleu' };

export const MATCH_STATUS_LABELS: Record<MatchStatus, string> = {
  SCHEDULED: 'Programmé',
  READY: 'Prêt',
  IN_PROGRESS: 'En cours',
  PAUSED: 'Suspendu',
  FINISHED: 'Terminé (à valider)',
  VALIDATED: 'Validé',
  PUBLISHED: 'Publié',
  CANCELLED: 'Annulé',
};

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

export const FUNCTION_LABELS: Record<string, string> = {
  ARENA_MANAGER: 'Responsable d’aire',
  CENTRAL_REFEREE: 'Arbitre central',
  SANDA_JUDGE: 'Juge Sanda',
  TAOLU_JUDGE: 'Juge Taolu',
  TAOLU_HEAD_JUDGE: 'Juge-arbitre Taolu',
  TABLE_SECRETARY: 'Secrétaire de table',
  TIMEKEEPER: 'Chronométreur',
  OTHER: 'Autre fonction',
};

export function formatClock(ms: number, tenthsBelow10s = true): string {
  const safe = Math.max(0, ms);
  if (tenthsBelow10s && safe < 10_000 && safe > 0) {
    const tenths = Math.floor(safe / 100);
    return `${Math.floor(tenths / 10)},${tenths % 10}`;
  }
  const total = Math.ceil(safe / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export interface ClockView {
  mainMs: number;
  elapsedMs: number;
  label: string;
  ticking: boolean;
}

export function clockView(clock: SandaClockState | null, now: number): ClockView | null {
  if (!clock) return null;
  const ticking = clock.phase === 'RUNNING' || clock.phase === 'REST';
  switch (clock.phase) {
    case 'READY':
      return { mainMs: clock.roundDurationMs, elapsedMs: 0, label: `Round ${clock.round} — prêt`, ticking };
    case 'RUNNING':
      return { mainMs: clockRemainingMs(clock, now), elapsedMs: clockElapsedMs(clock, now), label: `Round ${clock.round}`, ticking };
    case 'PAUSED':
      return {
        mainMs: clockRemainingMs(clock, now),
        elapsedMs: clockElapsedMs(clock, now),
        label:
          clock.completedRounds >= clock.round
            ? `Round ${clock.round} terminé`
            : `Round ${clock.round} — arrêt${clock.pauseReason ? ` (${clock.pauseReason})` : ''}`,
        ticking,
      };
    case 'REST':
      return { mainMs: restRemainingMs(clock, now), elapsedMs: clock.roundDurationMs, label: `Repos — round ${clock.nextRound ?? clock.round + 1} ensuite`, ticking };
    case 'ENDED':
      return { mainMs: 0, elapsedMs: clock.elapsedMs, label: 'Combat terminé', ticking };
  }
}

export function athleteLabel(match: MatchSummaryDto, corner: Corner): string {
  const athlete = corner === 'RED' ? match.red : match.blue;
  if (athlete) return athlete.athleteName;
  return (corner === 'RED' ? match.redPending : match.bluePending) ?? 'À déterminer';
}

/** Le round affiché accepte des saisies (chronomètre en marche ou arrêté pendant le round). */
export function isInRound(status: MatchStatus, clock: SandaClockState | null): boolean {
  return status === 'IN_PROGRESS' && !!clock && (clock.phase === 'RUNNING' || clock.phase === 'PAUSED') && clock.completedRounds < clock.round;
}

export function formatScore(value: string | null | undefined, decimals?: number): string {
  if (value === null || value === undefined || value === '') return '—';
  const negative = value.startsWith('-');
  const [int = '0', frac = ''] = (negative ? value.slice(1) : value).split('.');
  const digits = decimals === undefined ? frac : frac.padEnd(decimals, '0').slice(0, decimals);
  return `${negative ? '-' : ''}${int}${digits ? `,${digits}` : ''}`;
}

export function decimalsOf(step: string | null | undefined): number {
  if (!step) return 0;
  const frac = step.split('.')[1] ?? '';
  return frac.replace(/0+$/, '').length;
}

/** Saisie d'une note au pavé numérique (virgule décimale, 3 chiffres max de chaque côté). */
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

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${formatTime(iso)}`;
}
