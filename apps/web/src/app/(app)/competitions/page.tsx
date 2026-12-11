'use client';

import { useQuery } from '@tanstack/react-query';
import { COMPETITION_STATUS_LABELS, DISCIPLINE_LABELS, PERMISSIONS } from '@wcp/shared';
import type { CompetitionDto, Paginated } from '@wcp/types';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent } from '@wcp/ui/card';
import { Checkbox } from '@wcp/ui/checkbox';
import { Input } from '@wcp/ui/input';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { Plus, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ErrorAlert, LoadingBlock, PageHeader, Pagination } from '@/components/common';
import { CompetitionFormDialog } from '@/components/competition/competition-form';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { COMPETITION_STATUS_VARIANTS, formatDay } from '@/lib/labels';
import { competitionHref } from '@/lib/routes';

export default function CompetitionsPage() {
  const router = useRouter();
  const { can } = usePermissions();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const { data, error, isLoading } = useQuery({
    queryKey: ['competitions', 'list', { page, search, includeArchived }],
    queryFn: () =>
      api<Paginated<CompetitionDto>>('/competitions', { query: { page, pageSize: 25, search, includeArchived } }),
    placeholderData: (previous) => previous,
  });

  return (
    <>
      <PageHeader
        title="Compétitions"
        description="Préparation, inscriptions, catégories, pesées. Une compétition archivée n'est plus modifiable."
        actions={
          can(PERMISSIONS.COMPETITIONS_CREATE) ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus /> Nouvelle compétition
            </Button>
          ) : null
        }
      />
      <Card>
        <CardContent className="pt-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Rechercher par nom, ville ou organisateur"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} />
              Afficher les archivées
            </label>
          </div>
          <ErrorAlert error={error} />
          {isLoading ? (
            <LoadingBlock />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Compétition</TableHead>
                    <TableHead>Dates</TableHead>
                    <TableHead>Disciplines</TableHead>
                    <TableHead>État</TableHead>
                    <TableHead className="text-right">Inscriptions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data?.items.length ? (
                    data.items.map((c) => (
                      <TableRow key={c.id} className="cursor-pointer" onClick={() => router.push(competitionHref(c.id))}>
                        <TableCell>
                          <div className="font-medium">{c.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {c.city} ({c.country}) · {c.organizerName}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          {formatDay(c.startDate)}
                          {c.endDate !== c.startDate ? ` → ${formatDay(c.endDate)}` : ''}
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            {c.disciplines.map((d) => (
                              <Badge key={d} variant="secondary">
                                {DISCIPLINE_LABELS[d]}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={COMPETITION_STATUS_VARIANTS[c.status]}>{COMPETITION_STATUS_LABELS[c.status]}</Badge>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{c.counts.registrations}</TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableEmpty colSpan={5}>
                      {search ? 'Aucune compétition ne correspond à la recherche.' : 'Aucune compétition pour le moment.'}
                    </TableEmpty>
                  )}
                </TableBody>
              </Table>
              {data ? <Pagination page={page} pageSize={25} total={data.total} onChange={setPage} /> : null}
            </>
          )}
        </CardContent>
      </Card>
      <CompetitionFormDialog open={createOpen} onOpenChange={setCreateOpen} onSaved={(c) => router.push(competitionHref(c.id))} />
    </>
  );
}
