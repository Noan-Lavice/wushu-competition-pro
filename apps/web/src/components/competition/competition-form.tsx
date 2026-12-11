'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DISCIPLINE_LABELS, PERMISSIONS } from '@wcp/shared';
import type { CompetitionDto, Discipline } from '@wcp/types';
import { Button } from '@wcp/ui/button';
import { Checkbox } from '@wcp/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { createCompetitionSchema, duplicateCompetitionSchema, updateCompetitionSchema } from '@wcp/validation';
import { Copy, Loader2, Save } from 'lucide-react';
import { type FormEvent, useEffect } from 'react';
import { toast } from 'sonner';
import { ErrorAlert, Field } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { generalError, useForm } from '@/lib/forms';
import { useFederations, useRuleSets } from '@/lib/queries';

const DISCIPLINES: Discipline[] = ['TAOLU', 'SANDA'];

interface CompetitionFormValues extends Record<string, unknown> {
  name: string;
  organizerName: string;
  federationId: string;
  country: string;
  city: string;
  address: string;
  startDate: string;
  endDate: string;
  ageReferenceDate: string;
  disciplines: Discipline[];
  taoluRuleVersionId: string;
  sandaRuleVersionId: string;
}

function initialValues(competition?: CompetitionDto): CompetitionFormValues {
  return {
    name: competition?.name ?? '',
    organizerName: competition?.organizerName ?? '',
    federationId: competition?.federationId ?? '',
    country: competition?.country ?? 'FRA',
    city: competition?.city ?? '',
    address: competition?.address ?? '',
    startDate: competition?.startDate ?? '',
    endDate: competition?.endDate ?? '',
    ageReferenceDate: competition?.ageReferenceDate ?? '',
    disciplines: competition?.disciplines ?? ['TAOLU', 'SANDA'],
    taoluRuleVersionId: competition?.taoluRuleVersion?.id ?? '',
    sandaRuleVersionId: competition?.sandaRuleVersion?.id ?? '',
  };
}

