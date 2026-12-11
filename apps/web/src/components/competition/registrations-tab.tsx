'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DISCIPLINE_LABELS, PERMISSIONS } from '@wcp/shared';
import type { AthleteDto, CategoryDto, CompetitionDto, Paginated, RegistrationDto, RegistrationStatus, WeighInDto } from '@wcp/types';
import { Alert, AlertDescription } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent } from '@wcp/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { Textarea } from '@wcp/ui/textarea';
import { createRegistrationSchema, updateRegistrationSchema } from '@wcp/validation';
import { AlertTriangle, Ban, Check, FileUp, Loader2, Plus, RotateCcw, Save, Search, UserPlus, X } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { AthleteFormDialog } from '@/components/athletes/athlete-form';
import { ErrorAlert, Field, LoadingBlock, Pagination } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { generalError, useForm } from '@/lib/forms';
import { formatDateTime } from '@/lib/format';
import {
  ADMIN_STATUS_LABELS,
  formatKg,
  PAYMENT_STATUS_LABELS,
  REGISTRATION_STATUS_LABELS,
  REGISTRATION_STATUS_VARIANTS,
  SEX_SHORT,
  WEIGH_IN_STATUS_LABELS,
  WEIGH_IN_STATUS_VARIANTS,
} from '@/lib/labels';
import { competitionKey, useCategories } from '@/lib/queries';
import { isLocked } from './detail';
import { ImportDialog } from './import-dialog';

const PAGE_SIZE = 50;

/** Les nouvelles inscriptions ne sont acceptées qu'en préparation ou inscriptions ouvertes. */
export function acceptsNewRegistrations(competition: CompetitionDto): boolean {
  return competition.status === 'PREPARATION' || competition.status === 'REGISTRATION_OPEN';
}

function categoryLabel(c: CategoryDto): string {
  return `${c.code} — ${c.name}`;
}

function categoryAccepts(category: CategoryDto, athlete: AthleteDto): boolean {
  return category.sex === 'MIXED' || category.sex === athlete.sex;
}

function showWarnings(registration: RegistrationDto) {
  for (const warning of registration.warnings ?? []) toast.warning(warning, { duration: 10_000 });
}

// ---------------------------------------------------------------------------
// Nouvelle inscription
// ---------------------------------------------------------------------------

