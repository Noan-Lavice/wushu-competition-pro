'use client';

import { useMutation } from '@tanstack/react-query';
import { PERMISSIONS } from '@wcp/shared';
import type { CompetitionDto, PerformanceSummaryDto, TaoluArenaScheduleDto } from '@wcp/types';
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
import { performanceSheetHref, taoluPadHref } from '@/lib/routes';
import {
  formatScore,
  isNotStarted,
  moveItem,
  PERFORMANCE_STATUS_LABELS,
  PERFORMANCE_STATUS_VARIANTS,
  useInvalidateTaolu,
  useLiveTaoluCompetition,
  useTaoluPerformances,
  useTaoluSchedule,
} from '@/lib/taolu';

function PerformanceLine({
  p,
  competitionId,
  current,
  actions,
}: {
  p: PerformanceSummaryDto;
  competitionId: string;
  current?: boolean;
  actions?: React.ReactNode;
}) {
  return (
    <div
      className={cn('flex items-center gap-3 rounded-md border px-3 py-2 text-sm', current && 'border-primary bg-primary/5')}
      data-testid={`schedule-performance-${p.categoryCode}-${p.order}`}
    >
      <div className="w-10 text-center">
        <div className="text-[10px] uppercase text-muted-foreground">{p.sequence ? 'Rang' : 'N°'}</div>
        <div className="font-bold tabular-nums">{p.sequence ?? p.order}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{p.athlete.athleteName}</div>
        <div className="truncate text-xs text-muted-foreground">
          {p.categoryCode} · passage n° {p.order}
          {p.event ? ` · ${p.event}` : ''}
          {p.athlete.clubName ? ` · ${p.athlete.clubName}` : ''}
        </div>
      </div>
      {p.finalScore ? <span className="font-semibold tabular-nums">{formatScore(p.finalScore)}</span> : null}
      <Badge variant={PERFORMANCE_STATUS_VARIANTS[p.status]}>{current && isNotStarted(p.status) ? 'Au prochain' : PERFORMANCE_STATUS_LABELS[p.status]}</Badge>
      <Button asChild size="icon" variant="ghost" aria-label={`Ouvrir la fiche du passage ${p.categoryCode} n° ${p.order}`}>
        <Link href={performanceSheetHref(competitionId, p.id)}>
          <ExternalLink />
        </Link>
      </Button>
      {actions}
    </div>
  );
}