/** Création ou modification d'une compétition. */
export function CompetitionFormDialog({
  open,
  onOpenChange,
  competition,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  competition?: CompetitionDto;
  onSaved?: (competition: CompetitionDto) => void;
}) {
  const queryClient = useQueryClient();
  const { canAnywhere } = usePermissions();
  const form = useForm<CompetitionFormValues>(initialValues(competition));
  const { data: federations } = useFederations(open && canAnywhere(PERMISSIONS.CLUBS_READ));
  const { data: ruleSets } = useRuleSets(open && canAnywhere(PERMISSIONS.RULES_READ));

  useEffect(() => {
    if (open) form.reset(initialValues(competition));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- réinitialiser à l'ouverture seulement
  }, [open]);

  const mutation = useMutation({
    mutationFn: (body: unknown) =>
      competition
        ? api<CompetitionDto>(`/competitions/${competition.id}`, { method: 'PATCH', body })
        : api<CompetitionDto>('/competitions', { method: 'POST', body }),
    onSuccess: (saved) => {
      toast.success(competition ? 'Compétition mise à jour' : `Compétition « ${saved.name} » créée`);
      void queryClient.invalidateQueries({ queryKey: ['competitions'] });
      onOpenChange(false);
      onSaved?.(saved);
    },
    onError: form.handleServerError,
  });

  const values = form.values;
  const versionsFor = (discipline: Discipline) =>
    (ruleSets ?? [])
      .filter((set) => set.discipline === discipline)
      .flatMap((set) =>
        set.versions
          .filter((v) => v.status === 'VALIDATED' || v.id === (discipline === 'TAOLU' ? values.taoluRuleVersionId : values.sandaRuleVersionId))
          .map((v) => ({ id: v.id, label: `${set.name} — version ${v.version}${v.status !== 'VALIDATED' ? ' (non validée)' : ''}` })),
      );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = {
      ...values,
      taoluRuleVersionId: values.disciplines.includes('TAOLU') ? values.taoluRuleVersionId : '',
      sandaRuleVersionId: values.disciplines.includes('SANDA') ? values.sandaRuleVersionId : '',
    };
    if (!competition) {
      const data = form.validate(createCompetitionSchema, body);
      if (data) mutation.mutate(data);
      return;
    }
    // En modification, seuls les champs changés sont envoyés (un règlement
    // retiré depuis reste ainsi en place tant qu'on ne le change pas).
    const initial = initialValues(competition);
    const changed = Object.fromEntries(
      Object.entries(body).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(initial[key])),
    );
    if (Object.keys(changed).length === 0) {
      onOpenChange(false);
      return;
    }
    const data = form.validate(updateCompetitionSchema, changed);
    if (data) mutation.mutate(data);
  };

  const toggleDiscipline = (discipline: Discipline, checked: boolean) =>
    form.set(
      'disciplines',
      checked ? DISCIPLINES.filter((d) => d === discipline || values.disciplines.includes(d)) : values.disciplines.filter((d) => d !== discipline),
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{competition ? 'Modifier la compétition' : 'Nouvelle compétition'}</DialogTitle>
          <DialogDescription>
            La date de référence sert au calcul de l&apos;âge des athlètes, selon le mode prévu par le règlement choisi.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <div className="sm:col-span-2">
            <Field label="Nom de la compétition" htmlFor="f-name" error={form.errors.name}>
              <Input {...form.bind('name')} />
            </Field>
          </div>
          <Field label="Organisateur" htmlFor="f-organizerName" error={form.errors.organizerName}>
            <Input {...form.bind('organizerName')} />
          </Field>
          <Field label="Fédération (facultatif)" htmlFor="f-federationId" error={form.errors.federationId}>
            <Select {...form.bind('federationId')}>
              <option value="">Aucune</option>
              {(federations ?? []).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Pays (code à 3 lettres)" htmlFor="f-country" error={form.errors.country}>
            <Input {...form.bind('country')} maxLength={3} autoCapitalize="characters" />
          </Field>
          <Field label="Ville" htmlFor="f-city" error={form.errors.city}>
            <Input {...form.bind('city')} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Adresse du lieu (facultatif)" htmlFor="f-address" error={form.errors.address}>
              <Input {...form.bind('address')} />
            </Field>
          </div>
          <Field label="Début" htmlFor="f-startDate" error={form.errors.startDate}>
            <Input type="date" {...form.bind('startDate')} />
          </Field>
          <Field label="Fin" htmlFor="f-endDate" error={form.errors.endDate}>
            <Input type="date" {...form.bind('endDate')} />
          </Field>
          <Field
            label="Date de référence pour l'âge"
            htmlFor="f-ageReferenceDate"
            error={form.errors.ageReferenceDate}
            hint="À reprendre du règlement de la compétition."
          >
            <Input type="date" {...form.bind('ageReferenceDate')} />
          </Field>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">Disciplines</legend>
            <div className="flex gap-4">
              {DISCIPLINES.map((d) => (
                <label key={d} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={values.disciplines.includes(d)} onChange={(e) => toggleDiscipline(d, e.target.checked)} />
                  {DISCIPLINE_LABELS[d]}
                </label>
              ))}
            </div>
            {form.errors.disciplines ? <p className="text-xs font-medium text-destructive">{form.errors.disciplines}</p> : null}
          </fieldset>
          {DISCIPLINES.filter((d) => values.disciplines.includes(d)).map((d) => {
            const key = d === 'TAOLU' ? 'taoluRuleVersionId' : 'sandaRuleVersionId';
            const options = versionsFor(d);
            return (
              <div key={d} className="sm:col-span-2">
                <Field
                  label={`Règlement ${DISCIPLINE_LABELS[d]}`}
                  htmlFor={`f-${key}`}
                  error={form.errors[key]}
                  hint={
                    options.length === 0
                      ? 'Aucune version validée : saisissez et validez le règlement dans « Règlements » (vous pourrez le choisir plus tard).'
                      : 'Seules les versions validées sont proposées.'
                  }
                >
                  <Select {...form.bind(key)}>
                    <option value="">À choisir plus tard</option>
                    {options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            );
          })}
          <div className="sm:col-span-2">
            <ErrorAlert error={generalError(mutation.error)} />
          </div>
          <DialogFooter className="sm:col-span-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Loader2 className="animate-spin" /> : <Save />}
              {competition ? 'Enregistrer' : 'Créer la compétition'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Duplication : nouvelle compétition avec les mêmes paramètres, aires et catégories, sans inscriptions. */
export function DuplicateCompetitionDialog({
  competition,
  open,
  onOpenChange,
  onDuplicated,
}: {
  competition: CompetitionDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDuplicated: (competition: CompetitionDto) => void;
}) {
  const queryClient = useQueryClient();
  const form = useForm({ name: `${competition.name} (copie)`, startDate: '', endDate: '', ageReferenceDate: '' });
  const mutation = useMutation({
    mutationFn: (body: unknown) => api<CompetitionDto>(`/competitions/${competition.id}/duplicate`, { method: 'POST', body }),
    onSuccess: (copy) => {
      toast.success(`Compétition dupliquée : « ${copy.name} »`);
      void queryClient.invalidateQueries({ queryKey: ['competitions'] });
      onOpenChange(false);
      onDuplicated(copy);
    },
    onError: form.handleServerError,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const data = form.validate(duplicateCompetitionSchema);
    if (data) mutation.mutate(data);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Dupliquer la compétition</DialogTitle>
          <DialogDescription>
            Sont copiés : paramètres, règlements, aires et catégories. Ne sont pas copiés : inscriptions, pesées et
            attributions de rôles.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <Field label="Nom de la nouvelle compétition" htmlFor="f-name" error={form.errors.name}>
            <Input {...form.bind('name')} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Début" htmlFor="f-startDate" error={form.errors.startDate}>
              <Input type="date" {...form.bind('startDate')} />
            </Field>
            <Field label="Fin" htmlFor="f-endDate" error={form.errors.endDate}>
              <Input type="date" {...form.bind('endDate')} />
            </Field>
            <Field label="Référence âge" htmlFor="f-ageReferenceDate" error={form.errors.ageReferenceDate}>
              <Input type="date" {...form.bind('ageReferenceDate')} />
            </Field>
          </div>
          <ErrorAlert error={generalError(mutation.error)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Loader2 className="animate-spin" /> : <Copy />}
              Dupliquer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
