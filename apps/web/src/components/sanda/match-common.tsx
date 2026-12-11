'use client';

import type { Corner, MatchStateDto } from '@wcp/types';
import { cn } from '@wcp/ui/utils';
import { AlertTriangle, Wifi, WifiOff } from 'lucide-react';
import { useServerNow } from '@/lib/realtime';
import { CORNER_LABELS, athleteLabel, clockView, formatClock } from '@/lib/sanda';
import { formatKg } from '@/lib/labels';

/** Chronomètre affiché d'après l'état du serveur et l'heure serveur estimée. */
export function ClockDisplay({ state, size = 'lg' }: { state: MatchStateDto; size?: 'lg' | 'xl' }) {
  const ticking = state.clock?.phase === 'RUNNING' || state.clock?.phase === 'REST';
  const now = useServerNow(ticking);
  const view = clockView(state.clock, now);
  if (!view) {
    return (
      <div className="text-center">
        <div className={cn('font-mono font-bold tabular-nums text-muted-foreground', size === 'xl' ? 'text-7xl' : 'text-5xl')}>
          {formatClock(state.match.roundDurationSec * 1000, false)}
        </div>
        <div className="mt-1 text-sm text-muted-foreground">Combat non commencé</div>
      </div>
    );
  }
  const phase = state.clock!.phase;
  return (
    <div className="text-center" data-testid="match-clock" data-phase={phase}>
      <div
        className={cn(
          'font-mono font-bold tabular-nums',
          size === 'xl' ? 'text-7xl sm:text-8xl' : 'text-5xl sm:text-6xl',
          phase === 'RUNNING' && 'text-foreground',
          phase === 'PAUSED' && 'text-warning-foreground',
          phase === 'REST' && 'text-sky-600 dark:text-sky-400',
          (phase === 'READY' || phase === 'ENDED') && 'text-muted-foreground',
        )}
      >
        {formatClock(view.mainMs)}
      </div>
      <div className="mt-1 text-sm font-medium text-muted-foreground" data-testid="match-clock-label">
        {view.label}
      </div>
      {state.clock?.recovered ? (
        <div className="mt-2 inline-flex items-center gap-1 rounded bg-warning/20 px-2 py-0.5 text-xs text-warning-foreground">
          <AlertTriangle className="size-3" /> Repris après redémarrage du serveur : vérifiez le temps
        </div>
      ) : null}
    </div>
  );
}

export function CornerHeader({ state, corner, compact = false }: { state: MatchStateDto; corner: Corner; compact?: boolean }) {
  const athlete = corner === 'RED' ? state.match.red : state.match.blue;
  const won = state.evaluation?.roundsWon[corner] ?? 0;
  return (
    <div
      className={cn(
        'flex flex-col justify-center rounded-xl p-4 text-white',
        corner === 'RED' ? 'bg-red-700' : 'bg-blue-700',
        corner === 'BLUE' && 'text-right',
      )}
      data-testid={`corner-${corner.toLowerCase()}`}
    >
      <div className="text-xs font-semibold uppercase tracking-wider opacity-80">{CORNER_LABELS[corner]}</div>
      <div className={cn('font-bold leading-tight', compact ? 'text-lg' : 'text-2xl')}>{athleteLabel(state.match, corner)}</div>
      {athlete ? (
        <div className="text-sm opacity-80">{[athlete.clubName, athlete.weightKg ? formatKg(athlete.weightKg) : null].filter(Boolean).join(' · ')}</div>
      ) : null}
      {state.rules?.decision.unit === 'ROUND' ? (
        <div className="mt-1 text-sm">
          Rounds gagnés : <span className="text-lg font-bold tabular-nums">{won}</span>
        </div>
      ) : null}
    </div>
  );
}

export function LiveBadge({ live, error }: { live: boolean; error: string | null }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs',
        live ? 'border-success/40 text-success' : 'border-destructive/40 text-destructive',
      )}
      data-testid="match-live"
      data-live={live ? 'true' : 'false'}
      title={error ?? undefined}
    >
      {live ? <Wifi className="size-3" /> : <WifiOff className="size-3" />}
      {live ? 'En direct' : (error ?? 'Reconnexion…')}
    </span>
  );
}