function ArenaColumn({ competition, arena, canManage }: { competition: CompetitionDto; arena: TaoluArenaScheduleDto; canManage: boolean }) {
  const invalidate = useInvalidateTaolu(competition.id);
  const reorder = useMutation({
    mutationFn: (performanceIds: string[]) =>
      api(`/competitions/${competition.id}/arenas/${arena.arenaId}/taolu-schedule`, { method: 'PUT', body: { performanceIds } }),
    onSuccess: () => void invalidate(),
    onError: (e) => toast.error(e.message),
  });
  const unschedule = useMutation({
    mutationFn: (performanceId: string) =>
      api(`/competitions/${competition.id}/taolu/performances/schedule`, { method: 'POST', body: { performanceIds: [performanceId], arenaId: null } }),
    onSuccess: () => void invalidate(),
    onError: (e) => toast.error(e.message),
  });
  const ids = arena.performances.map((p) => p.id);
  const highlighted = arena.current?.id ?? arena.next?.id;

  return (
    <Card data-testid={`taolu-arena-schedule-${arena.arenaNumber}`}>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between gap-2 text-base">
          <span>{arena.arenaName}</span>
          <Button asChild size="sm" variant="outline">
            <Link href={taoluPadHref(competition.id, arena.arenaId)}>
              <Tablet /> Pupitre Taolu
            </Link>
          </Button>
        </CardTitle>
        <CardDescription>
          {arena.performances.length} passage{arena.performances.length > 1 ? 's' : ''} au programme
          {arena.current ? ` · en cours : ${arena.current.athlete.athleteName}` : ''}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {arena.performances.length === 0 ? <p className="text-sm text-muted-foreground">Aucun passage sur cette aire.</p> : null}
        {arena.performances.map((p, i) => {
          const movable = canManage && isNotStarted(p.status);
          return (
            <PerformanceLine
              key={p.id}
              p={p}
              competitionId={competition.id}
              current={highlighted === p.id}
              actions={
                movable ? (
                  <div className="flex">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Monter le passage de ${p.athlete.athleteName}`}
                      disabled={i === 0 || reorder.isPending}
                      onClick={() => reorder.mutate(moveItem(ids, i, -1))}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Descendre le passage de ${p.athlete.athleteName}`}
                      disabled={i === ids.length - 1 || reorder.isPending}
                      onClick={() => reorder.mutate(moveItem(ids, i, 1))}
                    >
                      <ArrowDown />
                    </Button>
                    <Button size="icon" variant="ghost" aria-label={`Retirer le passage de ${p.athlete.athleteName} du programme`} onClick={() => unschedule.mutate(p.id)}>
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

/** Onglet « Programme Taolu » : répartition des passages sur les aires et ordre sur chaque aire. */
export function TaoluScheduleTab({ competition }: { competition: CompetitionDto }) {
  useLiveTaoluCompetition(competition.id);
  const { can } = usePermissions();
  const canManage = can(PERMISSIONS.TAOLU_MANAGE, { competitionId: competition.id });
  const schedule = useTaoluSchedule(competition.id);
  const unscheduled = useTaoluPerformances(competition.id, { unscheduled: true });
  const invalidate = useInvalidateTaolu(competition.id);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [arenaId, setArenaId] = useState('');

  const assign = useMutation({
    mutationFn: () =>
      api(`/competitions/${competition.id}/taolu/performances/schedule`, {
        method: 'POST',
        // Ajoutés dans l'ordre de passage de chaque catégorie.
        body: { performanceIds: waiting.filter((p) => picked.has(p.id)).map((p) => p.id), arenaId },
      }),
    onSuccess: () => {
      toast.success(`${picked.size} passage${picked.size > 1 ? 's' : ''} ajouté${picked.size > 1 ? 's' : ''} au programme`);
      setPicked(new Set());
      void invalidate();
    },
  });

  if (schedule.isLoading || unscheduled.isLoading) return <LoadingBlock />;
  const waiting = (unscheduled.data ?? []).filter((p) => p.status !== 'CANCELLED');
  const allPicked = waiting.length > 0 && waiting.every((p) => picked.has(p.id));
  const categories = [...new Set(waiting.map((p) => p.categoryCode))];

  return (
    <div className="flex flex-col gap-6">
      <ErrorAlert error={schedule.error ?? unscheduled.error} />
      <Card>
        <CardHeader>
          <CardTitle>Passages à programmer</CardTitle>
          <CardDescription>
            Ajoutés à la fin du programme de l&apos;aire choisie, dans l&apos;ordre de passage de leur catégorie. Un passage commencé ne
            change plus d&apos;aire.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {waiting.length === 0 ? (
            <p className="text-sm text-muted-foreground">Tous les passages sont programmés (ou aucun ordre de passage n&apos;est établi).</p>
          ) : (
            <>
              {canManage ? (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={allPicked} onChange={(e) => setPicked(e.target.checked ? new Set(waiting.map((p) => p.id)) : new Set())} />
                    Tout sélectionner
                  </label>
                  {categories.map((code) => (
                    <Button
                      key={code}
                      size="sm"
                      variant="ghost"
                      onClick={() => setPicked(new Set([...picked, ...waiting.filter((p) => p.categoryCode === code).map((p) => p.id)]))}
                    >
                      + {code}
                    </Button>
                  ))}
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
                {waiting.map((p) => (
                  <div key={p.id} className="flex items-center gap-2">
                    {canManage ? (
                      <Checkbox
                        aria-label={`Choisir le passage de ${p.athlete.athleteName}`}
                        checked={picked.has(p.id)}
                        onChange={(e) =>
                          setPicked((s) => {
                            const next = new Set(s);
                            if (e.target.checked) next.add(p.id);
                            else next.delete(p.id);
                            return next;
                          })
                        }
                      />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <PerformanceLine p={p} competitionId={competition.id} />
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
