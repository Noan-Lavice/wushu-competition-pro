'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MATCH_STATUS_LABELS, PERMISSIONS } from '@wcp/shared';
import type { ArenaDto, ArenaOverviewDto, ArenaProgrammeDto, ArenasOverviewDto, MatchStatus, PerformanceStatus, PlanScheduleResultDto, ProgrammeItemDto } from '@wcp/types';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { cn } from '@wcp/ui/utils';
import { AlertTriangle, CalendarClock, Clock, ExternalLink, Gavel, ListOrdered, Loader2, MonitorPlay, RefreshCw, Settings2, Tablet } from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { ErrorAlert, Field, LoadingBlock } from '@/components/common';
import { LiveBadge } from '@/components/sanda/match-common';
import { OfficialsDialog } from '@/components/sanda/officials-dialog';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { delayLabel, formatTime, fromLocalInput, overviewKey, planningKey, toLocalInput, useArenasOverview, useLiveBoard } from '@/lib/board';
import { generalError, useForm } from '@/lib/forms';
import { ARENA_STATUS_LABELS } from '@/lib/labels';
import { competitionKey, useArenas, useCompetition } from '@/lib/queries';
import { useServerNow } from '@/lib/realtime';
import { competitionHref, matchSheetHref, performanceSheetHref } from '@/lib/routes';
import { clockView, formatClock } from '@/lib/sanda-format';
import { PERFORMANCE_STATUS_LABELS } from '@/lib/taolu-format';
import { planningSettingsSchema } from '@wcp/validation';

function statusLabel(item: ProgrammeItemDto): string {
  return item.kind === 'MATCH' ? MATCH_STATUS_LABELS[item.status as MatchStatus] : PERFORMANCE_STATUS_LABELS[item.status as PerformanceStatus];
}

function LiveClock({ programme }: { programme: ArenaProgrammeDto }) {
  const ticking = programme.clock?.phase === 'RUNNING' || programme.clock?.phase === 'REST';
  const now = useServerNow(ticking, 250);
  const view = clockView(programme.clock, now);
  if (!view) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 font-mono text-sm tabular-nums" data-testid="board-clock">
      <Clock className="size-3.5" /> {formatClock(view.mainMs, false)} <span className="font-sans text-xs text-muted-foreground">{view.label}</span>
    </span>
  );
}

function DelayBadge({ programme }: { programme: ArenaProgrammeDto }) {
  if (programme.delayMin === null) return <Badge variant="outline">Horaires non calculés</Badge>;
  return (
    <Badge variant={programme.late ? 'destructive' : programme.delayMin > 0 ? 'warning' : 'success'} data-testid="board-delay">
      {programme.late ? <AlertTriangle className="mr-1 size-3" /> : null}
      {delayLabel(programme.delayMin)}
    </Badge>
  );
}

