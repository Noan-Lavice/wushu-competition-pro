'use client';

import { useQuery } from '@tanstack/react-query';
import { COMPETITION_STATUS_LABELS, OFFICIAL_FUNCTION_LABELS } from '@wcp/shared';
import type { CompetitionDto, Paginated } from '@wcp/types';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { ClipboardList, ExternalLink, Network, Tablet } from 'lucide-react';
import Link from 'next/link';
import { ErrorAlert, LoadingBlock, PageHeader } from '@/components/common';
import { api } from '@/lib/api';
import { COMPETITION_STATUS_VARIANTS, formatDay } from '@/lib/labels';
import { competitionHref, judgePadHref, matchSheetHref } from '@/lib/routes';
import { useMyArenas } from '@/lib/sanda';

/** Point d'entrée Sanda : mes aires d'officiel et compétitions en cours. */
export default function SandaPage() {
  const myArenas = useMyArenas();
  const competitions = useQuery({
    queryKey: ['competitions', 'sanda-home'],
    queryFn: () => api<Paginated<CompetitionDto>>('/competitions', { query: { page: 1, pageSize: 100 } }),
  });
  const sandaCompetitions = (competitions.data?.items ?? []).filter(
    (c) => c.disciplines.includes('SANDA') && ['REGISTRATION_CLOSED', 'IN_PROGRESS', 'FINISHED'].includes(c.status),
  );

  return (
    <>
      <PageHeader title="Sanda" description="Combats : tableaux, programme des aires, feuilles de combat et pupitres des juges." />
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Mes aires</CardTitle>
            <CardDescription>Aires où vous faites partie du jury. Le pupitre suit automatiquement le combat en cours.</CardDescription>
          </CardHeader>
          <CardContent>
            <ErrorAlert error={myArenas.error} />
            {myArenas.isLoading ? (
              <LoadingBlock />
            ) : myArenas.data?.length ? (
              <div className="grid gap-3 md:grid-cols-2">
                {myArenas.data.map((a) => (
                  <div key={a.arenaId} className="flex flex-col gap-3 rounded-lg border p-4" data-testid={`my-arena-${a.arenaName}`}>
                    <div>
                      <div className="font-semibold">{a.arenaName}</div>
                      <div className="text-sm text-muted-foreground">{a.competitionName}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {a.functions.map((f) => (
                          <Badge key={`${f.function}-${f.seatNumber ?? ''}`} variant="secondary">
                            {OFFICIAL_FUNCTION_LABELS[f.function]}
                            {f.seatNumber ? ` ${f.seatNumber}` : ''}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button asChild size="sm">
                        <Link href={judgePadHref(a.competitionId, a.arenaId)}>
                          <Tablet /> Pupitre
                        </Link>
                      </Button>
                      {a.currentMatchId ? (
                        <Button asChild size="sm" variant="outline">
                          <Link href={matchSheetHref(a.competitionId, a.currentMatchId)}>
                            <ExternalLink /> Feuille du combat en cours
                          </Link>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Vous n&apos;êtes affecté au jury d&apos;aucune aire.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Compétitions</CardTitle>
            <CardDescription>Compétitions Sanda dont les inscriptions sont clôturées, en cours ou terminées.</CardDescription>
          </CardHeader>
          <CardContent>
            <ErrorAlert error={competitions.error} />
            {competitions.isLoading ? (
              <LoadingBlock />
            ) : sandaCompetitions.length ? (
              <ul className="divide-y rounded-md border">
                {sandaCompetitions.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {c.city} · {formatDay(c.startDate)}
                      </div>
                    </div>
                    <Badge variant={COMPETITION_STATUS_VARIANTS[c.status]}>{COMPETITION_STATUS_LABELS[c.status]}</Badge>
                    <Button asChild size="sm" variant="outline">
                      <Link href={competitionHref(c.id, 'tableaux')}>
                        <Network /> Tableaux
                      </Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <Link href={competitionHref(c.id, 'programme')}>
                        <ClipboardList /> Programme
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Aucune compétition Sanda prête pour les combats.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
