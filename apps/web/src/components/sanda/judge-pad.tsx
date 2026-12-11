'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { REALTIME_EVENTS } from '@wcp/shared';
import type { Corner, MatchStateDto } from '@wcp/types';
import { Button } from '@wcp/ui/button';
import { cn } from '@wcp/ui/utils';
import { ArrowLeft, CloudOff, Loader2, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ErrorAlert, LoadingBlock } from '@/components/common';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { useRealtimeEvent, useRealtimeRoom } from '@/lib/realtime';
import { matchSheetHref } from '@/lib/routes';
import { athleteLabel, matchStateKey, newClientEventId, useLiveMatch, useMatchCommand, useMyArenas } from '@/lib/sanda';
import { ClockDisplay, LiveBadge } from './match-common';

interface QueuedEvent {
  clientEventId: string;
  matchId: string;
  type: string;
  corner: Corner;
}

/**
 * Envoi des saisies du juge. Une saisie qui n'a pas atteint le serveur
 * (Wi-Fi coupé) reste en file et est renvoyée avec le même identifiant :
 * le serveur ne l'enregistre qu'une fois. La file vit dans l'onglet : fermer
 * la page la perd (signalé à l'écran).
 */
function useEventQueue(competitionId: string) {
  const queryClient = useQueryClient();
  const queueRef = useRef<QueuedEvent[]>([]);
  const [count, setCount] = useState(0);
  const sending = useRef(false);

  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      while (queueRef.current.length > 0) {
        const item = queueRef.current[0]!;
        try {
          const state = await api<MatchStateDto>(`/competitions/${competitionId}/matches/${item.matchId}/events`, {
            method: 'POST',
            body: { clientEventId: item.clientEventId, type: item.type, corner: item.corner },
          });
          queryClient.setQueryData(matchStateKey(item.matchId), state);
        } catch (e) {
          if (e instanceof ApiError && e.status === 0) break; // réseau coupé : nouvel essai plus tard
          toast.error(`Saisie refusée : ${errorMessage(e)}`);
        }
        queueRef.current = queueRef.current.filter((x) => x.clientEventId !== item.clientEventId);
        setCount(queueRef.current.length);
      }
    } finally {
      sending.current = false;
    }
  }, [competitionId, queryClient]);

  useEffect(() => {
    if (count === 0) return;
    const timer = setInterval(() => void flush(), 2000);
    return () => clearInterval(timer);
  }, [count, flush]);

  const push = useCallback(
    (event: QueuedEvent) => {
      queueRef.current = [...queueRef.current, event];
      setCount(queueRef.current.length);
      void flush();
    },
    [flush],
  );
  return { pending: count, push };
}

