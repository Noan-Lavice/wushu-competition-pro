'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@wcp/shared';
import type { CompetitionDto, Paginated, RegistrationDto, WeighInDto } from '@wcp/types';
import { Alert, AlertDescription } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { recordWeighInSchema } from '@wcp/validation';
import { Info, Loader2, Scale, Search } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { ErrorAlert, Field, LoadingBlock, Pagination } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { generalError, useForm } from '@/lib/forms';
import { formatDateTime } from '@/lib/format';
import { formatKg, SEX_SHORT, WEIGH_IN_STATUS_LABELS, WEIGH_IN_STATUS_VARIANTS } from '@/lib/labels';
import { competitionKey, useCategories } from '@/lib/queries';
import { isLocked } from './detail';

const PAGE_SIZE = 50;

function WeighDialog({ competition, registration, onClose }: { competition: CompetitionDto; registration: RegistrationDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const form = useForm({ measuredWeightKg: '', notes: '' });
  const reweigh = registration.lastWeighIn !== null;
  const mutation = useMutation({
    mutationFn: (body: unknown) => api<RegistrationDto>(`/competitions/${competition.id}/weigh-ins`, { method: 'POST', body }),
    onSuccess: (updated) => {
      const last = updated.lastWeighIn;
      if (last?.result === 'COMPLIANT') toast.success(`${updated.athleteName} : ${formatKg(last.measuredWeightKg)}, pesée conforme`);
      else toast.error(`${updated.athleteName} : pesée non conforme${last?.detail ? ` — ${last.detail}` : ''}`, { duration: 15_000 });
      void queryClient.invalidateQueries({ queryKey: competitionKey(competition.id) });
      onClose();
    },
    onError: form.handleServerError,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const data = form.validate(recordWeighInSchema, { ...form.values, registrationId: registration.id });
    if (data) mutation.mutate(data);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {reweigh ? 'Nouvelle pesée' : 'Pesée'} — {registration.athleteName}
          </DialogTitle>
          <DialogDescription>
            Dossard {registration.bibNumber} · {registration.categoryCode} — {registration.categoryName}. Le résultat est calculé
            par le serveur selon les bornes de la catégorie et les tolérances du règlement Sanda. Une pesée enregistrée ne peut
            plus être modifiée.
          </DialogDescription>
        </DialogHeader>
        {reweigh && registration.lastWeighIn ? (
          <Alert variant="warning">
            <Info className="size-4" />
            <AlertDescription>
              Déjà pesé(e) : {formatKg(registration.lastWeighIn.measuredWeightKg)} (essai {registration.lastWeighIn.attemptNumber},{' '}
              {registration.lastWeighIn.result === 'COMPLIANT' ? 'conforme' : 'non conforme'}). Cette nouvelle pesée sera enregistrée
              comme repesée autorisée par vous.
            </AlertDescription>
          </Alert>
        ) : null}
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <Field label="Poids mesuré (kg)" htmlFor="f-measuredWeightKg" error={form.errors.measuredWeightKg} hint="Ex. 59,8">
            <Input inputMode="decimal" autoFocus className="h-14 text-2xl tabular-nums" {...form.bind('measuredWeightKg')} />
          </Field>
          <Field label="Remarque (facultatif)" htmlFor="f-notes" error={form.errors.notes}>
            <Input {...form.bind('notes')} />
          </Field>
          <ErrorAlert error={generalError(mutation.error)} />
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Annuler
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Loader2 className="animate-spin" /> : <Scale />}
              Enregistrer la pesée
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function WeighInsTab({ competition }: { competition: CompetitionDto }) {
  const { can } = usePermissions();
  const ctx = { competitionId: competition.id };
  const locked = isLocked(competition);
  const canRecord = can(PERMISSIONS.WEIGHINS_RECORD, ctx) && !locked;
  const canReweigh = can(PERMISSIONS.WEIGHINS_AUTHORIZE_REWEIGH, ctx) && !locked;
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ search: '', weighInStatus: 'PENDING', categoryId: '' });
  const [weighing, setWeighing] = useState<RegistrationDto | null>(null);
  const { data: categories } = useCategories(competition.id, 'SANDA');

  const registrations = useQuery({
    queryKey: [...competitionKey(competition.id), 'registrations', 'weigh', { page, ...filters }],
    queryFn: () =>
      api<Paginated<RegistrationDto>>(`/competitions/${competition.id}/registrations`, {
        query: { page, pageSize: PAGE_SIZE, discipline: 'SANDA', ...filters },
      }),
    placeholderData: (previous) => previous,
  });
  const recent = useQuery({
    queryKey: [...competitionKey(competition.id), 'weigh-ins', 'recent'],
    queryFn: () => api<Paginated<WeighInDto>>(`/competitions/${competition.id}/weigh-ins`, { query: { pageSize: 15 } }),
    refetchInterval: 15_000,
  });
  const sandaRules = competition.sandaRuleVersion;

  const setFilter = (key: keyof typeof filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFilters((f) => ({ ...f, [key]: e.target.value }));
    setPage(1);
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader>
          <CardTitle>Athlètes à peser</CardTitle>
          <CardDescription>
            {sandaRules
              ? `Tolérances et bornes : règlement ${sandaRules.ruleSetName} — version ${sandaRules.version}.`
              : 'Aucun règlement Sanda choisi : les pesées seront refusées tant qu’il manque.'}
            {canRecord && !canReweigh ? ' Une repesée doit être faite par une personne autorisée.' : ''}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-col gap-2 lg:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Nom ou dossard" value={filters.search} onChange={setFilter('search')} />
            </div>
            <Select className="lg:w-48" value={filters.weighInStatus} onChange={setFilter('weighInStatus')} aria-label="Filtrer par pesée">
              <option value="">Toutes</option>
              <option value="PENDING">{WEIGH_IN_STATUS_LABELS.PENDING}</option>
              <option value="PASSED">{WEIGH_IN_STATUS_LABELS.PASSED}</option>
              <option value="FAILED">{WEIGH_IN_STATUS_LABELS.FAILED}</option>
            </Select>
            <Select className="lg:w-56" value={filters.categoryId} onChange={setFilter('categoryId')} aria-label="Filtrer par catégorie">
              <option value="">Toutes les catégories</option>
              {(categories ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </Select>
          </div>
          <ErrorAlert error={registrations.error} />
          {registrations.isLoading ? (
            <LoadingBlock />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-20">Dossard</TableHead>
                    <TableHead>Athlète</TableHead>
                    <TableHead>Catégorie</TableHead>
                    <TableHead>Pesée</TableHead>
                    <TableHead className="w-32" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {registrations.data?.items.length ? (
                    registrations.data.items.map((r) => {
                      const inactive = r.status === 'CANCELLED' || r.status === 'REJECTED';
                      const already = r.lastWeighIn !== null;
                      const allowed = !inactive && (already ? canReweigh : canRecord);
                      return (
                        <TableRow key={r.id}>
                          <TableCell className="font-mono tabular-nums">{r.bibNumber}</TableCell>
                          <TableCell>
                            <div className="font-medium">{r.athleteName}</div>
                            <div className="text-xs text-muted-foreground">
                              {SEX_SHORT[r.athleteSex]} · {r.clubName ?? 'sans club'}
                              {r.declaredWeightKg ? ` · déclaré ${formatKg(r.declaredWeightKg)}` : ''}
                            </div>
                          </TableCell>
                          <TableCell>{r.categoryName}</TableCell>
                          <TableCell>
                            {inactive ? (
                              <Badge variant="secondary">Inscription inactive</Badge>
                            ) : (
                              <Badge variant={WEIGH_IN_STATUS_VARIANTS[r.weighInStatus]}>{WEIGH_IN_STATUS_LABELS[r.weighInStatus]}</Badge>
                            )}
                            {r.lastWeighIn ? (
                              <div className="mt-1 text-xs text-muted-foreground">{formatKg(r.lastWeighIn.measuredWeightKg)}</div>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-right">
                            {allowed ? (
                              <Button size="sm" variant={already ? 'outline' : 'default'} onClick={() => setWeighing(r)}>
                                <Scale /> {already ? 'Repeser' : 'Peser'}
                              </Button>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  ) : (
                    <TableEmpty colSpan={5}>Aucun athlète pour ces critères.</TableEmpty>
                  )}
                </TableBody>
              </Table>
              {registrations.data ? (
                <Pagination page={page} pageSize={PAGE_SIZE} total={registrations.data.total} onChange={setPage} />
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Dernières pesées</CardTitle>
          <CardDescription>Historique non modifiable.</CardDescription>
        </CardHeader>
        <CardContent>
          <ErrorAlert error={recent.error} />
          {recent.data?.items.length ? (
            <ul className="divide-y text-sm">
              {recent.data.items.map((w) => (
                <li key={w.id} className="py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{w.athleteName}</span>
                    <Badge variant={w.result === 'COMPLIANT' ? 'success' : 'destructive'}>{formatKg(w.measuredWeightKg)}</Badge>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {w.plannedWeightCategoryName} · essai {w.attemptNumber} · {w.officerName} · {formatDateTime(w.measuredAt)}
                  </div>
                  {w.result === 'NON_COMPLIANT' && w.detail ? <div className="text-xs text-destructive">{w.detail}</div> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Aucune pesée enregistrée.</p>
          )}
        </CardContent>
      </Card>
      {weighing ? <WeighDialog competition={competition} registration={weighing} onClose={() => setWeighing(null)} /> : null}
    </div>
  );
}
