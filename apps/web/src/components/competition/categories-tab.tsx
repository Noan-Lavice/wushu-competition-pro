'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DISCIPLINE_LABELS, PERMISSIONS } from '@wcp/shared';
import type { AgeCategoryDto, CategoryDto, CompetitionDto, Discipline, WeightCategoryDto } from '@wcp/types';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Checkbox } from '@wcp/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { ageCategorySchema, categorySchema, weightCategorySchema } from '@wcp/validation';
import { Download, Loader2, Pencil, Plus, Trash2, Wand2 } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorAlert, Field, LoadingBlock } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { generalError, useForm } from '@/lib/forms';
import { ageRange, BRACKET_FORMAT_LABELS, CATEGORY_SEX_LABELS, SEX_LABELS, weightRange } from '@/lib/labels';
import { competitionKey, useAgeCategories, useCategories, useWeightCategories } from '@/lib/queries';
import { isLocked } from './detail';

const nullIfEmpty = (value: unknown) => (value === '' ? null : value);

function FormDialog({
  title,
  description,
  onClose,
  onSubmit,
  pending,
  error,
  children,
}: {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  onSubmit: () => void;
  pending: boolean;
  error: unknown;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <form
          className="grid gap-4 sm:grid-cols-2"
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          {children}
          <div className="sm:col-span-2">
            <ErrorAlert error={generalError(error)} />
          </div>
          <DialogFooter className="sm:col-span-2">
            <Button variant="outline" onClick={onClose}>
              Annuler
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              Enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function useSave(competitionId: string, path: string, id: string | undefined, label: string, onDone: () => void, onError: (e: unknown) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: unknown) =>
      id
        ? api(`/competitions/${competitionId}/${path}/${id}`, { method: 'PATCH', body })
        : api(`/competitions/${competitionId}/${path}`, { method: 'POST', body }),
    onSuccess: () => {
      toast.success(id ? `${label} mise à jour` : `${label} ajoutée`);
      void queryClient.invalidateQueries({ queryKey: competitionKey(competitionId) });
      onDone();
    },
    onError,
  });
}

// ---------------------------------------------------------------------------
// Catégories d'âge
// ---------------------------------------------------------------------------