function PadButtons({
  state,
  seat,
  enabled,
  onTap,
}: {
  state: MatchStateDto;
  seat: number;
  enabled: boolean;
  onTap: (type: string, corner: Corner) => void;
}) {
  const types = state.eventTypes.filter((t) => t.enteredBy === 'JUDGE');
  const round = state.clock?.round ?? 1;
  const sheet = state.evaluation?.sheets.find((s) => s.seat === seat);
  const roundScore = sheet?.rounds[round] ?? { RED: 0, BLUE: 0 };

  const column = (corner: Corner) => (
    <div className={cn('flex flex-1 flex-col gap-3 rounded-2xl p-3', corner === 'RED' ? 'bg-red-700/10' : 'bg-blue-700/10')}>
      <div className={cn('text-center', corner === 'BLUE' && '')}>
        <div className={cn('text-sm font-semibold uppercase tracking-wide', corner === 'RED' ? 'text-red-700 dark:text-red-400' : 'text-blue-700 dark:text-blue-400')}>
          {corner === 'RED' ? 'Rouge' : 'Bleu'}
        </div>
        <div className="truncate text-lg font-bold">{athleteLabel(state.match, corner)}</div>
        <div className="text-4xl font-black tabular-nums" data-testid={`pad-score-${corner.toLowerCase()}`}>
          {roundScore[corner]}
        </div>
        <div className="text-xs text-muted-foreground">ma feuille · round {round}</div>
      </div>
      {types.map((t) => (
        <button
          key={t.code}
          type="button"
          disabled={!enabled}
          onClick={() => onTap(t.code, corner)}
          className={cn(
            'min-h-24 flex-1 rounded-xl text-2xl font-bold text-white shadow-md transition active:scale-[0.97] disabled:opacity-40',
            corner === 'RED' ? 'bg-red-700 active:bg-red-800' : 'bg-blue-700 active:bg-blue-800',
          )}
          data-testid={`pad-${t.code}-${corner}`}
        >
          {t.label}
          <span className="block text-base font-medium opacity-80">+{t.points}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="flex flex-1 gap-3">
      {column('RED')}
      {column('BLUE')}
    </div>
  );
}

function PadForMatch({ competitionId, matchId, arenaSeat }: { competitionId: string; matchId: string; arenaSeat: number | null }) {
  const { data: me } = useMe();
  const { data: state, error, isLoading, live, liveError } = useLiveMatch(competitionId, matchId);
  const command = useMatchCommand(competitionId, matchId);
  const { pending, push } = useEventQueue(competitionId);

  if (isLoading) return <LoadingBlock />;
  if (!state) return <ErrorAlert error={error ?? new Error('Combat introuvable')} />;

  const seat = state.officials?.judges.find((j) => j.userId === me?.id)?.seat ?? (state.officials ? null : arenaSeat);
  const clock = state.clock;
  const inRound = state.match.status === 'IN_PROGRESS' && !!clock && (clock.phase === 'RUNNING' || clock.phase === 'PAUSED') && clock.completedRounds < clock.round;
  const judgeMode = state.rules?.judging.mode === 'JUDGES';
  const myRecent = state.events.filter((e) => e.authorUserId === me?.id && e.status === 'RECORDED').slice(-3).reverse();

  return (
    <div className="flex min-h-dvh flex-col gap-3 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm">
          <span className="font-bold">Combat {state.match.number}</span>
          <span className="text-muted-foreground">
            {' '}
            · {state.match.categoryCode} · {state.match.roundLabel ?? ''}
          </span>
          {seat ? <span className="ml-2 rounded bg-secondary px-2 py-0.5 text-xs font-semibold">Juge {seat}</span> : null}
        </div>
        <LiveBadge live={live} error={liveError} />
      </div>
      <ClockDisplay state={state} size="xl" />
      {pending ? (
        <div className="flex items-center justify-center gap-2 rounded-md bg-warning/20 px-3 py-2 text-sm text-warning-foreground" role="status">
          <CloudOff className="size-4" /> {pending} saisie(s) en attente d’envoi — ne fermez pas cette page
        </div>
      ) : null}

      {!judgeMode ? (
        <p className="rounded-md border p-4 text-center text-sm text-muted-foreground">
          Ce règlement utilise une feuille unique tenue par la table : les juges de côté ne saisissent pas.
        </p>
      ) : seat === null ? (
        <div className="rounded-md border p-4 text-center text-sm">
          Vous n&apos;occupez pas de siège de juge sur ce combat.{' '}
          <Link className="text-primary underline" href={matchSheetHref(competitionId, matchId)}>
            Ouvrir la feuille de combat
          </Link>
        </div>
      ) : (
        <>
          <PadButtons
            state={state}
            seat={seat}
            enabled={inRound}
            onTap={(type, corner) => {
              if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(25);
              push({ clientEventId: newClientEventId(), matchId, type, corner });
            }}
          />
          {!inRound ? <p className="text-center text-sm text-muted-foreground">Saisie possible pendant un round.</p> : null}
          {myRecent.length ? (
            <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
              <span className="text-muted-foreground">Dernières saisies :</span>
              {myRecent.map((e) => (
                <Button
                  key={e.id}
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      await command(`events/${e.id}/review`, { status: 'CANCELLED' });
                      toast.success('Saisie annulée');
                    } catch (err) {
                      toast.error(errorMessage(err));
                    }
                  }}
                  aria-label={`Annuler ${e.typeLabel} ${e.corner === 'RED' ? 'rouge' : 'bleu'}`}
                >
                  <Undo2 /> {e.typeLabel} {e.corner === 'RED' ? 'rouge' : 'bleu'}
                </Button>
              ))}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/**
 * Pupitre tactile d'un juge : suit automatiquement le combat en cours sur
 * l'aire. Remplacé par l'application mobile en phase 5.
 */
export function JudgePad({ competitionId, arenaId }: { competitionId: string; arenaId: string }) {
  const current = useQuery({
    queryKey: ['arenas', arenaId, 'current-match'],
    queryFn: () => api<{ matchId: string | null }>(`/competitions/${competitionId}/arenas/${arenaId}/current-match`),
  });
  const myArenas = useMyArenas();
  const arena = myArenas.data?.find((a) => a.arenaId === arenaId);
  const arenaSeat = arena?.functions.find((f) => f.function === 'SANDA_JUDGE')?.seatNumber ?? null;
  const room = useRealtimeRoom(REALTIME_EVENTS.ARENA_JOIN, REALTIME_EVENTS.ARENA_LEAVE, { arenaId }, () => void current.refetch());
  useRealtimeEvent<{ arenaId: string }>(REALTIME_EVENTS.ARENA_CHANGED, (payload) => {
    if (payload.arenaId === arenaId) void current.refetch();
  });

  if (current.isLoading) return <LoadingBlock />;
  if (current.error) {
    return (
      <div className="p-6">
        <ErrorAlert error={current.error} />
      </div>
    );
  }
  const matchId = current.data?.matchId ?? null;
  if (!matchId) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="text-xl font-semibold">{arena?.arenaName ?? 'Aire'}</div>
        <p className="text-muted-foreground">Aucun combat à venir sur cette aire pour l&apos;instant.</p>
        <LiveBadge live={room.joined} error={room.error} />
        <Button asChild variant="ghost">
          <Link href="/">
            <ArrowLeft /> Retour
          </Link>
        </Button>
        {current.isFetching ? <Loader2 className="animate-spin text-muted-foreground" /> : null}
      </div>
    );
  }
  return <PadForMatch key={matchId} competitionId={competitionId} matchId={matchId} arenaSeat={arenaSeat} />;
}
