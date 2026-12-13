import { clockRemainingMs, restRemainingMs, type SandaClockState } from '@wcp/rules-engine';

/** « 125 400 ms » → « 2:06 » (seconde entamée comptée, comme un compte à rebours) ; dixièmes sous 10 secondes. */
export function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 10_000 && safe > 0) {
    const tenths = Math.floor(safe / 100);
    return `${Math.floor(tenths / 10)},${tenths % 10}`;
  }
  const total = Math.ceil(safe / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export interface ClockText {
  time: string;
  label: string;
  running: boolean;
  rest: boolean;
}

/** Temps affiché pour le public : restant du round (ou du repos), et l'étape. */
export function clockText(clock: SandaClockState | null, now: number): ClockText | null {
  if (!clock) return null;
  switch (clock.phase) {
    case 'READY':
      return { time: formatClock(clock.roundDurationMs), label: `Round ${clock.round}`, running: false, rest: false };
    case 'RUNNING':
      return { time: formatClock(clockRemainingMs(clock, now)), label: `Round ${clock.round}`, running: true, rest: false };
    case 'PAUSED':
      return { time: formatClock(clockRemainingMs(clock, now)), label: clock.completedRounds >= clock.round ? `Fin du round ${clock.round}` : `Round ${clock.round} · arrêt`, running: false, rest: false };
    case 'REST':
      return { time: formatClock(restRemainingMs(clock, now)), label: `Repos · round ${clock.nextRound ?? clock.round + 1} ensuite`, running: true, rest: true };
    case 'ENDED':
      return { time: '0:00', label: 'Combat terminé', running: false, rest: false };
  }
}
