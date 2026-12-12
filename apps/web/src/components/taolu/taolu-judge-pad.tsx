'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { checkTaoluEntry, type TaoluPanel } from '@wcp/rules-engine';
import { REALTIME_EVENTS } from '@wcp/shared';
import type { JudgeScoreDto, PerformanceStateDto, TaoluArenaCurrentDto } from '@wcp/types';
import { Button } from '@wcp/ui/button';
import { cn } from '@wcp/ui/utils';
import { ArrowLeft, ArrowRight, CheckCircle2, CloudOff, Loader2, Send, Undo2, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ErrorAlert, LoadingBlock } from '@/components/common';
import { LiveBadge } from '@/components/sanda/match-common';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useRealtimeEvent, useRealtimeRoom } from '@/lib/realtime';
import { performanceSheetHref } from '@/lib/routes';
import { newClientEventId, useMyArenas } from '@/lib/sanda';
import { decimalsOf, formatScore, keypadInput, PERFORMANCE_STATUS_LABELS, performanceStateKey, useLivePerformance } from '@/lib/taolu';

interface ScoreBody {
  score?: string;
  components?: Record<string, string>;
  deductions?: string[];
}

interface QueuedScore {
  clientEventId: string;
  performanceId: string;
  body: ScoreBody;
}

/**
 * Envoi des notes du juge. Une note qui n'a pas atteint le serveur (Wi-Fi
 * coupé) reste en file et est renvoyée avec le même identifiant : le serveur
 * ne l'enregistre qu'une fois. La file vit dans l'onglet (fermer la page la perd).
 */
function useScoreQueue(competitionId: string) {
  const queryClient = useQueryClient();
  const queueRef = useRef<QueuedScore[]>([]);
  const [count, setCount] = useState(0);
  const sending = useRef(false);

  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      while (queueRef.current.length > 0) {
        const item = queueRef.current[0]!;
        try {
          const state = await api<PerformanceStateDto>(`/competitions/${competitionId}/taolu/performances/${item.performanceId}/scores`, {
            method: 'POST',
            body: { clientEventId: item.clientEventId, ...item.body },
          });
          queryClient.setQueryData(performanceStateKey(item.performanceId), state);
          toast.success('Note reçue par le serveur');
        } catch (e) {
          if (e instanceof ApiError && e.status === 0) break; // réseau coupé : nouvel essai plus tard
          toast.error(`Note refusée : ${errorMessage(e)}`);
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
    (item: QueuedScore) => {
      queueRef.current = [...queueRef.current, item];
      setCount(queueRef.current.length);
      void flush();
    },
    [flush],
  );
  return { pending: count, push };
}

const KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', ',', '0', '←'];

function Keypad({ onKey, disabled }: { onKey: (key: string) => void; disabled: boolean }) {
  return (
    <div className="grid grid-cols-3 gap-2" data-testid="keypad">
      {KEYS.map((key) => (
        <button
          key={key}
          type="button"
          disabled={disabled}
          onClick={() => onKey(key)}
          className="min-h-16 rounded-xl border bg-card text-3xl font-bold shadow-sm transition active:scale-[0.97] active:bg-muted disabled:opacity-40"
          aria-label={key === '←' ? 'Effacer le dernier chiffre' : key === ',' ? 'Virgule' : key}
        >
          {key}
        </button>
      ))}
    </div>
  );
}

const toBody = (text: string) => text.replace(',', '.');

/** Saisie d'une note selon le mode du groupe : note, composantes ou déductions. */
function EntryForm({ panel, enabled, onSubmit }: { panel: TaoluPanel; enabled: boolean; onSubmit: (body: ScoreBody) => void }) {
  const [score, setScore] = useState('');
  const [components, setComponents] = useState<Record<string, string>>({});
  const [active, setActive] = useState(panel.components[0]?.code ?? '');
  const [deductions, setDeductions] = useState<string[]>([]);

  const body: ScoreBody =
    panel.entry === 'SCORE'
      ? { score: toBody(score) }
      : panel.entry === 'COMPONENTS'
        ? { components: Object.fromEntries(Object.entries(components).map(([k, v]) => [k, toBody(v)])) }
        : { deductions };
  const check = checkTaoluEntry(panel, body);
  const empty = panel.entry === 'SCORE' ? score === '' : panel.entry === 'COMPONENTS' ? Object.keys(components).length === 0 : false;

  const submit = () => {
    if (!check.ok) return;
    onSubmit(body);
    setScore('');
    setComponents({});
    setDeductions([]);
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
      {panel.entry === 'SCORE' ? (
        <>
          <div className="rounded-xl border bg-card py-4 text-center text-6xl font-black tabular-nums" data-testid="pad-score">
            {score || <span className="text-muted-foreground">—</span>}
          </div>
          <p className="text-center text-xs text-muted-foreground">
            Note de {formatScore(panel.minScore)} à {formatScore(panel.maxScore)}, par pas de {formatScore(panel.step)}
          </p>
          <Keypad disabled={!enabled} onKey={(key) => setScore((s) => keypadInput(s, key))} />
        </>
      ) : null}

      {panel.entry === 'COMPONENTS' ? (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            {panel.components.map((c) => (
              <button
                key={c.code}
                type="button"
                onClick={() => setActive(c.code)}
                className={cn('rounded-xl border p-3 text-left', active === c.code && 'border-primary ring-2 ring-primary')}
                data-testid={`pad-component-${c.code}`}
              >
                <div className="text-sm font-medium">{c.label}</div>
                <div className="text-3xl font-bold tabular-nums">{components[c.code] || <span className="text-muted-foreground">—</span>}</div>
                <div className="text-xs text-muted-foreground">
                  {formatScore(c.minScore)} à {formatScore(c.maxScore)}
                </div>
              </button>
            ))}
          </div>
          <Keypad
            disabled={!enabled || !active}
            onKey={(key) =>
              setComponents((all) => {
                const next = keypadInput(all[active] ?? '', key);
                const copy = { ...all };
                if (next === '') delete copy[active];
                else copy[active] = next;
                return copy;
              })
            }
          />
        </>
      ) : null}

      {panel.entry === 'DEDUCTIONS' ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {panel.deductionTypes.map((t) => (
              <button
                key={t.code}
                type="button"
                disabled={!enabled}
                onClick={() => {
                  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(25);
                  setDeductions((d) => [...d, t.code]);
                }}
                className="min-h-20 rounded-xl bg-amber-600 px-2 text-lg font-bold text-white shadow-md transition active:scale-[0.97] active:bg-amber-700 disabled:opacity-40"
                data-testid={`pad-deduction-${t.code}`}
              >
                {t.code}
                <span className="block text-xs font-medium opacity-90">
                  {t.label} · −{formatScore(t.value)}
                </span>
              </button>
            ))}
          </div>
          <div className="flex min-h-12 flex-wrap items-center gap-2 rounded-xl border p-2" data-testid="pad-deductions">
            {deductions.length === 0 ? <span className="text-sm text-muted-foreground">Aucune déduction relevée.</span> : null}
            {deductions.map((code, i) => (
              <Button key={`${code}-${i}`} size="sm" variant="outline" onClick={() => setDeductions((d) => d.filter((_, j) => j !== i))} aria-label={`Retirer la déduction ${code}`}>
                {code} <X />
              </Button>
            ))}
          </div>
        </>
      ) : null}

      <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 px-4 py-3">
        <div className="text-sm">
          {check.ok ? (
            <>
              Note à envoyer : <span className="text-2xl font-bold tabular-nums">{formatScore(check.judgeScore, decimalsOf(panel.step))}</span>
            </>
          ) : empty ? (
            <span className="text-muted-foreground">Saisissez votre note.</span>
          ) : (
            <span className="text-destructive">{check.error}</span>
          )}
        </div>
        <Button size="lg" className="min-h-14 px-6 text-lg" disabled={!enabled || !check.ok || empty} onClick={submit} data-testid="pad-submit">
          <Send /> Envoyer
        </Button>
      </div>
    </div>
  );
}

