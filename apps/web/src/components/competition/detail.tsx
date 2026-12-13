'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { COMPETITION_STATUS_LABELS, DISCIPLINE_LABELS, PERMISSIONS } from '@wcp/shared';
import type { CompetitionDto, CompetitionStatus } from '@wcp/types';
import { Alert, AlertDescription, AlertTitle } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Tabs } from '@wcp/ui/tabs';
import { AlertTriangle, ArrowLeft, Copy, Lock, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorAlert, LoadingBlock, PageHeader, StatCard } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { COMPETITION_STATUS_VARIANTS, COMPETITION_TRANSITION_LABELS, formatDay } from '@/lib/labels';
import { useCompetition } from '@/lib/queries';
import { competitionHref, ruleVersionHref } from '@/lib/routes';
import { ArenasTab } from './arenas-tab';
import { CategoriesTab } from './categories-tab';
import { CompetitionFormDialog, DuplicateCompetitionDialog } from './competition-form';
import { RegistrationsTab } from './registrations-tab';
import { WeighInsTab } from './weigh-ins-tab';
import { BracketsTab } from '@/components/sanda/brackets-tab';
import { ScheduleTab } from '@/components/sanda/schedule-tab';
import { StartOrderTab } from '@/components/taolu/start-order-tab';
import { TaoluScheduleTab } from '@/components/taolu/taolu-schedule-tab';
import { RankingsView } from '@/components/results/rankings-view';

type TabValue = 'general' | 'aires' | 'categories' | 'inscriptions' | 'pesees' | 'tableaux' | 'programme' | 'ordre' | 'programme-taolu' | 'resultats';

/** Une compétition terminée ou archivée n'est plus modifiable. */
export function isLocked(competition: CompetitionDto): boolean {
  return competition.status === 'FINISHED' || competition.status === 'ARCHIVED';
}

const TRANSITION_DETAILS: Partial<Record<CompetitionStatus, string>> = {
  REGISTRATION_OPEN: 'Les inscriptions pourront être saisies et importées.',
  REGISTRATION_CLOSED: 'Plus aucune nouvelle inscription ne sera acceptée. Les pesées et validations restent possibles.',
  IN_PROGRESS: 'La compétition passe en déroulement.',
  FINISHED: 'La compétition ne sera plus modifiable (catégories, inscriptions, pesées). Elle pourra être rouverte (retour « En cours ») tant qu’elle n’est pas archivée.',
  ARCHIVED: 'Action définitive : la compétition sera en lecture seule, y compris dans la base de données. Elle reste consultable et peut être dupliquée.',
  PREPARATION: 'Les inscriptions seront fermées.',
};

