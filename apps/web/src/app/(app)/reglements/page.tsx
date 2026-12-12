'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DISCIPLINE_LABELS, PERMISSIONS } from '@wcp/shared';
import type { RuleSetDto, RuleVersionDto } from '@wcp/types';
import { Alert, AlertDescription, AlertTitle } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Textarea } from '@wcp/ui/textarea';
import { createRuleSetSchema, createRuleVersionSchema } from '@wcp/validation';
import { BookOpen, Info, Loader2, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { ErrorAlert, Field, LoadingBlock, PageHeader } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { generalError, useForm } from '@/lib/forms';
import { AGE_MODE_LABELS, RULE_SCOPE_LABELS, RULE_VERSION_STATUS_LABELS, RULE_VERSION_STATUS_VARIANTS } from '@/lib/labels';
import { useFederations, useRuleSets } from '@/lib/queries';
import { ruleVersionHref } from '@/lib/routes';

function RuleSetDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const { data: federations } = useFederations();
  const form = useForm({ code: '', name: '', description: '', discipline: 'TAOLU', scope: 'FEDERAL', federationId: '' });
  const mutation = useMutation({
    mutationFn: (body: unknown) => api<RuleSetDto>('/rule-sets', { method: 'POST', body }),
    onSuccess: (set) => {
      toast.success(`Règlement « ${set.name} » créé`);
      void queryClient.invalidateQueries({ queryKey: ['rule-sets'] });
      onClose();
    },
    onError: form.handleServerError,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const data = form.validate(createRuleSetSchema);
    if (data) mutation.mutate(data);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Nouveau règlement</DialogTitle>
          <DialogDescription>
            Un règlement regroupe les versions successives d&apos;un même texte (IWUF, fédéral, propre à une compétition…).
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <Field label="Code" htmlFor="f-code" error={form.errors.code} hint="Ex. FFKDA-SANDA.">
            <Input {...form.bind('code')} />
          </Field>
          <Field label="Discipline" htmlFor="f-discipline" error={form.errors.discipline}>
            <Select {...form.bind('discipline')}>
              <option value="TAOLU">Taolu</option>
              <option value="SANDA">Sanda</option>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Nom" htmlFor="f-name" error={form.errors.name}>
              <Input {...form.bind('name')} />
            </Field>
          </div>
          <Field label="Portée" htmlFor="f-scope" error={form.errors.scope}>
            <Select {...form.bind('scope')}>
              {Object.entries(RULE_SCOPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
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
          <div className="sm:col-span-2">
            <Field label="Description (facultatif)" htmlFor="f-description" error={form.errors.description}>
              <Textarea rows={2} {...form.bind('description')} />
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
              Créer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Nouvelle version vide : aucune valeur réglementaire n'est préremplie. */
function NewVersionDialog({ ruleSet, onClose }: { ruleSet: RuleSetDto; onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const form = useForm({ version: '', sourceTitle: '', sourceEdition: '', ageCalculationMode: '' });
  const mutation = useMutation({
    mutationFn: (body: unknown) => api<RuleVersionDto>(`/rule-sets/${ruleSet.id}/versions`, { method: 'POST', body }),
    onSuccess: (version) => {
      toast.success(`Version ${version.version} créée (brouillon)`);
      void queryClient.invalidateQueries({ queryKey: ['rule-sets'] });
      router.push(ruleVersionHref(version.id));
    },
    onError: form.handleServerError,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const { ageCalculationMode, ...rest } = form.values;
    const data = form.validate(createRuleVersionSchema, { ...rest, config: { ageCalculationMode } });
    if (data) mutation.mutate(data);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Nouvelle version — {ruleSet.name}</DialogTitle>
          <DialogDescription>
            La version est créée en brouillon, vide. Vous saisirez ensuite les catégories et règles à partir du texte officiel.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <Field label="Numéro de version" htmlFor="f-version" error={form.errors.version} hint="Ex. 2026 ou 2026-1.">
            <Input {...form.bind('version')} />
          </Field>
          <Field label="Édition du texte (facultatif)" htmlFor="f-sourceEdition" error={form.errors.sourceEdition}>
            <Input {...form.bind('sourceEdition')} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Titre du texte officiel" htmlFor="f-sourceTitle" error={form.errors.sourceTitle}>
              <Input {...form.bind('sourceTitle')} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field
              label="Calcul de l'âge"
              htmlFor="f-ageCalculationMode"
              error={form.errors['config.ageCalculationMode'] ? 'Choisissez le mode prévu par le texte' : undefined}
            >
              <Select {...form.bind('ageCalculationMode')}>
                <option value="">Choisir selon le texte…</option>
                {Object.entries(AGE_MODE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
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
              Créer la version
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function RulesPage() {
  const { can } = usePermissions();
  const canManage = can(PERMISSIONS.RULES_MANAGE);
  const { data, error, isLoading } = useRuleSets();
  const [creating, setCreating] = useState(false);
  const [newVersion, setNewVersion] = useState<RuleSetDto | null>(null);

  return (
    <>
      <PageHeader
        title="Règlements"
        description="Versions des règlements Taolu et Sanda utilisées par les compétitions."
        actions={
          canManage ? (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Nouveau règlement
            </Button>
          ) : null
        }
      />
      <Alert variant="info" className="mb-6">
        <Info className="size-4" />
        <AlertTitle>Aucune règle officielle n&apos;est préremplie</AlertTitle>
        <AlertDescription>
          Les catégories, bornes d&apos;âge et de poids et les règles de pesée sont saisies par l&apos;organisateur à partir du
          texte officiel. Une version ne peut être validée que lorsque plus aucun point n&apos;est « à valider ». Une version
          validée n&apos;est plus modifiable : pour la faire évoluer, on la copie en nouvelle version.
        </AlertDescription>
      </Alert>
      <ErrorAlert error={error} />
      {isLoading ? (
        <LoadingBlock />
      ) : data?.length ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {data.map((set) => (
            <Card key={set.id} data-testid={`rule-set-${set.code}`}>
              <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <BookOpen className="size-4" /> {set.name}
                  </CardTitle>
                  <CardDescription>
                    {DISCIPLINE_LABELS[set.discipline]} · {RULE_SCOPE_LABELS[set.scope]} · <code>{set.code}</code>
                  </CardDescription>
                </div>
                {canManage ? (
                  <Button size="sm" variant="outline" onClick={() => setNewVersion(set)}>
                    <Plus /> Version
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent>
                {set.description ? <p className="mb-3 text-sm text-muted-foreground">{set.description}</p> : null}
                {set.versions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Aucune version.</p>
                ) : (
                  <ul className="divide-y rounded-md border">
                    {set.versions.map((v) => (
                      <li key={v.id}>
                        <Link href={ruleVersionHref(v.id)} className="flex items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-accent">
                          <span>
                            <span className="font-medium">Version {v.version}</span>
                            <span className="ml-2 text-xs text-muted-foreground">{v.sourceTitle}</span>
                          </span>
                          <span className="flex items-center gap-2">
                            {v.pendingCount > 0 ? <Badge variant="warning">{v.pendingCount} point(s) à valider</Badge> : null}
                            <Badge variant={RULE_VERSION_STATUS_VARIANTS[v.status]}>{RULE_VERSION_STATUS_LABELS[v.status]}</Badge>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Aucun règlement. {canManage ? 'Créez-en un pour saisir sa première version.' : ''}
          </CardContent>
        </Card>
      )}
      {creating ? <RuleSetDialog onClose={() => setCreating(false)} /> : null}
      {newVersion ? <NewVersionDialog ruleSet={newVersion} onClose={() => setNewVersion(null)} /> : null}
    </>
  );
}
