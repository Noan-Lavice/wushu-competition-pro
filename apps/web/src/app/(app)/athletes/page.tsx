'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@wcp/shared';
import type { AthleteDto, ClubDto, FederationDto, Paginated } from '@wcp/types';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent } from '@wcp/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { Tabs } from '@wcp/ui/tabs';
import { clubSchema, federationSchema, updateClubSchema } from '@wcp/validation';
import { EyeOff, Loader2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { AthleteFormDialog, useClubOptions } from '@/components/athletes/athlete-form';
import { ConfirmDialog, ErrorAlert, Field, LoadingBlock, PageHeader, Pagination } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { generalError, useForm } from '@/lib/forms';
import { ADMIN_STATUS_LABELS, formatDay, SEX_SHORT } from '@/lib/labels';
import { useFederations } from '@/lib/queries';

const PAGE_SIZE = 50;

// ---------------------------------------------------------------------------
// Athlètes
// ---------------------------------------------------------------------------

function AthletesPanel() {
  const queryClient = useQueryClient();
  const { canAnywhere, can } = usePermissions();
  const canManage = canAnywhere(PERMISSIONS.ATHLETES_MANAGE);
  const canAnonymize = can(PERMISSIONS.ATHLETES_ANONYMIZE);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [clubId, setClubId] = useState('');
  const [editing, setEditing] = useState<AthleteDto | 'new' | null>(null);
  const [anonymizing, setAnonymizing] = useState<AthleteDto | null>(null);
  const { data: clubs } = useClubOptions(canAnywhere(PERMISSIONS.CLUBS_READ));

  const { data, error, isLoading } = useQuery({
    queryKey: ['athletes', 'list', { page, search, clubId }],
    queryFn: () => api<Paginated<AthleteDto>>('/athletes', { query: { page, pageSize: PAGE_SIZE, search, clubId } }),
    placeholderData: (previous) => previous,
  });

  return (
    <Card>
      <CardContent className="pt-5">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Nom, prénom ou numéro de licence exact"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            className="sm:w-56"
            value={clubId}
            onChange={(e) => {
              setClubId(e.target.value);
              setPage(1);
            }}
            aria-label="Filtrer par club"
          >
            <option value="">Tous les clubs</option>
            {(clubs?.items ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          {canManage ? (
            <Button onClick={() => setEditing('new')}>
              <Plus /> Nouvel athlète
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
                  <TableHead>Athlète</TableHead>
                  <TableHead>Naissance</TableHead>
                  <TableHead>Club</TableHead>
                  <TableHead>Dossier</TableHead>
                  <TableHead className="text-right">Inscriptions</TableHead>
                  {canManage || canAnonymize ? <TableHead className="w-24" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.items.length ? (
                  data.items.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>
                        <div className="font-medium">
                          {a.lastName.toUpperCase()} {a.firstName} <span className="text-xs text-muted-foreground">({SEX_SHORT[a.sex]})</span>
                        </div>
                        {a.anonymized ? <Badge variant="secondary">anonymisé</Badge> : null}
                        {a.licenseNumber ? <div className="text-xs text-muted-foreground">Licence {a.licenseNumber}</div> : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {a.birthDate ? formatDay(a.birthDate) : a.birthYear}
                        {!a.personalDataVisible ? <EyeOff className="ml-1 inline size-3 text-muted-foreground" aria-label="date complète masquée" /> : null}
                      </TableCell>
                      <TableCell>{a.clubName ?? '—'}</TableCell>
                      <TableCell className="text-sm">{ADMIN_STATUS_LABELS[a.administrativeStatus]}</TableCell>
                      <TableCell className="text-right tabular-nums">{a.registrationCount}</TableCell>
                      {canManage || canAnonymize ? (
                        <TableCell className="whitespace-nowrap text-right">
                          {canManage && !a.anonymized ? (
                            <Button size="icon" variant="ghost" aria-label={`Modifier ${a.firstName} ${a.lastName}`} onClick={() => setEditing(a)}>
                              <Pencil />
                            </Button>
                          ) : null}
                          {canAnonymize && !a.anonymized ? (
                            <Button size="icon" variant="ghost" aria-label={`Anonymiser ${a.firstName} ${a.lastName}`} onClick={() => setAnonymizing(a)}>
                              <EyeOff className="text-destructive" />
                            </Button>
                          ) : null}
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))
                ) : (
                  <TableEmpty colSpan={6}>Aucun athlète.</TableEmpty>
                )}
              </TableBody>
            </Table>
            {data ? <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} /> : null}
          </>
        )}
      </CardContent>
      <AthleteFormDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        athlete={editing === 'new' ? null : editing}
      />
      {anonymizing ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setAnonymizing(null)}
          title="Anonymiser cet athlète ?"
          description={
            <>
              <p>
                Action <strong>irréversible</strong> : le nom de « {anonymizing.firstName} {anonymizing.lastName} » sera remplacé,
                la date de naissance réduite à l&apos;année, la licence, la nationalité, les notes et les documents supprimés.
              </p>
              <p className="mt-2">Les résultats et inscriptions passés restent, rattachés à la fiche anonyme.</p>
            </>
          }
          confirmLabel="Anonymiser définitivement"
          destructive
          onConfirm={async () => {
            await api(`/athletes/${anonymizing.id}/anonymize`, { method: 'POST' });
            toast.success('Athlète anonymisé');
            await queryClient.invalidateQueries({ queryKey: ['athletes'] });
          }}
        />
      ) : null}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Clubs
// ---------------------------------------------------------------------------

function ClubDialog({ club, federations, onClose }: { club: ClubDto | null; federations: FederationDto[]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const initial = {
    name: club?.name ?? '',
    shortName: club?.shortName ?? '',
    federationId: club?.federationId ?? '',
    country: club?.country ?? '',
    city: club?.city ?? '',
    contactName: club?.contactName ?? '',
    contactEmail: club?.contactEmail ?? '',
    contactPhone: club?.contactPhone ?? '',
  };
  const form = useForm(initial);
  const mutation = useMutation({
    mutationFn: (body: unknown) => (club ? api(`/clubs/${club.id}`, { method: 'PATCH', body }) : api('/clubs', { method: 'POST', body })),
    onSuccess: () => {
      toast.success(club ? 'Club mis à jour' : 'Club ajouté');
      void queryClient.invalidateQueries({ queryKey: ['clubs'] });
      void queryClient.invalidateQueries({ queryKey: ['athletes'] });
      onClose();
    },
    onError: form.handleServerError,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!club) {
      const data = form.validate(clubSchema);
      if (data) mutation.mutate(data);
      return;
    }
    const changed = Object.fromEntries(Object.entries(form.values).filter(([k, v]) => v !== initial[k as keyof typeof initial]));
    if (Object.keys(changed).length === 0) return onClose();
    const data = form.validate(updateClubSchema, changed);
    if (data) mutation.mutate(data);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{club ? `Modifier « ${club.name} »` : 'Nouveau club'}</DialogTitle>
          <DialogDescription>Les coordonnées du contact ne sont visibles que par les utilisateurs autorisés à gérer les clubs.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <div className="sm:col-span-2">
            <Field label="Nom du club" htmlFor="f-name" error={form.errors.name}>
              <Input {...form.bind('name')} />
            </Field>
          </div>
          <Field label="Sigle (facultatif)" htmlFor="f-shortName" error={form.errors.shortName}>
            <Input {...form.bind('shortName')} />
          </Field>
          <Field label="Fédération" htmlFor="f-federationId" error={form.errors.federationId}>
            <Select {...form.bind('federationId')}>
              <option value="">Aucune</option>
              {federations.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Ville" htmlFor="f-city" error={form.errors.city}>
            <Input {...form.bind('city')} />
          </Field>
          <Field label="Pays (3 lettres)" htmlFor="f-country" error={form.errors.country}>
            <Input maxLength={3} {...form.bind('country')} />
          </Field>
          <Field label="Contact" htmlFor="f-contactName" error={form.errors.contactName}>
            <Input {...form.bind('contactName')} />
          </Field>
          <Field label="Téléphone" htmlFor="f-contactPhone" error={form.errors.contactPhone}>
            <Input type="tel" {...form.bind('contactPhone')} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="E-mail" htmlFor="f-contactEmail" error={form.errors.contactEmail}>
              <Input type="email" {...form.bind('contactEmail')} />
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
              {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
              Enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ClubsPanel() {
  const queryClient = useQueryClient();
  const { canAnywhere } = usePermissions();
  const canManage = canAnywhere(PERMISSIONS.CLUBS_MANAGE);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<ClubDto | 'new' | null>(null);
  const [removing, setRemoving] = useState<ClubDto | null>(null);
  const { data: federations } = useFederations();
  const { data, error, isLoading } = useQuery({
    queryKey: ['clubs', 'list', { page, search }],
    queryFn: () => api<Paginated<ClubDto>>('/clubs', { query: { page, pageSize: PAGE_SIZE, search } }),
    placeholderData: (previous) => previous,
  });
  return (
    <Card>
      <CardContent className="pt-5">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Rechercher un club"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          {canManage ? (
            <Button onClick={() => setEditing('new')}>
              <Plus /> Nouveau club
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
                  <TableHead>Club</TableHead>
                  <TableHead>Fédération</TableHead>
                  <TableHead>Ville</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead className="text-right">Athlètes</TableHead>
                  {canManage ? <TableHead className="w-24" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.items.length ? (
                  data.items.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        <div className="font-medium">{c.name}</div>
                        {c.shortName ? <div className="text-xs text-muted-foreground">{c.shortName}</div> : null}
                      </TableCell>
                      <TableCell>{c.federationName ?? '—'}</TableCell>
                      <TableCell>
                        {c.city ?? '—'}
                        {c.country ? ` (${c.country})` : ''}
                      </TableCell>
                      <TableCell className="text-sm">
                        {c.contactName ?? '—'}
                        {c.contactEmail ? <div className="text-xs text-muted-foreground">{c.contactEmail}</div> : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{c.athleteCount}</TableCell>
                      {canManage ? (
                        <TableCell className="whitespace-nowrap text-right">
                          <Button size="icon" variant="ghost" aria-label={`Modifier ${c.name}`} onClick={() => setEditing(c)}>
                            <Pencil />
                          </Button>
                          <Button size="icon" variant="ghost" aria-label={`Supprimer ${c.name}`} onClick={() => setRemoving(c)}>
                            <Trash2 className="text-destructive" />
                          </Button>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))
                ) : (
                  <TableEmpty colSpan={canManage ? 6 : 5}>Aucun club.</TableEmpty>
                )}
              </TableBody>
            </Table>
            {data ? <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} /> : null}
          </>
        )}
      </CardContent>
      {editing ? <ClubDialog club={editing === 'new' ? null : editing} federations={federations ?? []} onClose={() => setEditing(null)} /> : null}
      {removing ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setRemoving(null)}
          title={`Supprimer « ${removing.name} » ?`}
          description="Possible seulement si aucun athlète ni aucune inscription n'est rattaché à ce club."
          confirmLabel="Supprimer"
          destructive
          onConfirm={async () => {
            await api(`/clubs/${removing.id}`, { method: 'DELETE' });
            toast.success('Club supprimé');
            await queryClient.invalidateQueries({ queryKey: ['clubs'] });
          }}
        />
      ) : null}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Fédérations
// ---------------------------------------------------------------------------

function FederationsPanel() {
  const queryClient = useQueryClient();
  const { canAnywhere } = usePermissions();
  const canManage = canAnywhere(PERMISSIONS.CLUBS_MANAGE);
  const { data, error, isLoading } = useFederations();
  const form = useForm({ name: '', shortName: '', code: '', country: '' });
  const mutation = useMutation({
    mutationFn: (body: unknown) => api<FederationDto>('/federations', { method: 'POST', body }),
    onSuccess: (f) => {
      toast.success(`Fédération « ${f.name} » ajoutée`);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['federations'] });
    },
    onError: form.handleServerError,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = form.validate(federationSchema);
    if (body) mutation.mutate(body);
  };
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-5">
        <ErrorAlert error={error} />
        {isLoading ? (
          <LoadingBlock />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fédération</TableHead>
                <TableHead>Sigle</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Pays</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.length ? (
                data.map((f) => (
                  <TableRow key={f.id}>
                    <TableCell className="font-medium">{f.name}</TableCell>
                    <TableCell>{f.shortName ?? '—'}</TableCell>
                    <TableCell>{f.code ?? '—'}</TableCell>
                    <TableCell>{f.country ?? '—'}</TableCell>
                  </TableRow>
                ))
              ) : (
                <TableEmpty colSpan={4}>Aucune fédération.</TableEmpty>
              )}
            </TableBody>
          </Table>
        )}
        {canManage ? (
          <form onSubmit={submit} className="grid gap-3 border-t pt-4 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end" noValidate>
            <Field label="Nouvelle fédération" htmlFor="f-name" error={form.errors.name}>
              <Input {...form.bind('name')} />
            </Field>
            <Field label="Sigle" htmlFor="f-shortName" error={form.errors.shortName}>
              <Input {...form.bind('shortName')} />
            </Field>
            <Field label="Code" htmlFor="f-code" error={form.errors.code}>
              <Input {...form.bind('code')} />
            </Field>
            <Field label="Pays" htmlFor="f-country" error={form.errors.country}>
              <Input maxLength={3} {...form.bind('country')} />
            </Field>
            <Button type="submit" disabled={mutation.isPending}>
              <Plus /> Ajouter
            </Button>
            <div className="sm:col-span-5">
              <ErrorAlert error={generalError(mutation.error)} />
            </div>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}

type Panel = 'athletes' | 'clubs' | 'federations';

export default function AthletesPage() {
  const { canAnywhere } = usePermissions();
  const [panel, setPanel] = useState<Panel>('athletes');
  const items: { value: Panel; label: string }[] = [];
  if (canAnywhere(PERMISSIONS.ATHLETES_READ)) items.push({ value: 'athletes', label: 'Athlètes' });
  if (canAnywhere(PERMISSIONS.CLUBS_READ)) {
    items.push({ value: 'clubs', label: 'Clubs' }, { value: 'federations', label: 'Fédérations' });
  }
  const current = items.some((i) => i.value === panel) ? panel : items[0]?.value;
  return (
    <>
      <PageHeader
        title="Athlètes et clubs"
        description="Annuaire commun à toutes les compétitions. Les données personnelles des athlètes ne sont visibles que par les personnes autorisées."
      />
      {items.length > 1 ? <Tabs className="mb-6" items={items} value={current ?? 'athletes'} onChange={setPanel} /> : null}
      {current === 'athletes' ? <AthletesPanel /> : null}
      {current === 'clubs' ? <ClubsPanel /> : null}
      {current === 'federations' ? <FederationsPanel /> : null}
    </>
  );
}