function GeneralTab({ competition }: { competition: CompetitionDto }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { can } = usePermissions();
  const ctx = { competitionId: competition.id };
  const canManage = can(PERMISSIONS.COMPETITIONS_MANAGE, ctx);
  const canArchive = can(PERMISSIONS.COMPETITIONS_ARCHIVE, ctx);
  const [editOpen, setEditOpen] = useState(false);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [target, setTarget] = useState<CompetitionStatus | null>(null);

  const changeStatus = useMutation({
    mutationFn: (status: CompetitionStatus) =>
      api<CompetitionDto>(`/competitions/${competition.id}/status`, { method: 'POST', body: { status } }),
    onSuccess: (updated) => {
      toast.success(`Nouvel état : ${COMPETITION_STATUS_LABELS[updated.status]}`);
      void queryClient.invalidateQueries({ queryKey: ['competitions'] });
    },
  });

  const transitions = competition.allowedTransitions.filter(
    (s) => (s === 'FINISHED' || s === 'ARCHIVED' ? canArchive : canManage),
  );

  return (
    <div className="flex flex-col gap-6">
      {competition.status === 'PREPARATION' && competition.openingBlockers.length > 0 ? (
        <Alert variant="warning">
          <AlertTriangle className="size-4" />
          <AlertTitle>Avant d&apos;ouvrir les inscriptions</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {competition.openingBlockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}
      {competition.status === 'ARCHIVED' ? (
        <Alert variant="info">
          <Lock className="size-4" />
          <AlertDescription>Compétition archivée le {formatDay(competition.archivedAt?.slice(0, 10))} : lecture seule.</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Aires" value={competition.counts.arenas} />
        <StatCard label="Catégories" value={competition.counts.categories} />
        <StatCard label="Inscriptions" value={competition.counts.registrations} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Informations</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Organisateur</dt>
              <dd>{competition.organizerName}</dd>
              <dt className="text-muted-foreground">Fédération</dt>
              <dd>{competition.federationName ?? '—'}</dd>
              <dt className="text-muted-foreground">Lieu</dt>
              <dd>
                {competition.address ? `${competition.address}, ` : ''}
                {competition.city} ({competition.country})
              </dd>
              <dt className="text-muted-foreground">Dates</dt>
              <dd>
                du {formatDay(competition.startDate)} au {formatDay(competition.endDate)}
              </dd>
              <dt className="text-muted-foreground">Référence de l&apos;âge</dt>
              <dd>{formatDay(competition.ageReferenceDate)}</dd>
              {competition.disciplines.map((d) => {
                const version = d === 'TAOLU' ? competition.taoluRuleVersion : competition.sandaRuleVersion;
                return (
                  <div key={d} className="contents">
                    <dt className="text-muted-foreground">Règlement {DISCIPLINE_LABELS[d]}</dt>
                    <dd>
                      {version ? (
                        <Link className="text-primary underline-offset-4 hover:underline" href={ruleVersionHref(version.id)}>
                          {version.ruleSetName} — version {version.version}
                        </Link>
                      ) : (
                        <span className="text-warning-foreground">non choisi</span>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              {canManage && !isLocked(competition) ? (
                <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}>
                  <Pencil /> Modifier
                </Button>
              ) : null}
              {can(PERMISSIONS.COMPETITIONS_CREATE) ? (
                <Button size="sm" variant="outline" onClick={() => setDuplicateOpen(true)}>
                  <Copy /> Dupliquer
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Déroulement</CardTitle>
            <CardDescription>
              Préparation → inscriptions ouvertes → inscriptions clôturées → en cours → terminée → archivée. Un retour d&apos;une
              étape est possible, sauf après l&apos;archivage.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="text-sm">
              État actuel :{' '}
              <Badge variant={COMPETITION_STATUS_VARIANTS[competition.status]}>{COMPETITION_STATUS_LABELS[competition.status]}</Badge>
            </div>
            {transitions.length ? (
              <div className="flex flex-wrap gap-2">
                {transitions.map((status) => (
                  <Button
                    key={status}
                    size="sm"
                    variant={status === 'ARCHIVED' ? 'destructive' : 'outline'}
                    disabled={status === 'REGISTRATION_OPEN' && competition.openingBlockers.length > 0}
                    onClick={() => setTarget(status)}
                  >
                    {COMPETITION_TRANSITION_LABELS[status]}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Aucun changement d&apos;état possible avec vos droits.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {target ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setTarget(null)}
          title={`${COMPETITION_TRANSITION_LABELS[target]} ?`}
          description={TRANSITION_DETAILS[target] ?? ''}
          confirmLabel={COMPETITION_TRANSITION_LABELS[target]}
          destructive={target === 'ARCHIVED'}
          onConfirm={() => changeStatus.mutateAsync(target)}
        />
      ) : null}
      <CompetitionFormDialog open={editOpen} onOpenChange={setEditOpen} competition={competition} />
      <DuplicateCompetitionDialog
        competition={competition}
        open={duplicateOpen}
        onOpenChange={setDuplicateOpen}
        onDuplicated={(copy) => router.push(competitionHref(copy.id))}
      />
    </div>
  );
}

export function CompetitionDetail({ id, initialTab }: { id: string; initialTab: string | null }) {
  const { can } = usePermissions();
  const { data: competition, error, isLoading } = useCompetition(id);
  const [tab, setTab] = useState<TabValue>((initialTab as TabValue | null) ?? 'general');

  if (isLoading) return <LoadingBlock />;
  if (!competition) return <ErrorAlert error={error ?? new Error('Compétition introuvable')} />;

  const ctx = { competitionId: competition.id };
  const items: { value: TabValue; label: string }[] = [{ value: 'general', label: 'Général' }];
  if (can(PERMISSIONS.ARENAS_READ, ctx)) items.push({ value: 'aires', label: 'Aires' });
  items.push({ value: 'categories', label: 'Catégories' });
  if (can(PERMISSIONS.REGISTRATIONS_READ, ctx)) items.push({ value: 'inscriptions', label: 'Inscriptions' });
  if (competition.disciplines.includes('SANDA') && can(PERMISSIONS.WEIGHINS_READ, ctx)) items.push({ value: 'pesees', label: 'Pesées' });
  if (competition.disciplines.includes('SANDA') && can(PERMISSIONS.BRACKETS_READ, ctx)) items.push({ value: 'tableaux', label: 'Tableaux' });
  if (competition.disciplines.includes('SANDA') && can(PERMISSIONS.MATCHES_READ, ctx)) {
    items.push({ value: 'programme', label: competition.disciplines.includes('TAOLU') ? 'Programme Sanda' : 'Programme' });
  }
  if (competition.disciplines.includes('TAOLU') && can(PERMISSIONS.TAOLU_READ, ctx)) {
    items.push({ value: 'ordre', label: 'Ordre de passage' });
    items.push({ value: 'programme-taolu', label: competition.disciplines.includes('SANDA') ? 'Programme Taolu' : 'Programme' });
  }
  if (can(PERMISSIONS.RESULTS_READ, ctx)) items.push({ value: 'resultats', label: 'Résultats' });
  const current = items.some((i) => i.value === tab) ? tab : 'general';

  return (
    <>
      <Link href="/competitions/" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Compétitions
      </Link>
      <PageHeader
        title={competition.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge variant={COMPETITION_STATUS_VARIANTS[competition.status]}>{COMPETITION_STATUS_LABELS[competition.status]}</Badge>
            {competition.disciplines.map((d) => DISCIPLINE_LABELS[d]).join(' · ')} · {competition.city} ·{' '}
            {formatDay(competition.startDate)}
          </span>
        }
      />
      <Tabs className="mb-6 h-auto flex-wrap print:hidden" items={items} value={current} onChange={setTab} />
      {current === 'general' ? <GeneralTab competition={competition} /> : null}
      {current === 'aires' ? <ArenasTab competition={competition} /> : null}
      {current === 'categories' ? <CategoriesTab competition={competition} /> : null}
      {current === 'inscriptions' ? <RegistrationsTab competition={competition} /> : null}
      {current === 'pesees' ? <WeighInsTab competition={competition} /> : null}
      {current === 'tableaux' ? <BracketsTab competition={competition} /> : null}
      {current === 'programme' ? <ScheduleTab competition={competition} /> : null}
      {current === 'ordre' ? <StartOrderTab competition={competition} /> : null}
      {current === 'programme-taolu' ? <TaoluScheduleTab competition={competition} /> : null}
      {current === 'resultats' ? <RankingsView key={competition.id} competitionId={competition.id} categoryId={null} fixedCompetition /> : null}
    </>
  );
}