function AddRegistrationDialog({ competition, onClose }: { competition: CompetitionDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { canAnywhere } = usePermissions();
  const [search, setSearch] = useState('');
  const [athlete, setAthlete] = useState<AthleteDto | null>(null);
  const [createAthlete, setCreateAthlete] = useState(false);
  const { data: categories } = useCategories(competition.id);
  const form = useForm({ categoryId: '', declaredWeightKg: '', feeAmountCents: '', notes: '' });

  const athletes = useQuery({
    queryKey: ['athletes', 'search', search],
    queryFn: () => api<Paginated<AthleteDto>>('/athletes', { query: { search, pageSize: 8 } }),
    enabled: search.trim().length >= 2 && !athlete,
  });

  const mutation = useMutation({
    mutationFn: (body: unknown) => api<RegistrationDto>(`/competitions/${competition.id}/registrations`, { method: 'POST', body }),
    onSuccess: (registration) => {
      toast.success(`${registration.athleteName} inscrit(e) en ${registration.categoryCode} — dossard ${registration.bibNumber}`);
      showWarnings(registration);
      void queryClient.invalidateQueries({ queryKey: competitionKey(competition.id) });
      void queryClient.invalidateQueries({ queryKey: ['competitions', 'list'] });
      onClose();
    },
    onError: form.handleServerError,
  });

  const eligible = (categories ?? []).filter((c) => !athlete || categoryAccepts(c, athlete));
  const selectedCategory = eligible.find((c) => c.id === form.values.categoryId);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!athlete) return;
    const data = form.validate(createRegistrationSchema, { ...form.values, athleteId: athlete.id });
    if (data) mutation.mutate(data);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Nouvelle inscription</DialogTitle>
          <DialogDescription>
            L&apos;âge, le sexe et le poids déclaré sont contrôlés selon le règlement de la compétition. Le dossard est attribué
            automatiquement (le même pour toutes les catégories d&apos;un athlète).
          </DialogDescription>
        </DialogHeader>
        {athlete ? (
          <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
            <div>
              <div className="font-medium">
                {athlete.lastName.toUpperCase()} {athlete.firstName}
              </div>
              <div className="text-xs text-muted-foreground">
                {SEX_SHORT[athlete.sex]} · né(e) en {athlete.birthYear} · {athlete.clubName ?? 'sans club'}
              </div>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setAthlete(null)}>
              Changer
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="Rechercher un athlète (nom, prénom ou licence)"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  autoFocus
                  aria-label="Rechercher un athlète"
                />
              </div>
              {canAnywhere(PERMISSIONS.ATHLETES_MANAGE) ? (
                <Button variant="outline" onClick={() => setCreateAthlete(true)}>
                  <UserPlus /> Nouvel athlète
                </Button>
              ) : null}
            </div>
            {athletes.isFetching ? <LoadingBlock /> : null}
            {athletes.data ? (
              athletes.data.items.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun athlète trouvé.</p>
              ) : (
                <ul className="divide-y rounded-md border">
                  {athletes.data.items.map((a) => (
                    <li key={a.id}>
                      <button
                        type="button"
                        disabled={a.anonymized}
                        className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-accent disabled:opacity-50"
                        onClick={() => setAthlete(a)}
                      >
                        <span>
                          {a.lastName.toUpperCase()} {a.firstName}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {SEX_SHORT[a.sex]} · {a.birthYear} · {a.clubName ?? 'sans club'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : null}
          </div>
        )}

        {athlete ? (
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
            <div className="sm:col-span-2">
              <Field label="Catégorie" htmlFor="f-categoryId" error={form.errors.categoryId}>
                <Select {...form.bind('categoryId')}>
                  <option value="">Choisir…</option>
                  {eligible.map((c) => (
                    <option key={c.id} value={c.id}>
                      {DISCIPLINE_LABELS[c.discipline]} · {categoryLabel(c)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {selectedCategory?.discipline === 'SANDA' ? (
              <Field
                label="Poids déclaré (kg, facultatif)"
                htmlFor="f-declaredWeightKg"
                error={form.errors.declaredWeightKg}
                hint="Un écart avec la catégorie donne un avertissement ; seule la pesée officielle est bloquante."
              >
                <Input inputMode="decimal" {...form.bind('declaredWeightKg')} />
              </Field>
            ) : null}
            <Field label="Frais (centimes, facultatif)" htmlFor="f-feeAmountCents" error={form.errors.feeAmountCents}>
              <Input type="number" min={0} {...form.bind('feeAmountCents')} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Notes" htmlFor="f-notes" error={form.errors.notes}>
                <Input {...form.bind('notes')} />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <ErrorAlert error={generalError(mutation.error)} />
            </div>
            <DialogFooter className="sm:col-span-2">
              <Button variant="outline" onClick={onClose}>
                Annuler
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
                Inscrire
              </Button>
            </DialogFooter>
          </form>
        ) : null}
        <AthleteFormDialog open={createAthlete} onOpenChange={setCreateAthlete} onSaved={(a) => setAthlete(a)} />
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Fiche d'inscription
// ---------------------------------------------------------------------------

function RegistrationDialog({
  competition,
  registrationId,
  onClose,
}: {
  competition: CompetitionDto;
  registrationId: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const ctx = { competitionId: competition.id };
  const locked = isLocked(competition);
  const canManage = can(PERMISSIONS.REGISTRATIONS_MANAGE, ctx) && !locked;
  const canValidate = can(PERMISSIONS.REGISTRATIONS_VALIDATE, ctx) && !locked;
  const [reason, setReason] = useState('');
  const [edit, setEdit] = useState(false);

  const { data: registration, error, isLoading } = useQuery({
    queryKey: [...competitionKey(competition.id), 'registrations', registrationId],
    queryFn: () => api<RegistrationDto>(`/competitions/${competition.id}/registrations/${registrationId}`),
  });
  const { data: categories } = useCategories(competition.id, registration?.discipline);
  const weighIns = useQuery({
    queryKey: [...competitionKey(competition.id), 'weigh-ins', { registrationId }],
    queryFn: () => api<Paginated<WeighInDto>>(`/competitions/${competition.id}/weigh-ins`, { query: { registrationId } }),
    enabled: registration?.discipline === 'SANDA' && can(PERMISSIONS.WEIGHINS_READ, ctx),
  });

  const form = useForm({ categoryId: '', declaredWeightKg: '', feeAmountCents: '', paymentStatus: '', administrativeStatus: '', notes: '' });
  const startEdit = (r: RegistrationDto) => {
    form.reset({
      categoryId: r.categoryId ?? '',
      declaredWeightKg: r.declaredWeightKg ?? '',
      feeAmountCents: r.feeAmountCents?.toString() ?? '',
      paymentStatus: r.paymentStatus,
      administrativeStatus: r.administrativeStatus,
      notes: r.notes ?? '',
    });
    setEdit(true);
  };

  const refresh = () => queryClient.invalidateQueries({ queryKey: competitionKey(competition.id) });

  const save = useMutation({
    mutationFn: (body: unknown) =>
      api<RegistrationDto>(`/competitions/${competition.id}/registrations/${registrationId}`, { method: 'PATCH', body }),
    onSuccess: (updated) => {
      toast.success('Inscription mise à jour');
      showWarnings(updated);
      setEdit(false);
      void refresh();
    },
    onError: form.handleServerError,
  });

  const action = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) =>
      api<RegistrationDto>(`/competitions/${competition.id}/registrations/${registrationId}/${path}`, { method: 'POST', body }),
    onSuccess: (updated) => {
      toast.success(`Inscription : ${REGISTRATION_STATUS_LABELS[updated.status].toLowerCase()}`);
      setReason('');
      void refresh();
    },
  });

  if (isLoading || !registration) {
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent>{error ? <ErrorAlert error={error} /> : <LoadingBlock />}</DialogContent>
      </Dialog>
    );
  }

  const r = registration;
  const submitEdit = (event: FormEvent) => {
    event.preventDefault();
    const initial: Record<string, string> = {
      categoryId: r.categoryId ?? '',
      declaredWeightKg: r.declaredWeightKg ?? '',
      feeAmountCents: r.feeAmountCents?.toString() ?? '',
      paymentStatus: r.paymentStatus,
      administrativeStatus: r.administrativeStatus,
      notes: r.notes ?? '',
    };
    const changed = Object.fromEntries(Object.entries(form.values).filter(([key, value]) => value !== initial[key]));
    if (Object.keys(changed).length === 0) {
      setEdit(false);
      return;
    }
    const data = form.validate(updateRegistrationSchema, changed);
    if (data) save.mutate(data);
  };
  const transitions: { status: RegistrationStatus; path: string; label: string; icon: React.ReactNode; allowed: boolean; reason?: boolean }[] = [
    { status: 'VALIDATED', path: 'validate', label: 'Valider', icon: <Check />, allowed: canValidate && r.status === 'PENDING' },
    { status: 'REJECTED', path: 'reject', label: 'Refuser', icon: <X />, allowed: canValidate && r.status === 'PENDING', reason: true },
    { status: 'CANCELLED', path: 'cancel', label: 'Annuler l’inscription', icon: <Ban />, allowed: canManage && (r.status === 'PENDING' || r.status === 'VALIDATED'), reason: true },
    { status: 'PENDING', path: 'reset', label: r.status === 'VALIDATED' ? 'Retirer la validation' : 'Réactiver', icon: <RotateCcw />, allowed: canManage && r.status !== 'PENDING' },
  ];
  const available = transitions.filter((t) => t.allowed);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <span className="rounded bg-muted px-2 py-0.5 font-mono text-base tabular-nums">{r.bibNumber ?? '—'}</span>
            {r.athleteName}
          </DialogTitle>
          <DialogDescription asChild>
            <div className="flex flex-wrap gap-1">
              <Badge variant={REGISTRATION_STATUS_VARIANTS[r.status]}>{REGISTRATION_STATUS_LABELS[r.status]}</Badge>
              {r.discipline === 'SANDA' ? (
                <Badge variant={WEIGH_IN_STATUS_VARIANTS[r.weighInStatus]}>{WEIGH_IN_STATUS_LABELS[r.weighInStatus]}</Badge>
              ) : null}
              <Badge variant="outline">{ADMIN_STATUS_LABELS[r.administrativeStatus]}</Badge>
              <Badge variant="outline">Paiement : {PAYMENT_STATUS_LABELS[r.paymentStatus]}</Badge>
            </div>
          </DialogDescription>
        </DialogHeader>

        {r.warnings?.length ? (
          <Alert variant="warning">
            <AlertTriangle className="size-4" />
            <AlertDescription>
              <ul className="list-disc pl-4">
                {r.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}

        {edit ? (
          <form onSubmit={submitEdit} className="grid gap-4 sm:grid-cols-2" noValidate>
            <div className="sm:col-span-2">
              <Field
                label="Catégorie"
                htmlFor="f-categoryId"
                error={form.errors.categoryId}
                hint={r.discipline === 'SANDA' ? 'Un changement de catégorie recalcule l’état de pesée à partir de la dernière pesée.' : undefined}
              >
                <Select {...form.bind('categoryId')}>
                  {(categories ?? [])
                    .filter((c) => c.sex === 'MIXED' || c.sex === r.athleteSex)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {categoryLabel(c)}
                      </option>
                    ))}
                </Select>
              </Field>
            </div>
            {r.discipline === 'SANDA' ? (
              <Field label="Poids déclaré (kg)" htmlFor="f-declaredWeightKg" error={form.errors.declaredWeightKg}>
                <Input inputMode="decimal" {...form.bind('declaredWeightKg')} />
              </Field>
            ) : null}
            <Field label="Frais (centimes)" htmlFor="f-feeAmountCents" error={form.errors.feeAmountCents}>
              <Input type="number" min={0} {...form.bind('feeAmountCents')} />
            </Field>
            <Field label="Paiement" htmlFor="f-paymentStatus" error={form.errors.paymentStatus}>
              <Select {...form.bind('paymentStatus')}>
                {Object.entries(PAYMENT_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Dossier" htmlFor="f-administrativeStatus" error={form.errors.administrativeStatus}>
              <Select {...form.bind('administrativeStatus')}>
                {Object.entries(ADMIN_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="sm:col-span-2">
              <Field label="Notes" htmlFor="f-notes" error={form.errors.notes}>
                <Textarea rows={2} {...form.bind('notes')} />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <ErrorAlert error={generalError(save.error)} />
            </div>
            <DialogFooter className="sm:col-span-2">
              <Button variant="outline" onClick={() => setEdit(false)}>
                Annuler
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}
                Enregistrer
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">Catégorie</dt>
            <dd>
              {DISCIPLINE_LABELS[r.discipline]} · {r.categoryCode} — {r.categoryName}
            </dd>
            <dt className="text-muted-foreground">Club</dt>
            <dd>{r.clubName ?? '—'}</dd>
            <dt className="text-muted-foreground">Âge à la date de référence</dt>
            <dd>{r.ageAtReference ?? '—'} ans (né(e) en {r.birthYear})</dd>
            {r.discipline === 'SANDA' ? (
              <>
                <dt className="text-muted-foreground">Poids déclaré</dt>
                <dd>{formatKg(r.declaredWeightKg)}</dd>
              </>
            ) : null}
            <dt className="text-muted-foreground">Frais</dt>
            <dd>{r.feeAmountCents !== null ? `${(r.feeAmountCents / 100).toFixed(2).replace('.', ',')} €` : '—'}</dd>
            <dt className="text-muted-foreground">Inscrit le</dt>
            <dd>{formatDateTime(r.createdAt)}</dd>
            {r.validatedAt ? (
              <>
                <dt className="text-muted-foreground">Validée le</dt>
                <dd>
                  {formatDateTime(r.validatedAt)} {r.validatedByName ? `par ${r.validatedByName}` : ''}
                </dd>
              </>
            ) : null}
            {r.notes ? (
              <>
                <dt className="text-muted-foreground">Notes</dt>
                <dd className="whitespace-pre-wrap">{r.notes}</dd>
              </>
            ) : null}
          </dl>
        )}

        {!edit && (available.length > 0 || canManage) ? (
          <div className="flex flex-col gap-2 border-t pt-4">
            {available.some((t) => t.reason) ? (
              <Input placeholder="Motif (facultatif, pour un refus ou une annulation)" value={reason} onChange={(e) => setReason(e.target.value)} />
            ) : null}
            <div className="flex flex-wrap gap-2">
              {canManage && (r.status === 'PENDING' || r.status === 'VALIDATED') ? (
                <Button size="sm" variant="outline" onClick={() => startEdit(r)}>
                  Modifier
                </Button>
              ) : null}
              {available.map((t) => (
                <Button
                  key={t.path}
                  size="sm"
                  variant={t.status === 'VALIDATED' ? 'default' : t.status === 'PENDING' ? 'outline' : 'destructive'}
                  disabled={action.isPending}
                  onClick={() => action.mutate({ path: t.path, body: t.reason ? { reason } : undefined })}
                >
                  {t.icon} {t.label}
                </Button>
              ))}
            </div>
            <ErrorAlert error={action.error} />
          </div>
        ) : null}

        {weighIns.data ? (
          <section className="flex flex-col gap-2 border-t pt-4">
            <h4 className="text-sm font-semibold">Pesées ({weighIns.data.total})</h4>
            {weighIns.data.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune pesée.</p>
            ) : (
              <ul className="divide-y rounded-md border text-sm">
                {weighIns.data.items.map((w) => (
                  <li key={w.id} className="flex flex-col gap-0.5 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span>
                        Essai {w.attemptNumber} · <strong>{formatKg(w.measuredWeightKg)}</strong> ·{' '}
                        <Badge variant={w.result === 'COMPLIANT' ? 'success' : 'destructive'}>
                          {w.result === 'COMPLIANT' ? 'conforme' : 'non conforme'}
                        </Badge>
                      </span>
                      <span className="text-xs text-muted-foreground">{formatDateTime(w.measuredAt)}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {w.detail ? `${w.detail} · ` : ''}par {w.officerName}
                      {w.reweighAuthorizedByName ? ` · repesée autorisée par ${w.reweighAuthorizedByName}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Onglet
// ---------------------------------------------------------------------------

export function RegistrationsTab({ competition }: { competition: CompetitionDto }) {
  const { can } = usePermissions();
  const ctx = { competitionId: competition.id };
  const canAdd = can(PERMISSIONS.REGISTRATIONS_MANAGE, ctx) && acceptsNewRegistrations(competition);
  const canImport = canAdd && can(PERMISSIONS.ATHLETES_IMPORT, ctx);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ search: '', status: '', categoryId: '', discipline: '' });
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const { data: categories } = useCategories(competition.id);

  const { data, error, isLoading } = useQuery({
    queryKey: [...competitionKey(competition.id), 'registrations', 'list', { page, ...filters }],
    queryFn: () =>
      api<Paginated<RegistrationDto>>(`/competitions/${competition.id}/registrations`, {
        query: { page, pageSize: PAGE_SIZE, ...filters },
      }),
    placeholderData: (previous) => previous,
  });

  const setFilter = (key: keyof typeof filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFilters((f) => ({ ...f, [key]: e.target.value }));
    setPage(1);
  };
  const hasSanda = competition.disciplines.includes('SANDA');

  return (
    <Card>
      <CardContent className="pt-5">
        {!acceptsNewRegistrations(competition) && !isLocked(competition) ? (
          <Alert variant="info" className="mb-4">
            <AlertDescription>
              Inscriptions clôturées : les inscriptions existantes peuvent encore être validées, modifiées ou annulées, mais
              aucune nouvelle inscription n&apos;est acceptée.
            </AlertDescription>
          </Alert>
        ) : null}
        <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Nom, prénom ou dossard" value={filters.search} onChange={setFilter('search')} />
          </div>
          <Select className="lg:w-44" value={filters.status} onChange={setFilter('status')} aria-label="Filtrer par état">
            <option value="">Tous les états</option>
            {Object.entries(REGISTRATION_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          {competition.disciplines.length > 1 ? (
            <Select className="lg:w-36" value={filters.discipline} onChange={setFilter('discipline')} aria-label="Filtrer par discipline">
              <option value="">Disciplines</option>
              {competition.disciplines.map((d) => (
                <option key={d} value={d}>
                  {DISCIPLINE_LABELS[d]}
                </option>
              ))}
            </Select>
          ) : null}
          <Select className="lg:w-56" value={filters.categoryId} onChange={setFilter('categoryId')} aria-label="Filtrer par catégorie">
            <option value="">Toutes les catégories</option>
            {(categories ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {categoryLabel(c)}
              </option>
            ))}
          </Select>
          {canImport ? (
            <Button variant="outline" onClick={() => setImporting(true)}>
              <FileUp /> Importer
            </Button>
          ) : null}
          {canAdd ? (
            <Button onClick={() => setAdding(true)}>
              <Plus /> Inscrire
            </Button>
          ) : null}
        </div>
        <ErrorAlert error={error} />
        {isLoading ? (
          <LoadingBlock />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-20">Dossard</TableHead>
                  <TableHead>Athlète</TableHead>
                  <TableHead>Catégorie</TableHead>
                  <TableHead>État</TableHead>
                  {hasSanda ? <TableHead>Pesée</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.items.length ? (
                  data.items.map((r) => (
                    <TableRow key={r.id} className="cursor-pointer" onClick={() => setSelected(r.id)}>
                      <TableCell className="font-mono tabular-nums">{r.bibNumber ?? '—'}</TableCell>
                      <TableCell>
                        <div className="font-medium">{r.athleteName}</div>
                        <div className="text-xs text-muted-foreground">
                          {SEX_SHORT[r.athleteSex]} · {r.birthYear} · {r.clubName ?? 'sans club'}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div>{r.categoryCode}</div>
                        <div className="text-xs text-muted-foreground">{r.categoryName}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={REGISTRATION_STATUS_VARIANTS[r.status]}>{REGISTRATION_STATUS_LABELS[r.status]}</Badge>
                      </TableCell>
                      {hasSanda ? (
                        <TableCell>
                          {r.discipline === 'SANDA' ? (
                            <Badge variant={WEIGH_IN_STATUS_VARIANTS[r.weighInStatus]}>{WEIGH_IN_STATUS_LABELS[r.weighInStatus]}</Badge>
                          ) : null}
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))
                ) : (
                  <TableEmpty colSpan={hasSanda ? 5 : 4}>Aucune inscription.</TableEmpty>
                )}
              </TableBody>
            </Table>
            {data ? <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} /> : null}
          </>
        )}
      </CardContent>
      {adding ? <AddRegistrationDialog competition={competition} onClose={() => setAdding(false)} /> : null}
      {importing ? <ImportDialog competition={competition} onClose={() => setImporting(false)} /> : null}
      {selected ? <RegistrationDialog competition={competition} registrationId={selected} onClose={() => setSelected(null)} /> : null}
    </Card>
  );
}

