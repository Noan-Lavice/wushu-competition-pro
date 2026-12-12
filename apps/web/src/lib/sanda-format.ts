import { clockElapsedMs, clockRemainingMs, restRemainingMs, type SandaClockState } from '@wcp/rules-engine';
import type { BracketStatus, Corner, MatchStatus, MatchSummaryDto } from '@wcp/types';

/** Libellés et calculs d'affichage du module Sanda (sans dépendance au navigateur). */

type BadgeVariant = 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'destructive';

export const CORNER_LABELS: Record<Corner, string> = { RED: 'Rouge', BLUE: 'Bleu' };

export const MATCH_STATUS_VARIANTS: Record<MatchStatus, BadgeVariant> = {
  SCHEDULED: 'outline',
  READY: 'secondary',
  IN_PROGRESS: 'default',
  PAUSED: 'warning',
  FINISHED: 'warning',
  VALIDATED: 'success',
  PUBLISHED: 'success',
  CANCELLED: 'destructive',
};

export const BRACKET_STATUS_LABELS: Record<BracketStatus, string> = {
  DRAFT: 'Brouillon',
  DRAWN: 'Tiré au sort',
  LOCKED: 'Verrouillé',
  IN_PROGRESS: 'En cours',
  COMPLETED: 'Terminé',
};

export const CLOCK_ACTION_LABELS: Record<string, string> = {
  START: 'Début du round',
  PAUSE: 'Arrêt',
  RESUME: 'Reprise',
  END_ROUND: 'Fin du round',
  REST_START: 'Début du repos',
  REST_END: 'Fin du repos',
  END: 'Fin du combat',
  ADJUST: 'Correction du temps',
  RESET_ROUND: 'Round remis à zéro',
  END_MATCH: 'Fin du combat',
  RECOVERED: 'Reprise après redémarrage du serveur',
};

export const EVENT_STATUS_LABELS: Record<string, string> = {
  RECORDED: 'Saisi',
  VALIDATED: 'Validé',
  REJECTED: 'Refusé',
  CANCELLED: 'Annulé',
};

export const DECISION_METHOD_LABELS = {
  TECHNICAL: 'Victoire technique',
  ABANDON: 'Abandon',
  DISQUALIFICATION: 'Disqualification',
  FORFEIT: 'Forfait',
  DECISION: 'Décision de l’arbitre / du jury',
} as const;

/** « 125 400 ms » → « 2:05 » ; dixièmes affichés sous 10 secondes. */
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
  /** Temps principal affiché (restant du round, ou du repos). */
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
        label: clock.completedRounds >= clock.round ? `Round ${clock.round} terminé` : `Round ${clock.round} — arrêt${clock.pauseReason ? ` (${clock.pauseReason})` : ''}`,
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

