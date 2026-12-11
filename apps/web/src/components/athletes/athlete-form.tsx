'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@wcp/shared';
import type { AthleteDto, ClubDto, Paginated } from '@wcp/types';
import { Alert, AlertDescription } from '@wcp/ui/alert';
import { Button } from '@wcp/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Textarea } from '@wcp/ui/textarea';
import { athleteSchema, updateAthleteSchema } from '@wcp/validation';
import { Loader2, Lock, Save } from 'lucide-react';
import { type FormEvent, useEffect } from 'react';
import { toast } from 'sonner';
import { ErrorAlert, Field } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { generalError, useForm } from '@/lib/forms';
import { ADMIN_STATUS_LABELS, SEX_LABELS } from '@/lib/labels';

interface AthleteFormValues extends Record<string, unknown> {
  lastName: string;
  firstName: string;
  birthDate: string;
  sex: string;
  nationality: string;
  country: string;
  clubId: string;
  licenseNumber: string;
  level: string;
  administrativeStatus: string;
  notes: string;
}

const PERSONAL_FIELDS = ['birthDate', 'licenseNumber', 'notes', 'nationality'] as const;

function initialValues(athlete?: AthleteDto | null): AthleteFormValues {
  return {
    lastName: athlete?.lastName ?? '',
    firstName: athlete?.firstName ?? '',
    birthDate: athlete?.birthDate ?? '',
    sex: athlete?.sex ?? '',
    nationality: athlete?.nationality ?? '',
    country: athlete?.country ?? '',
    clubId: athlete?.clubId ?? '',
    licenseNumber: athlete?.licenseNumber ?? '',
    level: athlete?.level ?? '',
    administrativeStatus: athlete?.administrativeStatus ?? 'INCOMPLETE',
    notes: athlete?.notes ?? '',
  };
}

/** Liste des clubs pour les listes déroulantes (200 premiers, par nom). */
export function useClubOptions(enabled: boolean) {
  return useQuery({
    queryKey: ['clubs', 'options'],
    queryFn: () => api<Paginated<ClubDto>>('/clubs', { query: { pageSize: 200 } }),
    enabled,
    staleTime: 30_000,
  });
}

/**
 * Création ou modification d'un athlète. En modification, seuls les champs
 * changés sont envoyés ; les données personnelles masquées ne sont ni
 * affichées ni envoyées.
 */
export function AthleteFormDialog({
  open,
  onOpenChange,
  athlete,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  athlete?: AthleteDto | null;
  onSaved?: (athlete: AthleteDto) => void;
}) {
  const queryClient = useQueryClient();
  const { canAnywhere } = usePermissions();
  const initial = initialValues(athlete);
  const form = useForm<AthleteFormValues>(initial);
  const { data: clubs } = useClubOptions(open && canAnywhere(PERMISSIONS.CLUBS_READ));
  const personalVisible = !athlete || athlete.personalDataVisible;

  useEffect(() => {
    if (open) form.reset(initialValues(athlete));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- réinitialiser à l'ouverture seulement
  }, [open, athlete?.id]);

  const mutation = useMutation({
    mutationFn: (body: unknown) =>
      athlete
        ? api<AthleteDto>(`/athletes/${athlete.id}`, { method: 'PATCH', body })
        : api<AthleteDto>('/athletes', { method: 'POST', body }),
    onSuccess: (saved) => {
      toast.success(athlete ? 'Fiche mise à jour' : `Athlète « ${saved.firstName} ${saved.lastName} » ajouté`);
      void queryClient.invalidateQueries({ queryKey: ['athletes'] });
      void queryClient.invalidateQueries({ queryKey: ['competitions'] });
      onOpenChange(false);
      onSaved?.(saved);
    },
    onError: form.handleServerError,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!athlete) {
      const data = form.validate(athleteSchema);
      if (data) mutation.mutate(data);
      return;
    }
    const changed: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(form.values)) {
      if (!personalVisible && (PERSONAL_FIELDS as readonly string[]).includes(key)) continue;
      if (value !== initial[key]) changed[key] = value;
    }
    if (Object.keys(changed).length === 0) {
      onOpenChange(false);
      return;
    }
    const data = form.validate(updateAthleteSchema, changed);
    if (data) mutation.mutate(data);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{athlete ? `${athlete.firstName} ${athlete.lastName}` : 'Nouvel athlète'}</DialogTitle>
          <DialogDescription>
            Données personnelles : la date de naissance complète, la licence, la nationalité et les notes ne sont visibles que
            par les personnes autorisées.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <Field label="Nom" htmlFor="f-lastName" error={form.errors.lastName}>
            <Input {...form.bind('lastName')} autoComplete="off" />
          </Field>
          <Field label="Prénom" htmlFor="f-firstName" error={form.errors.firstName}>
            <Input {...form.bind('firstName')} autoComplete="off" />
          </Field>
          {personalVisible ? (
            <Field label="Date de naissance" htmlFor="f-birthDate" error={form.errors.birthDate}>
              <Input type="date" {...form.bind('birthDate')} />
            </Field>
          ) : (
            <Field label="Année de naissance" htmlFor="f-birthYear">
              <Input id="f-birthYear" value={athlete?.birthYear ?? ''} disabled />
            </Field>
          )}
          <Field label="Sexe" htmlFor="f-sex" error={form.errors.sex}>
            <Select {...form.bind('sex')}>
              <option value="">Choisir…</option>
              <option value="MALE">{SEX_LABELS.MALE}</option>
              <option value="FEMALE">{SEX_LABELS.FEMALE}</option>
            </Select>
          </Field>
          <Field label="Club" htmlFor="f-clubId" error={form.errors.clubId}>
            <Select {...form.bind('clubId')}>
              <option value="">Sans club</option>
              {(clubs?.items ?? []).map((club) => (
                <option key={club.id} value={club.id}>
                  {club.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Pays de rattachement (3 lettres)" htmlFor="f-country" error={form.errors.country}>
            <Input {...form.bind('country')} maxLength={3} />
          </Field>
          {personalVisible ? (
            <>
              <Field label="Nationalité (3 lettres)" htmlFor="f-nationality" error={form.errors.nationality}>
                <Input {...form.bind('nationality')} maxLength={3} />
              </Field>
              <Field label="Numéro de licence" htmlFor="f-licenseNumber" error={form.errors.licenseNumber}>
                <Input {...form.bind('licenseNumber')} autoComplete="off" />
              </Field>
            </>
          ) : null}
          <Field label="Niveau (facultatif)" htmlFor="f-level" error={form.errors.level}>
            <Input {...form.bind('level')} />
          </Field>
          <Field label="Dossier administratif" htmlFor="f-administrativeStatus" error={form.errors.administrativeStatus}>
            <Select {...form.bind('administrativeStatus')}>
              {Object.entries(ADMIN_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          {personalVisible ? (
            <div className="sm:col-span-2">
              <Field label="Notes (confidentielles)" htmlFor="f-notes" error={form.errors.notes}>
                <Textarea {...form.bind('notes')} rows={3} />
              </Field>
            </div>
          ) : (
            <Alert variant="info" className="sm:col-span-2">
              <Lock className="size-4" />
              <AlertDescription>
                Date de naissance complète, licence, nationalité et notes masquées : permission « données personnelles des
                athlètes » nécessaire.
              </AlertDescription>
            </Alert>
          )}
          <div className="sm:col-span-2">
            <ErrorAlert error={generalError(mutation.error)} />
          </div>
          <DialogFooter className="sm:col-span-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Loader2 className="animate-spin" /> : <Save />}
              {athlete ? 'Enregistrer' : "Ajouter l'athlète"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
