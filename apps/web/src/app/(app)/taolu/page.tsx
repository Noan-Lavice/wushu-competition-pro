'use client';

import { useQuery } from '@tanstack/react-query';
import { COMPETITION_STATUS_LABELS, OFFICIAL_FUNCTION_LABELS } from '@wcp/shared';
import type { CompetitionDto, Paginated } from '@wcp/types';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { ClipboardList, ExternalLink, ListOrdered, Tablet, Trophy } from 'lucide-react';
import Link from 'next/link';
import { ErrorAlert, LoadingBlock, PageHeader } from '@/components/common';
import { api } from '@/lib/api';
import { COMPETITION_STATUS_VARIANTS, formatDay } from '@/lib/labels';
import { competitionHref, performanceSheetHref, resultsHref, taoluPadHref } from '@/lib/routes';
import { useMyArenas } from '@/lib/sanda';

const TAOLU_FUNCTIONS = new Set(['TAOLU_JUDGE', 'TAOLU_HEAD_JUDGE', 'TABLE_SECRETARY', 'TIMEKEEPER', 'ARENA_MANAGER']);

/** Point d'entrée Taolu : mes aires d'officiel et compétitions en cours. */
export default function TaoluPage() {
  const myArenas = useMyArenas();
  const competitions = useQuery({
    queryKey: ['competitions', 'taolu-home'],
    queryFn: () => api<Paginated<CompetitionDto>>('/competitions', { query: { page: 1, pageSize: 100 } }),
  });
  const taoluCompetitions = (competitions.data?.items ?? []).filter(
    (c) => c.disciplines.includes('TAOLU') && ['REGISTRATION_CLOSED', 'IN_PROGRESS', 'FINISHED'].includes(c.status),
  );
  const taoluIds = new Set((competitions.data?.items ?? []).filter((c) => c.disciplines.includes('TAOLU')).map((c) => c.id));
  const arenas = (myArenas.data ?? []).filter((a) => taoluIds.has(a.competitionId) && a.functions.some((f) => TAOLU_FUNCTIONS.has(f.function)));

  return (
    <>
      <PageHeader title="Taolu" description="Passages : ordre de passage, programme des aires, fiches de notation et pupitres des juges." />
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Mes aires</CardTitle>
            <CardDescription>Aires où vous faites partie du jury Taolu. Le pupitre suit automatiquement le passage en cours.</CardDescription>
          </CardHeader>
          <CardContent>
            <ErrorAlert error={myArenas.error} />
            {myArenas.isLoading || competitions.isLoading ? (
              <LoadingBlock />
            ) : arenas.length ? (
              <div className="grid gap-3 md:grid-cols-2">
                {arenas.map((a) => (
                  <div key={a.arenaId} className="flex flex-col gap-3 rounded-lg border p-4" data-testid={`my-taolu-arena-${a.arenaName}`}>
                    <div>
                      <div className="font-semibold">{a.arenaName}</div>
                      <div className="text-sm text-muted-foreground">{a.competitionName}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {a.functions.map((f) => (
                          <Badge key={`${f.function}-${f.panelGroup ?? ''}-${f.seatNumber ?? ''}`} variant="secondary">
                            {OFFICIAL_FUNCTION_LABELS[f.function]}
                            {f.panelGroup || f.seatNumber ? ` ${f.panelGroup ?? ''}${f.seatNumber ?? ''}` : ''}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button asChild size="sm">
                        <Link href={taoluPadHref(a.competitionId, a.arenaId)}>
                          <Tablet /> Pupitre Taolu
                        </Link>
                      </Button>
                      {a.currentPerformanceId ? (
                        <Button asChild size="sm" variant="outline">
                          <Link href={performanceSheetHref(a.competitionId, a.currentPerformanceId)}>
                            <ExternalLink /> Fiche du passage en cours
                          </Link>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Vous n&apos;êtes affecté au jury Taolu d&apos;aucune aire.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Compétitions</CardTitle>
            <CardDescription>Compétitions Taolu dont les inscriptions sont clôturées, en cours ou terminées.</CardDescription>
          </CardHeader>
          <CardContent>
            <ErrorAlert error={competitions.error} />
            {competitions.isLoading ? (
              <LoadingBlock />
            ) : taoluCompetitions.length ? (
              <ul className="divide-y rounded-md border">
                {taoluCompetitions.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {c.city} · {formatDay(c.startDate)}
                      </div>
                    </div>
                    <Badge variant={COMPETITION_STATUS_VARIANTS[c.status]}>{COMPETITION_STATUS_LABELS[c.status]}</Badge>
                    <Button asChild size="sm" variant="outline">
                      <Link href={competitionHref(c.id, 'ordre')}>
                        <ListOrdered /> Ordre de passage
                      </Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <Link href={competitionHref(c.id, 'programme-taolu')}>
                        <ClipboardList /> Programme
                      </Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <Link href={resultsHref(c.id)}>
                        <Trophy /> Résultats
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Aucune compétition Taolu prête pour les passages.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