function MyScoreStatus({ scores, decimals }: { scores: JudgeScoreDto[]; decimals: number }) {
  const active = scores.find((s) => s.status === 'SUBMITTED' || s.status === 'ACCEPTED');
  const rejected = [...scores].reverse().find((s) => s.status === 'REJECTED');
  if (active) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-md bg-success/15 px-3 py-2 text-sm" role="status" data-testid="pad-my-score">
        <CheckCircle2 className="size-4 text-success" /> Note reçue : <span className="font-bold">{formatScore(active.score, decimals)}</span>
        {active.status === 'ACCEPTED' ? ' (retenue)' : ''}
      </div>
    );
  }
  if (rejected) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-md bg-warning/20 px-3 py-2 text-sm text-warning-foreground" role="alert" data-testid="pad-rejected">
        <Undo2 className="size-4" /> Note {formatScore(rejected.score, decimals)} renvoyée par le juge-arbitre
        {rejected.reviewReason ? ` : ${rejected.reviewReason}` : ''}. Saisissez une nouvelle note.
      </div>
    );
  }
  return null;
}

function PadForPerformance({
  competitionId,
  performanceId,
  onShowNext,
}: {
  competitionId: string;
  performanceId: string;
  /** Présent quand un passage suivant existe mais n'a pas encore été appelé. */
  onShowNext?: () => void;
}) {
  const { data: state, error, isLoading, live, liveError } = useLivePerformance(competitionId, performanceId);
  const { pending, push } = useScoreQueue(competitionId);

  if (isLoading) return <LoadingBlock />;
  if (!state) return <ErrorAlert error={error ?? new Error('Passage introuvable')} />;
  const p = state.performance;
  const seat = state.mySeat;
  const panel = seat ? state.rules?.panels.find((x) => x.code === seat.panelCode) : undefined;
  const open = p.status === 'IN_PROGRESS' || p.status === 'SCORING';
  const myScores = state.scores.filter((s) => seat && s.panelCode === seat.panelCode && s.seat === seat.seat);
  const hasActive = myScores.some((s) => s.status === 'SUBMITTED' || s.status === 'ACCEPTED');

  return (
    <div className="flex min-h-dvh flex-col gap-3 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 text-sm">
          <div className="truncate text-lg font-bold">{p.athlete.athleteName}</div>
          <div className="truncate text-muted-foreground">
            {p.categoryCode} · passage n° {p.order}
            {p.event ? ` · ${p.event}` : ''} · {PERFORMANCE_STATUS_LABELS[p.status]}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {seat ? (
            <span className="rounded bg-secondary px-2 py-1 text-sm font-semibold" data-testid="pad-seat">
              Juge {seat.panelCode}
              {seat.seat}
            </span>
          ) : null}
          <LiveBadge live={live} error={liveError} />
        </div>
      </div>
      {pending ? (
        <div className="flex items-center justify-center gap-2 rounded-md bg-warning/20 px-3 py-2 text-sm text-warning-foreground" role="status">
          <CloudOff className="size-4" /> Note en attente d’envoi — ne fermez pas cette page
        </div>
      ) : null}
      {!seat || !panel ? (
        <div className="rounded-md border p-4 text-center text-sm">
          Vous n&apos;occupez pas de siège de juge sur ce passage.{' '}
          <Link className="text-primary underline" href={performanceSheetHref(competitionId, performanceId)}>
            Ouvrir la fiche du passage
          </Link>
        </div>
      ) : (
        <>
          <MyScoreStatus scores={myScores} decimals={decimalsOf(panel.step)} />
          {!open ? (
            <p className="text-center text-sm text-muted-foreground">
              {p.status === 'SCHEDULED' || p.status === 'CALLED' ? 'Saisie possible dès que le passage commence.' : 'La notation de ce passage est close.'}
            </p>
          ) : null}
          {open && hasActive ? <p className="text-center text-xs text-muted-foreground">Une nouvelle note remplace la précédente tant que la notation n&apos;est pas close.</p> : null}
          {onShowNext && !open ? (
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground" data-testid="pad-next">
              Le passage suivant n&apos;a pas encore été appelé.
              <Button size="sm" variant="outline" onClick={onShowNext}>
                Passage suivant <ArrowRight />
              </Button>
            </div>
          ) : null}
          <EntryForm key={`${performanceId}-${panel.code}`} panel={panel} enabled={open} onSubmit={(body) => push({ clientEventId: newClientEventId(), performanceId, body })} />
        </>
      )}
    </div>
  );
}