function AgeCategoryDialog({ competition, item, onClose }: { competition: CompetitionDto; item: AgeCategoryDto | null; onClose: () => void }) {
  const form = useForm({
    code: item?.code ?? '',
    name: item?.name ?? '',
    discipline: item?.discipline ?? '',
    sex: item?.sex ?? '',
    minAge: item?.minAge?.toString() ?? '',
    maxAge: item?.maxAge?.toString() ?? '',
    sortOrder: String(item?.sortOrder ?? 0),
  });
  const save = useSave(competition.id, 'age-categories', item?.id, "Catégorie d'âge", onClose, form.handleServerError);
  return (
    <FormDialog
      title={item ? `Modifier « ${item.name} »` : "Nouvelle catégorie d'âge"}
      description="Bornes d'âge incluses. L'âge est calculé à la date de référence, selon le mode du règlement."
      onClose={onClose}
      pending={save.isPending}
      error={save.error}
      onSubmit={() => {
        const data = form.validate(ageCategorySchema, { ...form.values, discipline: nullIfEmpty(form.values.discipline) });
        if (data) save.mutate(data);
      }}
    >
      <Field label="Code" htmlFor="f-code" error={form.errors.code} hint="Ex. JUN, SEN.">
        <Input {...form.bind('code')} />
      </Field>
      <Field label="Nom" htmlFor="f-name" error={form.errors.name}>
        <Input {...form.bind('name')} />
      </Field>
      <Field label="Âge minimum" htmlFor="f-minAge" error={form.errors.minAge}>
        <Input type="number" min={0} {...form.bind('minAge')} />
      </Field>
      <Field label="Âge maximum" htmlFor="f-maxAge" error={form.errors.maxAge}>
        <Input type="number" min={0} {...form.bind('maxAge')} />
      </Field>
      <Field label="Discipline" htmlFor="f-discipline" error={form.errors.discipline}>
        <Select {...form.bind('discipline')}>
          <option value="">Toutes</option>
          {competition.disciplines.map((d) => (
            <option key={d} value={d}>
              {DISCIPLINE_LABELS[d]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Sexe" htmlFor="f-sex" error={form.errors.sex}>
        <Select {...form.bind('sex')}>
          <option value="">Tous</option>
          {Object.entries(CATEGORY_SEX_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Ordre d'affichage" htmlFor="f-sortOrder" error={form.errors.sortOrder}>
        <Input type="number" min={0} {...form.bind('sortOrder')} />
      </Field>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Catégories de poids
// ---------------------------------------------------------------------------

function WeightCategoryDialog({
  competition,
  item,
  ages,
  onClose,
}: {
  competition: CompetitionDto;
  item: WeightCategoryDto | null;
  ages: AgeCategoryDto[];
  onClose: () => void;
}) {
  const form = useForm({
    code: item?.code ?? '',
    name: item?.name ?? '',
    sex: item?.sex ?? 'MALE',
    ageCategoryId: item?.ageCategoryId ?? '',
    minWeightKg: item?.minWeightKg ?? '',
    maxWeightKg: item?.maxWeightKg ?? '',
    isFederalException: item?.isFederalException ?? false,
    notes: item?.notes ?? '',
    sortOrder: String(item?.sortOrder ?? 0),
  });
  const save = useSave(competition.id, 'weight-categories', item?.id, 'Catégorie de poids', onClose, form.handleServerError);
  return (
    <FormDialog
      title={item ? `Modifier « ${item.name} »` : 'Nouvelle catégorie de poids'}
      description="Laissez le minimum vide pour la plus légère, le maximum vide pour la plus lourde. Les tolérances et le caractère inclusif des bornes viennent du règlement Sanda."
      onClose={onClose}
      pending={save.isPending}
      error={save.error}
      onSubmit={() => {
        const data = form.validate(weightCategorySchema);
        if (data) save.mutate(data);
      }}
    >
      <Field label="Code" htmlFor="f-code" error={form.errors.code} hint="Ex. M60.">
        <Input {...form.bind('code')} />
      </Field>
      <Field label="Nom" htmlFor="f-name" error={form.errors.name} hint="Ex. -60 kg.">
        <Input {...form.bind('name')} />
      </Field>
      <Field label="Sexe" htmlFor="f-sex" error={form.errors.sex}>
        <Select {...form.bind('sex')}>
          <option value="MALE">{SEX_LABELS.MALE}</option>
          <option value="FEMALE">{SEX_LABELS.FEMALE}</option>
        </Select>
      </Field>
      <Field label="Catégorie d'âge" htmlFor="f-ageCategoryId" error={form.errors.ageCategoryId}>
        <Select {...form.bind('ageCategoryId')}>
          <option value="">Toutes</option>
          {ages.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Poids minimum (kg)" htmlFor="f-minWeightKg" error={form.errors.minWeightKg}>
        <Input inputMode="decimal" {...form.bind('minWeightKg')} />
      </Field>
      <Field label="Poids maximum (kg)" htmlFor="f-maxWeightKg" error={form.errors.maxWeightKg}>
        <Input inputMode="decimal" {...form.bind('maxWeightKg')} />
      </Field>
      <div className="sm:col-span-2">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={form.values.isFederalException} onChange={(e) => form.set('isFederalException', e.target.checked)} />
          Exception fédérale (catégorie hors règlement de référence, à justifier dans les notes)
        </label>
      </div>
      <div className="sm:col-span-2">
        <Field label="Notes" htmlFor="f-notes" error={form.errors.notes}>
          <Input {...form.bind('notes')} />
        </Field>
      </div>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Catégories de compétition
// ---------------------------------------------------------------------------

function CategoryDialog({
  competition,
  item,
  ages,
  weights,
  onClose,
}: {
  competition: CompetitionDto;
  item: CategoryDto | null;
  ages: AgeCategoryDto[];
  weights: WeightCategoryDto[];
  onClose: () => void;
}) {
  const form = useForm({
    discipline: (item?.discipline ?? competition.disciplines[0] ?? 'TAOLU') as Discipline,
    code: item?.code ?? '',
    name: item?.name ?? '',
    sex: item?.sex ?? 'MALE',
    ageCategoryId: item?.ageCategoryId ?? '',
    weightCategoryId: item?.weightCategoryId ?? '',
    taoluEvent: item?.taoluEvent ?? '',
    weapon: item?.weapon ?? '',
    level: item?.level ?? '',
    technicalCategory: item?.technicalCategory ?? '',
    bracketFormat: item?.bracketFormat ?? '',
    sortOrder: String(item?.sortOrder ?? 0),
  });
  const save = useSave(competition.id, 'categories', item?.id, 'Catégorie', onClose, form.handleServerError);
  const sanda = form.values.discipline === 'SANDA';
  const weightOptions = weights.filter(
    (w) => (!form.values.ageCategoryId || w.ageCategoryId === form.values.ageCategoryId) && (form.values.sex === 'MIXED' || w.sex === form.values.sex),
  );
  return (
    <FormDialog
      title={item ? `Modifier « ${item.name} »` : 'Nouvelle catégorie de compétition'}
      description={
        item && item.registrationCount > 0
          ? `${item.registrationCount} inscription(s) : le sexe, l'âge et le poids ne peuvent plus être modifiés.`
          : 'Catégorie dans laquelle les athlètes sont inscrits.'
      }
      onClose={onClose}
      pending={save.isPending}
      error={save.error}
      onSubmit={() => {
        const data = form.validate(categorySchema);
        if (data) save.mutate(data);
      }}
    >
      <Field label="Discipline" htmlFor="f-discipline" error={form.errors.discipline}>
        <Select {...form.bind('discipline')} disabled={!!item}>
          {competition.disciplines.map((d) => (
            <option key={d} value={d}>
              {DISCIPLINE_LABELS[d]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Sexe" htmlFor="f-sex" error={form.errors.sex}>
        <Select {...form.bind('sex')}>
          {Object.entries(CATEGORY_SEX_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Code" htmlFor="f-code" error={form.errors.code} hint="Utilisé dans les fichiers d'import.">
        <Input {...form.bind('code')} />
      </Field>
      <Field label="Nom" htmlFor="f-name" error={form.errors.name}>
        <Input {...form.bind('name')} />
      </Field>
      <Field label="Catégorie d'âge" htmlFor="f-ageCategoryId" error={form.errors.ageCategoryId}>
        <Select {...form.bind('ageCategoryId')}>
          <option value="">Sans condition d&apos;âge</option>
          {ages.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({ageRange(a.minAge, a.maxAge)})
            </option>
          ))}
        </Select>
      </Field>
      {sanda ? (
        <Field label="Catégorie de poids" htmlFor="f-weightCategoryId" error={form.errors.weightCategoryId}>
          <Select {...form.bind('weightCategoryId')}>
            <option value="">Choisir…</option>
            {weightOptions.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} · {SEX_LABELS[w.sex]} · {weightRange(w.minWeightKg, w.maxWeightKg)}
              </option>
            ))}
          </Select>
        </Field>
      ) : (
        <Field label="Épreuve Taolu" htmlFor="f-taoluEvent" error={form.errors.taoluEvent} hint="Ex. Changquan, Nanquan, Taijiquan.">
          <Input {...form.bind('taoluEvent')} />
        </Field>
      )}
      {!sanda ? (
        <Field label="Arme (facultatif)" htmlFor="f-weapon" error={form.errors.weapon}>
          <Input {...form.bind('weapon')} />
        </Field>
      ) : null}
      <Field label="Niveau (facultatif)" htmlFor="f-level" error={form.errors.level}>
        <Input {...form.bind('level')} />
      </Field>
      <Field label="Format (facultatif)" htmlFor="f-bracketFormat" error={form.errors.bracketFormat} hint="Utilisé à partir des phases 3 et 4.">
        <Select {...form.bind('bracketFormat')}>
          <option value="">Non défini</option>
          {Object.entries(BRACKET_FORMAT_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Ordre d'affichage" htmlFor="f-sortOrder" error={form.errors.sortOrder}>
        <Input type="number" min={0} {...form.bind('sortOrder')} />
      </Field>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Génération Sanda
// ---------------------------------------------------------------------------

function GenerateSandaDialog({
  competition,
  weights,
  categories,
  onClose,
}: {
  competition: CompetitionDto;
  weights: WeightCategoryDto[];
  categories: CategoryDto[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const used = new Set(categories.map((c) => c.weightCategoryId).filter(Boolean));
  const available = weights.filter((w) => !used.has(w.id));
  const [selected, setSelected] = useState<Set<string>>(new Set(available.map((w) => w.id)));
  const mutation = useMutation({
    mutationFn: () =>
      api<{ created: number; skipped: string[] }>(`/competitions/${competition.id}/categories/generate-sanda`, {
        method: 'POST',
        body: { weightCategoryIds: [...selected] },
      }),
    onSuccess: (result) => {
      toast.success(`${result.created} catégorie(s) Sanda créée(s)${result.skipped.length ? `, ${result.skipped.length} déjà existante(s)` : ''}`);
      void queryClient.invalidateQueries({ queryKey: competitionKey(competition.id) });
      onClose();
    },
  });
  const toggle = (id: string, checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Générer les catégories Sanda</DialogTitle>
          <DialogDescription>
            Une catégorie de compétition par catégorie de poids choisie (code « S_âge_sexe_poids »). Les catégories déjà
            créées ne sont pas dupliquées.
          </DialogDescription>
        </DialogHeader>
        {available.length === 0 ? (
          <p className="text-sm text-muted-foreground">Toutes les catégories de poids ont déjà leur catégorie de compétition.</p>
        ) : (
          <ul className="max-h-80 divide-y overflow-y-auto rounded-md border">
            {available.map((w) => (
              <li key={w.id}>
                <label className="flex items-center gap-3 px-3 py-2 text-sm">
                  <Checkbox checked={selected.has(w.id)} onChange={(e) => toggle(w.id, e.target.checked)} />
                  <span className="flex-1">
                    {w.ageCategoryName ?? 'Tous âges'} · {SEX_LABELS[w.sex]} · {w.name}
                  </span>
                  <span className="text-xs text-muted-foreground">{weightRange(w.minWeightKg, w.maxWeightKg)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <ErrorAlert error={mutation.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button disabled={selected.size === 0 || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? <Loader2 className="animate-spin" /> : <Wand2 />}
            Créer {selected.size} catégorie(s)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Onglet
// ---------------------------------------------------------------------------

type Editing =
  | { kind: 'age'; item: AgeCategoryDto | null }
  | { kind: 'weight'; item: WeightCategoryDto | null }
  | { kind: 'category'; item: CategoryDto | null }
  | { kind: 'generate' }
  | null;

type Removing = { path: string; id: string; name: string } | null;

function RowActions({ label, onEdit, onRemove }: { label: string; onEdit: () => void; onRemove: () => void }) {
  return (
    <TableCell className="whitespace-nowrap text-right">
      <Button size="icon" variant="ghost" aria-label={`Modifier ${label}`} onClick={onEdit}>
        <Pencil />
      </Button>
      <Button size="icon" variant="ghost" aria-label={`Supprimer ${label}`} onClick={onRemove}>
        <Trash2 className="text-destructive" />
      </Button>
    </TableCell>
  );
}

export function CategoriesTab({ competition }: { competition: CompetitionDto }) {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canManage = can(PERMISSIONS.CATEGORIES_MANAGE, { competitionId: competition.id }) && !isLocked(competition);
  const ages = useAgeCategories(competition.id);
  const weights = useWeightCategories(competition.id);
  const categories = useCategories(competition.id);
  const [editing, setEditing] = useState<Editing>(null);
  const [removing, setRemoving] = useState<Removing>(null);
  const [filter, setFilter] = useState<Discipline | ''>('');
  const hasSanda = competition.disciplines.includes('SANDA');

  const importFromRules = useMutation({
    mutationFn: (discipline: Discipline) =>
      api<{ ageCreated: number; ageSkipped: string[]; weightCreated: number; weightSkipped: string[] }>(
        `/competitions/${competition.id}/categories/import-from-rules`,
        { method: 'POST', body: { discipline } },
      ),
    onSuccess: (r) => {
      const skipped = r.ageSkipped.length + r.weightSkipped.length;
      toast.success(
        `Repris du règlement : ${r.ageCreated} catégorie(s) d'âge, ${r.weightCreated} catégorie(s) de poids${skipped ? ` (${skipped} déjà présente(s))` : ''}`,
      );
      void queryClient.invalidateQueries({ queryKey: competitionKey(competition.id) });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Erreur'),
  });

  if (ages.isLoading || weights.isLoading || categories.isLoading) return <LoadingBlock />;
  const ageList = ages.data ?? [];
  const weightList = weights.data ?? [];
  const categoryList = (categories.data ?? []).filter((c) => !filter || c.discipline === filter);

  return (
    <div className="flex flex-col gap-6">
      <ErrorAlert error={ages.error ?? weights.error ?? categories.error} />
      {canManage ? (
        <div className="flex flex-wrap gap-2">
          {competition.disciplines.map((d) => {
            const version = d === 'TAOLU' ? competition.taoluRuleVersion : competition.sandaRuleVersion;
            return (
              <Button
                key={d}
                variant="outline"
                size="sm"
                disabled={!version || importFromRules.isPending}
                title={version ? undefined : `Choisissez d'abord le règlement ${DISCIPLINE_LABELS[d]}`}
                onClick={() => importFromRules.mutate(d)}
              >
                <Download /> Reprendre les catégories du règlement {DISCIPLINE_LABELS[d]}
              </Button>
            );
          })}
          {hasSanda ? (
            <Button variant="outline" size="sm" disabled={weightList.length === 0} onClick={() => setEditing({ kind: 'generate' })}>
              <Wand2 /> Générer les catégories Sanda
            </Button>
          ) : null}
        </div>
      ) : null}

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle>Catégories d&apos;âge</CardTitle>
            <CardDescription>Bornes incluses, âge calculé à la date de référence de la compétition.</CardDescription>
          </div>
          {canManage ? (
            <Button size="sm" onClick={() => setEditing({ kind: 'age', item: null })}>
              <Plus /> Ajouter
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Nom</TableHead>
                <TableHead>Âges</TableHead>
                <TableHead>Discipline</TableHead>
                <TableHead>Sexe</TableHead>
                {canManage ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {ageList.length ? (
                ageList.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-mono text-xs">{a.code}</TableCell>
                    <TableCell>
                      {a.name} {a.fromRuleVersion ? <Badge variant="outline">règlement</Badge> : null}
                    </TableCell>
                    <TableCell>{ageRange(a.minAge, a.maxAge)}</TableCell>
                    <TableCell>{a.discipline ? DISCIPLINE_LABELS[a.discipline] : 'Toutes'}</TableCell>
                    <TableCell>{a.sex ? CATEGORY_SEX_LABELS[a.sex] : 'Tous'}</TableCell>
                    {canManage ? (
                      <RowActions
                        label={a.name}
                        onEdit={() => setEditing({ kind: 'age', item: a })}
                        onRemove={() => setRemoving({ path: 'age-categories', id: a.id, name: a.name })}
                      />
                    ) : null}
                  </TableRow>
                ))
              ) : (
                <TableEmpty colSpan={canManage ? 6 : 5}>Aucune catégorie d&apos;âge.</TableEmpty>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {hasSanda ? (
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
            <div>
              <CardTitle>Catégories de poids (Sanda)</CardTitle>
              <CardDescription>Contrôlées à l&apos;inscription (poids déclaré, avertissement) et à la pesée (bloquant).</CardDescription>
            </div>
            {canManage ? (
              <Button size="sm" onClick={() => setEditing({ kind: 'weight', item: null })}>
                <Plus /> Ajouter
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Nom</TableHead>
                  <TableHead>Sexe</TableHead>
                  <TableHead>Âge</TableHead>
                  <TableHead>Poids</TableHead>
                  {canManage ? <TableHead /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {weightList.length ? (
                  weightList.map((w) => (
                    <TableRow key={w.id}>
                      <TableCell className="font-mono text-xs">{w.code}</TableCell>
                      <TableCell>
                        {w.name} {w.isFederalException ? <Badge variant="warning">exception fédérale</Badge> : null}
                      </TableCell>
                      <TableCell>{SEX_LABELS[w.sex]}</TableCell>
                      <TableCell>{w.ageCategoryName ?? 'Tous'}</TableCell>
                      <TableCell className="whitespace-nowrap">{weightRange(w.minWeightKg, w.maxWeightKg)}</TableCell>
                      {canManage ? (
                        <RowActions
                          label={w.name}
                          onEdit={() => setEditing({ kind: 'weight', item: w })}
                          onRemove={() => setRemoving({ path: 'weight-categories', id: w.id, name: w.name })}
                        />
                      ) : null}
                    </TableRow>
                  ))
                ) : (
                  <TableEmpty colSpan={canManage ? 6 : 5}>Aucune catégorie de poids.</TableEmpty>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle>Catégories de compétition</CardTitle>
            <CardDescription>Les athlètes sont inscrits dans ces catégories. Le code sert dans les fichiers d&apos;import.</CardDescription>
          </div>
          <div className="flex gap-2">
            {competition.disciplines.length > 1 ? (
              <Select className="w-36" value={filter} onChange={(e) => setFilter(e.target.value as Discipline | '')} aria-label="Filtrer par discipline">
                <option value="">Toutes</option>
                {competition.disciplines.map((d) => (
                  <option key={d} value={d}>
                    {DISCIPLINE_LABELS[d]}
                  </option>
                ))}
              </Select>
            ) : null}
            {canManage ? (
              <Button size="sm" onClick={() => setEditing({ kind: 'category', item: null })}>
                <Plus /> Ajouter
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Nom</TableHead>
                <TableHead>Discipline</TableHead>
                <TableHead>Sexe</TableHead>
                <TableHead>Âge</TableHead>
                <TableHead>Poids / épreuve</TableHead>
                <TableHead className="text-right">Inscrits</TableHead>
                {canManage ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {categoryList.length ? (
                categoryList.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-mono text-xs">{c.code}</TableCell>
                    <TableCell>{c.name}</TableCell>
                    <TableCell>{DISCIPLINE_LABELS[c.discipline]}</TableCell>
                    <TableCell>{CATEGORY_SEX_LABELS[c.sex]}</TableCell>
                    <TableCell>{c.ageCategoryName ?? '—'}</TableCell>
                    <TableCell>{c.discipline === 'SANDA' ? c.weightCategoryName : [c.taoluEvent, c.weapon].filter(Boolean).join(' · ')}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.registrationCount}</TableCell>
                    {canManage ? (
                      <RowActions
                        label={c.name}
                        onEdit={() => setEditing({ kind: 'category', item: c })}
                        onRemove={() => setRemoving({ path: 'categories', id: c.id, name: c.name })}
                      />
                    ) : null}
                  </TableRow>
                ))
              ) : (
                <TableEmpty colSpan={canManage ? 8 : 7}>Aucune catégorie de compétition.</TableEmpty>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {editing?.kind === 'age' ? <AgeCategoryDialog competition={competition} item={editing.item} onClose={() => setEditing(null)} /> : null}
      {editing?.kind === 'weight' ? (
        <WeightCategoryDialog competition={competition} item={editing.item} ages={ageList} onClose={() => setEditing(null)} />
      ) : null}
      {editing?.kind === 'category' ? (
        <CategoryDialog competition={competition} item={editing.item} ages={ageList} weights={weightList} onClose={() => setEditing(null)} />
      ) : null}
      {editing?.kind === 'generate' ? (
        <GenerateSandaDialog
          competition={competition}
          weights={weightList}
          categories={(categories.data ?? []).filter((c) => c.discipline === 'SANDA')}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {removing ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setRemoving(null)}
          title={`Supprimer « ${removing.name} » ?`}
          description="Suppression refusée si des inscriptions ou d'autres catégories en dépendent."
          confirmLabel="Supprimer"
          destructive
          onConfirm={async () => {
            await api(`/competitions/${competition.id}/${removing.path}/${removing.id}`, { method: 'DELETE' });
            toast.success('Catégorie supprimée');
            await queryClient.invalidateQueries({ queryKey: competitionKey(competition.id) });
          }}
        />
      ) : null}
    </div>
  );
}