function Programme({ competitionId, programme }: { competitionId: string; programme: ArenaProgrammeDto }) {
  const percent = programme.total ? Math.round((programme.done / programme.total) * 100) : 0;
  const current = programme.current;
  const sheetHref = current ? (current.kind === 'MATCH' ? matchSheetHref(competitionId, current.id) : performanceSheetHref(competitionId, current.id)) : null;
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3" data-testid={`board-${programme.discipline.toLowerCase()}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-medium">{programme.discipline === 'SANDA' ? 'Sanda' : 'Taolu'}</div>
        <DelayBadge programme={programme} />
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
        </div>
        <span data-testid="board-progress">
          {programme.done} / {programme.total} terminés
        </span>
      </div>
      {current ? (
        <div className={cn('rounded-md p-2', programme.running ? 'bg-primary/10' : 'bg-muted/60')}>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={programme.running ? 'default' : 'secondary'}>{programme.running ? 'En cours' : 'À suivre'}</Badge>
            <span className="font-semibold">{current.label}</span>
            <span className="text-muted-foreground">{current.categoryCode}</span>
            <span className="text-xs text-muted-foreground">{statusLabel(current)}</span>
            {programme.running && programme.clock ? <LiveClock programme={programme} /> : null}
          </div>
          <div className="mt-1 text-sm" data-testid="board-current">
            {current.athletes}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            {current.scheduledAt ? <span>Prévu {formatTime(current.scheduledAt)}</span> : null}
            {!programme.running && current.projectedStartAt ? <span>Estimé {formatTime(current.projectedStartAt)}</span> : null}
            {sheetHref ? (
              <Link className="inline-flex items-center gap-1 underline-offset-2 hover:underline" href={sheetHref}>
                <ExternalLink className="size-3" /> Fiche
              </Link>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Programme terminé.</p>
      )}
      {programme.startBlockers.length ? (
        <ul className="flex flex-col gap-0.5 text-xs text-warning-foreground" data-testid="board-blockers">
          {programme.startBlockers.map((b) => (
            <li key={b} className="flex items-start gap-1">
              <AlertTriangle className="mt-0.5 size-3 shrink-0" /> {b}
            </li>
          ))}
        </ul>
      ) : null}
      {programme.next.length ? (
        <ol className="flex flex-col gap-0.5 text-sm" data-testid="board-next">
          {programme.next.map((item) => (
            <li key={item.id} className="flex gap-2">
              <span className="w-12 shrink-0 tabular-nums text-muted-foreground">{formatTime(item.projectedStartAt ?? item.scheduledAt)}</span>
              <span className="shrink-0 font-medium">{item.label}</span>
              <span className="truncate text-muted-foreground">
                {item.categoryCode} · {item.athletes}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      {programme.projectedEndAt ? <div className="text-xs text-muted-foreground">Fin estimée : {formatTime(programme.projectedEndAt)}</div> : null}
    </div>
  );
}

function PlannedStart({ competitionId, arena, canManage }: { competitionId: string; arena: ArenaOverviewDto; canManage: boolean }) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(toLocalInput(arena.plannedStartAt));
  const save = useMutation({
    mutationFn: () => api(`/competitions/${competitionId}/arenas/${arena.arenaId}/planned-start`, { method: 'PUT', body: { plannedStartAt: fromLocalInput(value) } }),
    onSuccess: () => {
      toast.success(`Heure de début de ${arena.name} enregistrée`);
      void queryClient.invalidateQueries({ queryKey: overviewKey(competitionId) });
    },
    onError: (e) => toast.error(e.message),
  });
  if (!canManage) return <span className="text-sm">Début prévu : {arena.plannedStartAt ? formatTime(arena.plannedStartAt) : 'non renseigné'}</span>;
  const changed = value !== toLocalInput(arena.plannedStartAt);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Début prévu" htmlFor={`start-${arena.arenaId}`}>
        <Input id={`start-${arena.arenaId}`} type="datetime-local" className="w-56" value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
      {changed ? (
        <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" /> : null} Enregistrer
        </Button>
      ) : null}
    </div>
  );
}

function ArenaCard({
  competitionId,
  arena,
  canManage,
  disciplines,
  onOfficials,
}: {
  competitionId: string;
  arena: ArenaOverviewDto;
  canManage: boolean;
  disciplines: string[];
  onOfficials: () => void;
}) {
  const queryClient = useQueryClient();
  const status = useMutation({
    mutationFn: (next: string) => api(`/competitions/${competitionId}/arenas/${arena.arenaId}`, { method: 'PATCH', body: { status: next } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: overviewKey(competitionId) });
      void queryClient.invalidateQueries({ queryKey: [...competitionKey(competitionId), 'arenas'] });
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Card className={cn(arena.status !== 'ACTIVE' && 'opacity-80')} data-testid={`board-arena-${arena.number}`}>
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <span className="size-3 rounded-full border" style={{ background: arena.color ?? 'transparent' }} aria-hidden />
            {arena.name}
          </CardTitle>
          {canManage ? (
            <Select aria-label={`État de ${arena.name}`} className="w-36" value={arena.status} onChange={(e) => status.mutate(e.target.value)} disabled={status.isPending}>
              {Object.entries(ARENA_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          ) : (
            <Badge variant={arena.status === 'ACTIVE' ? 'success' : 'secondary'}>{ARENA_STATUS_LABELS[arena.status]}</Badge>
          )}
        </div>
        <PlannedStart key={arena.plannedStartAt ?? ''} competitionId={competitionId} arena={arena} canManage={canManage} />
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {arena.sanda ? <Programme competitionId={competitionId} programme={arena.sanda} /> : null}
        {arena.taolu ? <Programme competitionId={competitionId} programme={arena.taolu} /> : null}
        {!arena.sanda && !arena.taolu ? <p className="text-sm text-muted-foreground">Aucun combat ni passage programmé sur cette aire.</p> : null}

        <div className="text-sm">
          <div className="mb-1 font-medium">Jury</div>
          {arena.officials.length ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
              {arena.officials.map((o) => (
                <div key={o.function} className="contents">
                  <dt className="text-muted-foreground">{o.label}</dt>
                  <dd>{o.names.join(', ')}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-xs text-muted-foreground">Aucun officiel affecté.</p>
          )}
        </div>

        <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Tablet className="size-3.5" /> {arena.devices.authorized} appareil(s)
          </span>
          <span className="inline-flex items-center gap-1" data-testid="board-displays">
            <MonitorPlay className="size-3.5" /> {arena.displays.connected} / {arena.displays.total} écran(s) public(s) connecté(s)
          </span>
        </div>

        {arena.warnings.length ? (
          <ul className="flex flex-col gap-0.5 text-xs text-warning-foreground" data-testid="board-warnings">
            {arena.warnings.map((w) => (
              <li key={w} className="flex items-start gap-1">
                <AlertTriangle className="mt-0.5 size-3 shrink-0" /> {w}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={onOfficials}>
            <Gavel /> Jury
          </Button>
          {disciplines.includes('SANDA') ? (
            <Button asChild size="sm" variant="outline">
              <Link href={competitionHref(competitionId, 'programme')}>
                <ListOrdered /> Programme Sanda
              </Link>
            </Button>
          ) : null}
          {disciplines.includes('TAOLU') ? (
            <Button asChild size="sm" variant="outline">
              <Link href={competitionHref(competitionId, 'programme-taolu')}>
                <ListOrdered /> Programme Taolu
              </Link>
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

function PlanningDialog({ competitionId, overview, onClose }: { competitionId: string; overview: ArenasOverviewDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const planning = overview.planning;
  const form = useForm({
    sandaChangeoverSec: planning ? String(planning.sandaChangeoverSec) : '',
    taoluPerformanceSec: planning ? String(planning.taoluPerformanceSec) : '',
    delayThresholdMin: planning ? String(planning.delayThresholdMin) : '',
  });
  const save = useMutation({
    mutationFn: (body: unknown) => api(`/competitions/${competitionId}/planning`, { method: 'PUT', body }),
    onSuccess: () => {
      toast.success('Durées estimées enregistrées');
      void queryClient.invalidateQueries({ queryKey: overviewKey(competitionId) });
      void queryClient.invalidateQueries({ queryKey: planningKey(competitionId) });
      onClose();
    },
    onError: form.handleServerError,
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = form.validate(planningSettingsSchema);
    if (body) save.mutate(body);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Durées estimées</DialogTitle>
          <DialogDescription>
            Estimations de l&apos;organisation, utilisées seulement pour calculer les horaires et les retards. Ce ne sont pas des valeurs du
            règlement : la durée d&apos;un combat vient de ses rounds et repos, à laquelle s&apos;ajoute le temps entre deux combats.
          </DialogDescription>
        </DialogHeader>
        <form id="planning-form" className="grid gap-3" onSubmit={submit}>
          <ErrorAlert error={generalError(save.error)} />
          <Field label="Temps entre deux combats Sanda (secondes)" htmlFor="f-sandaChangeoverSec" error={form.errors.sandaChangeoverSec}>
            <Input type="number" min={0} max={3600} inputMode="numeric" {...form.bind('sandaChangeoverSec')} />
          </Field>
          <Field label="Durée moyenne d’un passage Taolu, appel et notation compris (secondes)" htmlFor="f-taoluPerformanceSec" error={form.errors.taoluPerformanceSec}>
            <Input type="number" min={30} max={3600} inputMode="numeric" {...form.bind('taoluPerformanceSec')} />
          </Field>
          <Field label="Signaler une aire à partir de (minutes de retard)" htmlFor="f-delayThresholdMin" error={form.errors.delayThresholdMin}>
            <Input type="number" min={1} max={120} inputMode="numeric" {...form.bind('delayThresholdMin')} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form="planning-form" disabled={save.isPending}>
            {save.isPending ? <Loader2 className="animate-spin" /> : null} Enregistrer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OfficialsAcrossArenas({ overview }: { overview: ArenasOverviewDto }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Officiels sur les aires</CardTitle>
        <CardDescription>Affectation des juges et officiels sur toutes les aires. Un officiel ne peut pas tenir deux postes en même temps.</CardDescription>
      </CardHeader>
      <CardContent>
        <Table data-testid="board-officials">
          <TableHeader>
            <TableRow>
              <TableHead>Officiel</TableHead>
              <TableHead>Affectations</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {overview.officials.length ? (
              overview.officials.map((o) => (
                <TableRow key={o.userId}>
                  <TableCell className="font-medium">
                    {o.name}
                    {o.severalArenas ? (
                      <Badge variant="warning" className="ml-2">
                        Plusieurs aires
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-sm">
                    {o.assignments
                      .map((a) => `${a.arenaName} : ${a.label}${a.seatNumber ? ` ${a.panelGroup ?? ''}${a.seatNumber}` : ''}`)
                      .join(' · ')}
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableEmpty colSpan={2}>Aucun officiel affecté.</TableEmpty>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

/** Tableau de suivi de toutes les aires d'une compétition, mis à jour en temps réel. */
export function ArenasBoard({ competitionId }: { competitionId: string }) {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canManage = can(PERMISSIONS.ARENAS_MANAGE, { competitionId });
  const overview = useArenasOverview(competitionId);
  const live = useLiveBoard(competitionId);
  const competition = useCompetition(competitionId);
  const arenas = useArenas(competitionId);
  const [planningOpen, setPlanningOpen] = useState(false);
  const [officialsFor, setOfficialsFor] = useState<ArenaDto | null>(null);

  const apply = useMutation({
    mutationFn: (mode: 'PLANNED_START' | 'CURRENT_PROGRESS') => api<PlanScheduleResultDto>(`/competitions/${competitionId}/planning/apply`, { method: 'POST', body: { mode } }),
    onSuccess: (result) => {
      toast.success(`${result.updated} horaire(s) prévu(s) mis à jour`, {
        description: result.skipped.length ? result.skipped.map((s) => `${s.arenaName} : ${s.reason}`).join(' · ') : undefined,
      });
      void queryClient.invalidateQueries({ queryKey: overviewKey(competitionId) });
    },
    onError: (e) => toast.error(e.message),
  });

  if (overview.isLoading) return <LoadingBlock />;
  if (overview.error || !overview.data) return <ErrorAlert error={overview.error} />;
  const data = overview.data;
  const late = data.arenas.filter((a) => a.sanda?.late || a.taolu?.late);
  const running = data.arenas.filter((a) => a.sanda?.running || a.taolu?.running).length;

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardContent className="flex flex-col gap-3 pt-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <LiveBadge live={live.joined} error={live.error} />
            <span data-testid="board-summary">
              {data.arenas.length} aire(s) · {running} en cours
              {late.length ? (
                <span className="ml-2 font-medium text-destructive">· en retard : {late.map((a) => a.name).join(', ')}</span>
              ) : null}
            </span>
            <span className="text-muted-foreground">
              {data.planning
                ? `Entre deux combats ${data.planning.sandaChangeoverSec} s · passage Taolu ${data.planning.taoluPerformanceSec} s · alerte à ${data.planning.delayThresholdMin} min`
                : 'Durées estimées non renseignées : pas de calcul des retards.'}
            </span>
          </div>
          {canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setPlanningOpen(true)}>
                <Settings2 /> Durées estimées
              </Button>
              <Button size="sm" variant="outline" disabled={!data.planning || apply.isPending} onClick={() => apply.mutate('PLANNED_START')}>
                <CalendarClock /> Calculer les horaires prévus
              </Button>
              <Button size="sm" variant="outline" disabled={!data.planning || apply.isPending} onClick={() => apply.mutate('CURRENT_PROGRESS')}>
                <RefreshCw /> Recaler sur l&apos;avancement
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {data.arenas.map((arena) => (
          <ArenaCard
            key={arena.arenaId}
            competitionId={competitionId}
            arena={arena}
            canManage={canManage}
            disciplines={competition.data?.disciplines ?? []}
            onOfficials={() => setOfficialsFor(arenas.data?.find((a) => a.id === arena.arenaId) ?? null)}
          />
        ))}
        {data.arenas.length === 0 ? <p className="text-sm text-muted-foreground">Aucune aire : créez-les depuis la fiche de la compétition (onglet Aires).</p> : null}
      </div>

      <OfficialsAcrossArenas overview={data} />

      {planningOpen ? <PlanningDialog competitionId={competitionId} overview={data} onClose={() => setPlanningOpen(false)} /> : null}
      {officialsFor && competition.data ? (
        <OfficialsDialog
          competition={competition.data}
          arena={officialsFor}
          onClose={() => {
            setOfficialsFor(null);
            void queryClient.invalidateQueries({ queryKey: overviewKey(competitionId) });
          }}
        />
      ) : null}
    </div>
  );
}