/**
 * Pupitre tactile d'un juge Taolu : suit automatiquement le passage en cours
 * sur l'aire (ou le prochain). Remplacé par l'application mobile en phase 5.
 */
export function TaoluJudgePad({ competitionId, arenaId }: { competitionId: string; arenaId: string }) {
  const current = useQuery({
    queryKey: ['arenas', arenaId, 'current-performance'],
    queryFn: () => api<TaoluArenaCurrentDto>(`/competitions/${competitionId}/arenas/${arenaId}/current-performance`),
  });
  // Dernier passage en cours affiché : il reste à l'écran après la notation
  // (le juge voit sa note reçue et un éventuel renvoi du juge-arbitre) jusqu'à
  // ce que la table appelle ou commence le passage suivant.
  const [held, setHeld] = useState<string | null>(null);
  const liveId = current.data?.currentPerformanceId ?? null;
  useEffect(() => {
    if (liveId) setHeld(liveId);
  }, [liveId]);
  const myArenas = useMyArenas();
  const arena = myArenas.data?.find((a) => a.arenaId === arenaId);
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
  const nextId = current.data?.nextPerformanceId ?? null;
  const holding = !liveId && held !== null && current.data?.nextPerformanceStatus !== 'CALLED';
  const performanceId = liveId ?? (holding ? held : nextId);
  if (!performanceId) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="text-xl font-semibold">{arena?.arenaName ?? 'Aire'}</div>
        <p className="text-muted-foreground">Aucun passage à venir sur cette aire pour l&apos;instant.</p>
        <LiveBadge live={room.joined} error={room.error} />
        <Button asChild variant="ghost">
          <Link href="/taolu/">
            <ArrowLeft /> Retour
          </Link>
        </Button>
        {current.isFetching ? <Loader2 className="animate-spin text-muted-foreground" /> : null}
      </div>
    );
  }
  return (
    <PadForPerformance
      key={performanceId}
      competitionId={competitionId}
      performanceId={performanceId}
      onShowNext={holding && nextId && nextId !== held ? () => setHeld(null) : undefined}
    />
  );
}
