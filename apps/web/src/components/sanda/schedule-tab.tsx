'use client';

import { useMutation } from '@tanstack/react-query';
import { MATCH_STATUS_LABELS, PERMISSIONS } from '@wcp/shared';
import type { ArenaScheduleDto, CompetitionDto, MatchSummaryDto } from '@wcp/types';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Checkbox } from '@wcp/ui/checkbox';
import { Select } from '@wcp/ui/select';
import { cn } from '@wcp/ui/utils';
import { ArrowDown, ArrowUp, ExternalLink, Loader2, Plus, Tablet, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { ErrorAlert, LoadingBlock } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { judgePadHref, matchSheetHref } from '@/lib/routes';
import { MATCH_STATUS_VARIANTS, athleteLabel, useInvalidateSanda, useLiveCompetition, useMatches, useSchedule } from '@/lib/sanda';

const NOT_STARTED = new Set(['SCHEDULED', 'READY']);

function MatchLine({
  match,
  competitionId,
  current,
  actions,
}: {
  match: MatchSummaryDto;
  competitionId: string;
  current?: boolean;
  actions?: React.ReactNode;
}) {
  return (
    <div
      className={cn('flex items-center gap-3 rounded-md border px-3 py-2 text-sm', current && 'border-primary bg-primary/5')}
      data-testid={`schedule-match-${match.number}`}
    >
      <div className="w-10 text-center">
        <div className="text-[10px] uppercase text-muted-foreground">N°</div>
        <div className="font-bold tabular-nums">{match.number}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="break-words">
          <span className="font-medium text-red-700 dark:text-red-400">{athleteLabel(match, 'RED')}</span>
          <span className="text-muted-foreground"> contre </span>
          <span className="font-medium text-blue-700 dark:text-blue-400">{athleteLabel(match, 'BLUE')}</span>
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {match.categoryCode} · {match.roundLabel ?? ''}
        </div>
      </div>
      <Badge variant={MATCH_STATUS_VARIANTS[match.status]}>{current && match.status === 'READY' ? 'Au prochain' : MATCH_STATUS_LABELS[match.status]}</Badge>
      <Button asChild size="icon" variant="ghost" aria-label={`Ouvrir la feuille du combat ${match.number}`}>
        <Link href={matchSheetHref(competitionId, match.id)}>
          <ExternalLink />
        </Link>
      </Button>
      {actions}
    </div>
  );
}

function ArenaColumn({ competition, arena, canManage }: { competition: CompetitionDto; arena: ArenaScheduleDto; canManage: boolean }) {
  const invalidate = useInvalidateSanda(competition.id);
  const reorder = useMutation({
    mutationFn: (matchIds: string[]) =>
      api(`/competitions/${competition.id}/arenas/${arena.arenaId}/schedule`, { method: 'PUT', body: { matchIds } }),
    onSuccess: () => void invalidate(),
    onError: (e) => toast.error(e.message),
  });
  const unschedule = useMutation({
    mutationFn: (matchId: string) => api(`/competitions/${competition.id}/matches/schedule`, { method: 'POST', body: { matchIds: [matchId], arenaId: null } }),
    onSuccess: () => void invalidate(),
    onError: (e) => toast.error(e.message),
  });
  const ids = arena.matches.map((m) => m.id);
  const move = (index: number, delta: number) => {
    const next = [...ids];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item!);
    reorder.mutate(next);
  };

  return (
    <Card data-testid={`arena-schedule-${arena.arenaNumber}`}>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between gap-2 text-base">
          <span>{arena.arenaName}</span>
          <Button asChild size="sm" variant="outline">
            <Link href={judgePadHref(competition.id, arena.arenaId)}>
              <Tablet /> Pupitre
            </Link>
          </Button>
        </CardTitle>
        <CardDescription>
          {arena.matches.length} combat{arena.matches.length > 1 ? 's' : ''} au programme
          {arena.current ? ` · actuel : n° ${arena.current.number}` : ''}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {arena.matches.length === 0 ? <p className="text-sm text-muted-foreground">Aucun combat sur cette aire.</p> : null}
        {arena.matches.map((m, i) => {
          const movable = canManage && NOT_STARTED.has(m.status);
          return (
            <MatchLine
              key={m.id}
              match={m}
              competitionId={competition.id}
              current={arena.current?.id === m.id}
              actions={
                movable ? (
                  <div className="flex">
                    <Button size="icon" variant="ghost" aria-label={`Monter le combat ${m.number}`} disabled={i === 0 || reorder.isPending} onClick={() => move(i, -1)}>
                      <ArrowUp />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Descendre le combat ${m.number}`}
                      disabled={i === arena.matches.length - 1 || reorder.isPending}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowDown />
                    </Button>
                    <Button size="icon" variant="ghost" aria-label={`Retirer le combat ${m.number} du programme`} onClick={() => unschedule.mutate(m.id)}>
                      <X />
                    </Button>
                  </div>
                ) : null
              }
            />
          );
        })}
      </CardContent>
    </Card>
  );
}

/** Onglet « Programme » : répartition des combats sur les aires et ordre de passage. */
export function ScheduleTab({ competition }: { competition: CompetitionDto }) {
  useLiveCompetition(competition.id);
  const { can } = usePermissions();
  const canManage = can(PERMISSIONS.MATCHES_MANAGE, { competitionId: competition.id });
  const schedule = useSchedule(competition.id);
  const unscheduled = useMatches(competition.id, { unscheduled: true });
  const invalidate = useInvalidateSanda(competition.id);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [arenaId, setArenaId] = useState('');

  const assign = useMutation({
    mutationFn: () => api(`/competitions/${competition.id}/matches/schedule`, { method: 'POST', body: { matchIds: [...picked], arenaId } }),
    onSuccess: () => {
      toast.success(`${picked.size} combat${picked.size > 1 ? 's' : ''} ajouté${picked.size > 1 ? 's' : ''} au programme`);
      setPicked(new Set());
      void invalidate();
    },
  });

  if (schedule.isLoading || unscheduled.isLoading) return <LoadingBlock />;
  const waiting = (unscheduled.data ?? []).filter((m) => m.status !== 'CANCELLED');
  const allPicked = waiting.length > 0 && waiting.every((m) => picked.has(m.id));

  return (
    <div className="flex flex-col gap-6">
      <ErrorAlert error={schedule.error ?? unscheduled.error} />
      <Card>
        <CardHeader>
          <CardTitle>Combats à programmer</CardTitle>
          <CardDescription>
            Les combats sont ajoutés à la fin du programme de l&apos;aire choisie. Un combat commencé ne change plus d&apos;aire.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {waiting.length === 0 ? (
            <p className="text-sm text-muted-foreground">Tous les combats sont programmés (ou aucun tableau n&apos;a été tiré).</p>
          ) : (
            <>
              {canManage ? (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={allPicked} onChange={(e) => setPicked(e.target.checked ? new Set(waiting.map((m) => m.id)) : new Set())} />
                    Tout sélectionner
                  </label>
                  <div className="flex-1" />
                  <Select aria-label="Aire de destination" className="w-48" value={arenaId} onChange={(e) => setArenaId(e.target.value)}>
                    <option value="">Aire…</option>
                    {(schedule.data ?? []).map((a) => (
                      <option key={a.arenaId} value={a.arenaId}>
                        {a.arenaName}
                      </option>
                    ))}
                  </Select>
                  <Button disabled={!arenaId || picked.size === 0 || assign.isPending} onClick={() => assign.mutate()}>
                    {assign.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
                    Ajouter au programme
                  </Button>
                </div>
              ) : null}
              <ErrorAlert error={assign.error} />
              <div className="grid gap-2 lg:grid-cols-2">
                {waiting.map((m) => (
                  <div key={m.id} className="flex items-center gap-2">
                    {canManage ? (
                      <Checkbox
                        aria-label={`Choisir le combat ${m.number}`}
                        checked={picked.has(m.id)}
                        onChange={(e) =>
                          setPicked((s) => {
                            const next = new Set(s);
                            if (e.target.checked) next.add(m.id);
                            else next.delete(m.id);
                            return next;
                          })
                        }
                      />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <MatchLine match={m} competitionId={competition.id} />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        {(schedule.data ?? []).map((arena) => (
          <ArenaColumn key={arena.arenaId} competition={competition} arena={arena} canManage={canManage} />
        ))}
        {schedule.data?.length === 0 ? <p className="text-sm text-muted-foreground">Aucune aire active : ajoutez-en dans l&apos;onglet Aires.</p> : null}
      </div>
    </div>
  );
}
