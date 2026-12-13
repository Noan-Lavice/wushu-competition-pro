'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DISCIPLINE_LABELS, PERMISSIONS } from '@wcp/shared';
import type { RuleVersionDto } from '@wcp/types';
import { Alert, AlertDescription, AlertTitle } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Checkbox } from '@wcp/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { Textarea } from '@wcp/ui/textarea';
import { updateRuleVersionSchema } from '@wcp/validation';
import { AlertTriangle, ArrowLeft, Archive, CheckCircle2, Copy, Loader2, Plus, Save, ShieldCheck, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorAlert, Field, LoadingBlock, PageHeader } from '@/components/common';
import { api, ApiError, firstErrorPerField } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { AGE_MODE_LABELS, CATEGORY_SEX_LABELS, formatDay, RULE_VERSION_STATUS_LABELS, RULE_VERSION_STATUS_VARIANTS, SEX_LABELS } from '@/lib/labels';
import { describeConfigPath, friendlyIssueMessage } from '@/lib/rule-paths';
import { sandaConfigFromForm, sandaFormFromConfig, type SandaFormState, type StoredSandaRules } from '@/lib/sanda-rules-form';
import { taoluConfigFromForm, taoluFormFromConfig, type StoredTaoluRules, type TaoluFormState } from '@/lib/taolu-rules-form';
import { SandaRulesEditor } from './sanda-rules-editor';
import { TaoluRulesEditor } from './taolu-rules-editor';
import { ruleVersionHref } from '@/lib/routes';

// État éditable : tout est texte (champs de formulaire), converti à l'enregistrement.
interface PendingPoint {
  key: string;
  question: string;
  currentValue?: unknown;
}
interface AgeRow {
  code: string;
  name: string;
  sex: string;
  minAge: string;
  maxAge: string;
}
interface WeightRow {
  code: string;
  name: string;
  sex: string;
  ageCategoryCode: string;
  minWeightKg: string;
  maxWeightKg: string;
}
interface WeighInState {
  enabled: boolean;
  toleranceAboveMaxKg: string;
  toleranceBelowMinKg: string;
  minBoundInclusive: boolean;
  maxBoundInclusive: boolean;
}
interface EditorState {
  version: string;
  sourceTitle: string;
  sourceEdition: string;
  sourceReference: string;
  effectiveFrom: string;
  notes: string;
  ageCalculationMode: string;
  pendingValidation: PendingPoint[];
  ageCategories: AgeRow[];
  weightCategories: WeightRow[];
  weighIn: WeighInState;
  sanda: SandaFormState;
  taolu: TaoluFormState;
}

interface StoredConfig {
  ageCalculationMode?: string;
  pendingValidation?: PendingPoint[];
  ageCategories?: { code: string; name: string; sex: string | null; minAge: number | null; maxAge: number | null }[];
  weightCategories?: {
    code: string;
    name: string;
    sex: string;
    ageCategoryCode: string | null;
    minWeightKg: string | null;
    maxWeightKg: string | null;
  }[];
  weighIn?: { toleranceAboveMaxKg: string; toleranceBelowMinKg: string; minBoundInclusive: boolean; maxBoundInclusive: boolean } | null;
  sanda?: StoredSandaRules | null;
  taolu?: StoredTaoluRules | null;
}

function toState(v: RuleVersionDto): EditorState {
  const c = (v.config ?? {}) as StoredConfig;
  return {
    version: v.version,
    sourceTitle: v.sourceTitle,
    sourceEdition: v.sourceEdition ?? '',
    sourceReference: v.sourceReference ?? '',
    effectiveFrom: v.effectiveFrom ?? '',
    notes: v.notes ?? '',
    ageCalculationMode: c.ageCalculationMode ?? '',
    pendingValidation: c.pendingValidation ?? [],
    ageCategories: (c.ageCategories ?? []).map((a) => ({
      code: a.code,
      name: a.name,
      sex: a.sex ?? '',
      minAge: a.minAge?.toString() ?? '',
      maxAge: a.maxAge?.toString() ?? '',
    })),
    weightCategories: (c.weightCategories ?? []).map((w) => ({
      code: w.code,
      name: w.name,
      sex: w.sex,
      ageCategoryCode: w.ageCategoryCode ?? '',
      minWeightKg: w.minWeightKg ?? '',
      maxWeightKg: w.maxWeightKg ?? '',
    })),
    weighIn: c.weighIn
      ? { enabled: true, ...c.weighIn }
      : { enabled: false, toleranceAboveMaxKg: '', toleranceBelowMinKg: '', minBoundInclusive: true, maxBoundInclusive: true },
    sanda: sandaFormFromConfig(c.sanda),
    taolu: taoluFormFromConfig(c.taolu),
  };
}

const emptyToNull = (value: string) => (value.trim() === '' ? null : value);
const ageOrNull = (value: string) => (value.trim() === '' ? null : Number(value));

function toBody(s: EditorState) {
  return {
    version: s.version,
    sourceTitle: s.sourceTitle,
    sourceEdition: s.sourceEdition,
    sourceReference: s.sourceReference,
    effectiveFrom: s.effectiveFrom,
    notes: s.notes,
    config: {
      ageCalculationMode: s.ageCalculationMode,
      pendingValidation: s.pendingValidation,
      ageCategories: s.ageCategories.map((a) => ({
        code: a.code,
        name: a.name,
        sex: emptyToNull(a.sex),
        minAge: ageOrNull(a.minAge),
        maxAge: ageOrNull(a.maxAge),
      })),
      weightCategories: s.weightCategories.map((w) => ({
        code: w.code,
        name: w.name,
        sex: w.sex,
        ageCategoryCode: emptyToNull(w.ageCategoryCode),
        minWeightKg: emptyToNull(w.minWeightKg),
        maxWeightKg: emptyToNull(w.maxWeightKg),
      })),
      weighIn: s.weighIn.enabled
        ? {
            toleranceAboveMaxKg: s.weighIn.toleranceAboveMaxKg,
            toleranceBelowMinKg: s.weighIn.toleranceBelowMinKg,
            minBoundInclusive: s.weighIn.minBoundInclusive,
            maxBoundInclusive: s.weighIn.maxBoundInclusive,
          }
        : null,
      sanda: sandaConfigFromForm(s.sanda),
      taolu: taoluConfigFromForm(s.taolu),
    },
  };
}

function slug(text: string): string {
  const base = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `${base || 'point'}-${Date.now().toString(36)}`;
}

function CopyDialog({ version, onClose }: { version: RuleVersionDto; onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [value, setValue] = useState('');
  const mutation = useMutation({
    mutationFn: () => api<RuleVersionDto>(`/rule-versions/${version.id}/copy`, { method: 'POST', body: { version: value } }),
    onSuccess: (copy) => {
      toast.success(`Version ${copy.version} créée (brouillon)`);
      void queryClient.invalidateQueries({ queryKey: ['rule-sets'] });
      onClose();
      router.push(ruleVersionHref(copy.id));
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Copier en nouvelle version</DialogTitle>
          <DialogDescription>
            La copie reprend tout le contenu de la version {version.version}, en brouillon modifiable.
          </DialogDescription>
        </DialogHeader>
        <Field label="Numéro de la nouvelle version" htmlFor="copy-version">
          <Input id="copy-version" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
        </Field>
        <ErrorAlert error={mutation.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button disabled={!value.trim() || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? <Loader2 className="animate-spin" /> : <Copy />}
            Copier
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Confirm = 'validate' | 'retire' | 'delete' | null;

export function RuleVersionEditor({ id }: { id: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const { data: version, error, isLoading } = useQuery({
    queryKey: ['rule-versions', id],
    queryFn: () => api<RuleVersionDto>(`/rule-versions/${id}`),
  });
  const [state, setState] = useState<EditorState | null>(null);
  const [saved, setSaved] = useState<string>('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [newPoint, setNewPoint] = useState('');
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [copying, setCopying] = useState(false);

  useEffect(() => {
    if (version) {
      const next = toState(version);
      setState(next);
      setSaved(JSON.stringify(next));
      setErrors({});
    }
  }, [version]);

  const dirty = useMemo(() => state !== null && JSON.stringify(state) !== saved, [state, saved]);
  const editable = version?.status === 'DRAFT' && can(PERMISSIONS.RULES_MANAGE);

  const save = useMutation({
    mutationFn: (body: unknown) => api<RuleVersionDto>(`/rule-versions/${id}`, { method: 'PATCH', body }),
    onSuccess: (updated) => {
      toast.success('Version enregistrée');
      queryClient.setQueryData(['rule-versions', id], updated);
      void queryClient.invalidateQueries({ queryKey: ['rule-sets'] });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.issues?.length) setErrors(e.fieldErrors);
    },
  });

  const lifecycle = useMutation({
    mutationFn: (action: 'validate' | 'retire' | 'delete') =>
      action === 'delete'
        ? api(`/rule-versions/${id}`, { method: 'DELETE' })
        : api<RuleVersionDto>(`/rule-versions/${id}/${action}`, { method: 'POST' }),
    onSuccess: (result, action) => {
      void queryClient.invalidateQueries({ queryKey: ['rule-sets'] });
      if (action === 'delete') {
        toast.success('Version supprimée');
        router.push('/reglements/');
        return;
      }
      queryClient.setQueryData(['rule-versions', id], result);
      toast.success(action === 'validate' ? 'Version validée : elle n’est plus modifiable' : 'Version retirée');
    },
  });

  if (isLoading) return <LoadingBlock />;
  if (!version || !state) return <ErrorAlert error={error ?? new Error('Version introuvable')} />;

  const update = (patch: Partial<EditorState>) => setState((s) => (s ? { ...s, ...patch } : s));
  const updateRow = <K extends 'ageCategories' | 'weightCategories'>(key: K, index: number, patch: Partial<EditorState[K][number]>) =>
    setState((s) => (s ? { ...s, [key]: s[key].map((row, i) => (i === index ? { ...row, ...patch } : row)) } : s));
  const removeRow = (key: 'ageCategories' | 'weightCategories', index: number) =>
    setState((s) => (s ? { ...s, [key]: s[key].filter((_, i) => i !== index) } : s));

  const submit = () => {
    const body = toBody(state);
    const result = updateRuleVersionSchema.safeParse(body);
    if (!result.success) {
      setErrors(firstErrorPerField(result.error.issues));
      toast.error('Certaines valeurs sont invalides : voir la liste en haut de la page.');
      return;
    }
    setErrors({});
    save.mutate(result.data);
  };

  const sanda = version.discipline === 'SANDA';
  const ageCodes = state.ageCategories.map((a) => a.code).filter(Boolean);
  const errorList = Object.entries(errors);
  const disabled = !editable;

  return (
    <>
      <Link href="/reglements/" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Règlements
      </Link>
      <PageHeader
        title={`${version.ruleSetName} — version ${version.version}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge variant={RULE_VERSION_STATUS_VARIANTS[version.status]}>{RULE_VERSION_STATUS_LABELS[version.status]}</Badge>
            {DISCIPLINE_LABELS[version.discipline]} · utilisée par {version.usedByCompetitions} compétition(s)
          </span>
        }
        actions={
          <>
            {editable ? (
              <Button onClick={submit} disabled={!dirty || save.isPending}>
                {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}
                Enregistrer
              </Button>
            ) : null}
            {version.status === 'DRAFT' && can(PERMISSIONS.RULES_VALIDATE) ? (
              <Button
                variant="outline"
                disabled={dirty || version.validationBlockers.length > 0}
                title={dirty ? 'Enregistrez d’abord vos modifications' : undefined}
                onClick={() => setConfirm('validate')}
              >
                <ShieldCheck /> Valider
              </Button>
            ) : null}
            {version.status === 'VALIDATED' && can(PERMISSIONS.RULES_VALIDATE) ? (
              <Button variant="outline" onClick={() => setConfirm('retire')}>
                <Archive /> Retirer
              </Button>
            ) : null}
            {can(PERMISSIONS.RULES_MANAGE) ? (
              <Button variant="outline" onClick={() => setCopying(true)}>
                <Copy /> Copier
              </Button>
            ) : null}
            {editable && version.usedByCompetitions === 0 ? (
              <Button variant="ghost" className="text-destructive" onClick={() => setConfirm('delete')}>
                <Trash2 /> Supprimer
              </Button>
            ) : null}
          </>
        }
      />

      <div className="flex flex-col gap-6">
        {version.status === 'VALIDATED' ? (
          <Alert variant="info">
            <CheckCircle2 className="size-4" />
            <AlertTitle>Version validée — non modifiable</AlertTitle>
            <AlertDescription>
              Validée le {formatDateTime(version.validatedAt)} {version.validatedByName ? `par ${version.validatedByName}` : ''}.
              Empreinte du contenu : <code className="break-all text-xs">{version.checksum}</code>
            </AlertDescription>
          </Alert>
        ) : null}
        {version.status === 'DRAFT' && version.validationBlockers.length > 0 ? (
          <Alert variant="warning">
            <AlertTriangle className="size-4" />
            <AlertTitle>Validation impossible pour l&apos;instant</AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4">
                {version.validationBlockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}
        {errorList.length ? (
          <Alert variant="destructive">
            <AlertTriangle className="size-4" />
            <AlertTitle>Valeurs à corriger</AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4">
                {errorList.map(([path, message]) => (
                  <li key={path}>
                    {describeConfigPath(path)} : {friendlyIssueMessage(message)}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}
        <ErrorAlert error={save.error instanceof ApiError && save.error.issues?.length ? null : save.error} />
        <ErrorAlert error={lifecycle.error} />

        <Card>
          <CardHeader>
            <CardTitle>Texte de référence</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Numéro de version" htmlFor="v-version">
              <Input id="v-version" value={state.version} disabled={disabled} onChange={(e) => update({ version: e.target.value })} />
            </Field>
            <Field label="Date d'application (facultatif)" htmlFor="v-effectiveFrom">
              <Input
                id="v-effectiveFrom"
                type="date"
                value={state.effectiveFrom}
                disabled={disabled}
                onChange={(e) => update({ effectiveFrom: e.target.value })}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Titre du texte officiel" htmlFor="v-sourceTitle">
                <Input id="v-sourceTitle" value={state.sourceTitle} disabled={disabled} onChange={(e) => update({ sourceTitle: e.target.value })} />
              </Field>
            </div>
            <Field label="Édition" htmlFor="v-sourceEdition">
              <Input id="v-sourceEdition" value={state.sourceEdition} disabled={disabled} onChange={(e) => update({ sourceEdition: e.target.value })} />
            </Field>
            <Field label="Référence (article, page, lien interne)" htmlFor="v-sourceReference">
              <Input
                id="v-sourceReference"
                value={state.sourceReference}
                disabled={disabled}
                onChange={(e) => update({ sourceReference: e.target.value })}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Notes" htmlFor="v-notes">
                <Textarea id="v-notes" rows={2} value={state.notes} disabled={disabled} onChange={(e) => update({ notes: e.target.value })} />
              </Field>
            </div>
            <div className="text-xs text-muted-foreground sm:col-span-2">
              Créée le {formatDateTime(version.createdAt)} {version.createdByName ? `par ${version.createdByName}` : ''}
              {version.effectiveFrom ? ` · applicable au ${formatDay(version.effectiveFrom)}` : ''}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Points à valider</CardTitle>
            <CardDescription>
              Ce qui n&apos;est pas encore confirmé par le texte officiel. Tant qu&apos;un point reste dans la liste, la version ne
              peut pas être validée.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {state.pendingValidation.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun point en attente.</p>
            ) : (
              <ul className="divide-y rounded-md border">
                {state.pendingValidation.map((point) => (
                  <li key={point.key} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span>{point.question}</span>
                    {editable ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => update({ pendingValidation: state.pendingValidation.filter((p) => p.key !== point.key) })}
                      >
                        <CheckCircle2 /> Confirmé
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {editable ? (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newPoint.trim()) return;
                  update({ pendingValidation: [...state.pendingValidation, { key: slug(newPoint), question: newPoint.trim() }] });
                  setNewPoint('');
                }}
              >
                <Input placeholder="Nouveau point à vérifier dans le texte" value={newPoint} onChange={(e) => setNewPoint(e.target.value)} />
                <Button type="submit" variant="outline">
                  <Plus /> Ajouter
                </Button>
              </form>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Âge</CardTitle>
            <CardDescription>Mode de calcul et catégories d&apos;âge (bornes incluses).</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Field label="Calcul de l'âge" htmlFor="v-ageCalculationMode">
              <Select
                id="v-ageCalculationMode"
                value={state.ageCalculationMode}
                disabled={disabled}
                onChange={(e) => update({ ageCalculationMode: e.target.value })}
              >
                <option value="">Choisir selon le texte…</option>
                {Object.entries(AGE_MODE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Nom</TableHead>
                    <TableHead>Sexe</TableHead>
                    <TableHead>Âge min.</TableHead>
                    <TableHead>Âge max.</TableHead>
                    {editable ? <TableHead /> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {state.ageCategories.map((a, i) => (
                    <TableRow key={i}>
                      <TableCell>
                        <Input aria-label={`Code âge ${i + 1}`} className="w-28" value={a.code} disabled={disabled} onChange={(e) => updateRow('ageCategories', i, { code: e.target.value })} />
                      </TableCell>
                      <TableCell>
                        <Input aria-label={`Nom âge ${i + 1}`} value={a.name} disabled={disabled} onChange={(e) => updateRow('ageCategories', i, { name: e.target.value })} />
                      </TableCell>
                      <TableCell>
                        <Select aria-label={`Sexe âge ${i + 1}`} className="w-32" value={a.sex} disabled={disabled} onChange={(e) => updateRow('ageCategories', i, { sex: e.target.value })}>
                          <option value="">Tous</option>
                          {Object.entries(CATEGORY_SEX_LABELS).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </Select>
                      </TableCell>
                      <TableCell>
                        <Input aria-label={`Âge minimum ${i + 1}`} className="w-20" type="number" min={0} value={a.minAge} disabled={disabled} onChange={(e) => updateRow('ageCategories', i, { minAge: e.target.value })} />
                      </TableCell>
                      <TableCell>
                        <Input aria-label={`Âge maximum ${i + 1}`} className="w-20" type="number" min={0} value={a.maxAge} disabled={disabled} onChange={(e) => updateRow('ageCategories', i, { maxAge: e.target.value })} />
                      </TableCell>
                      {editable ? (
                        <TableCell>
                          <Button size="icon" variant="ghost" aria-label={`Retirer la catégorie d'âge ${i + 1}`} onClick={() => removeRow('ageCategories', i)}>
                            <X />
                          </Button>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                  {state.ageCategories.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-4 text-center text-sm text-muted-foreground">
                        Aucune catégorie d&apos;âge.
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
            {editable ? (
              <Button
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() => update({ ageCategories: [...state.ageCategories, { code: '', name: '', sex: '', minAge: '', maxAge: '' }] })}
              >
                <Plus /> Ajouter une catégorie d&apos;âge
              </Button>
            ) : null}
          </CardContent>
        </Card>

        {sanda ? (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Catégories de poids</CardTitle>
                <CardDescription>
                  Minimum vide pour la plus légère, maximum vide pour la plus lourde. Poids en kg, virgule ou point, deux décimales
                  au plus.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Code</TableHead>
                        <TableHead>Nom</TableHead>
                        <TableHead>Sexe</TableHead>
                        <TableHead>Âge</TableHead>
                        <TableHead>Min. (kg)</TableHead>
                        <TableHead>Max. (kg)</TableHead>
                        {editable ? <TableHead /> : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {state.weightCategories.map((w, i) => (
                        <TableRow key={i}>
                          <TableCell>
                            <Input aria-label={`Code poids ${i + 1}`} className="w-24" value={w.code} disabled={disabled} onChange={(e) => updateRow('weightCategories', i, { code: e.target.value })} />
                          </TableCell>
                          <TableCell>
                            <Input aria-label={`Nom poids ${i + 1}`} value={w.name} disabled={disabled} onChange={(e) => updateRow('weightCategories', i, { name: e.target.value })} />
                          </TableCell>
                          <TableCell>
                            <Select aria-label={`Sexe poids ${i + 1}`} className="w-32" value={w.sex} disabled={disabled} onChange={(e) => updateRow('weightCategories', i, { sex: e.target.value })}>
                              <option value="MALE">{SEX_LABELS.MALE}</option>
                              <option value="FEMALE">{SEX_LABELS.FEMALE}</option>
                            </Select>
                          </TableCell>
                          <TableCell>
                            <Select
                              aria-label={`Âge poids ${i + 1}`}
                              className="w-32"
                              value={w.ageCategoryCode}
                              disabled={disabled}
                              onChange={(e) => updateRow('weightCategories', i, { ageCategoryCode: e.target.value })}
                            >
                              <option value="">Tous</option>
                              {ageCodes.map((code) => (
                                <option key={code} value={code}>
                                  {code}
                                </option>
                              ))}
                            </Select>
                          </TableCell>
                          <TableCell>
                            <Input aria-label={`Poids minimum ${i + 1}`} className="w-24" inputMode="decimal" value={w.minWeightKg} disabled={disabled} onChange={(e) => updateRow('weightCategories', i, { minWeightKg: e.target.value })} />
                          </TableCell>
                          <TableCell>
                            <Input aria-label={`Poids maximum ${i + 1}`} className="w-24" inputMode="decimal" value={w.maxWeightKg} disabled={disabled} onChange={(e) => updateRow('weightCategories', i, { maxWeightKg: e.target.value })} />
                          </TableCell>
                          {editable ? (
                            <TableCell>
                              <Button size="icon" variant="ghost" aria-label={`Retirer la catégorie de poids ${i + 1}`} onClick={() => removeRow('weightCategories', i)}>
                                <X />
                              </Button>
                            </TableCell>
                          ) : null}
                        </TableRow>
                      ))}
                      {state.weightCategories.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} className="py-4 text-center text-sm text-muted-foreground">
                            Aucune catégorie de poids.
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </TableBody>
                  </Table>
                </div>
                {editable ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={() => {
                      const previous = state.weightCategories.at(-1);
                      update({
                        weightCategories: [
                          ...state.weightCategories,
                          {
                            code: '',
                            name: '',
                            sex: previous?.sex ?? 'MALE',
                            ageCategoryCode: previous?.ageCategoryCode ?? '',
                            // La borne basse suit la borne haute précédente (à vérifier dans le texte).
                            minWeightKg: previous?.maxWeightKg ?? '',
                            maxWeightKg: '',
                          },
                        ],
                      });
                    }}
                  >
                    <Plus /> Ajouter une catégorie de poids
                  </Button>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Pesée</CardTitle>
                <CardDescription>
                  Obligatoire pour valider une version Sanda. Les tolérances et le caractère inclusif des bornes doivent venir du
                  texte : aucune valeur n&apos;est proposée par défaut.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={state.weighIn.enabled}
                    disabled={disabled}
                    onChange={(e) => update({ weighIn: { ...state.weighIn, enabled: e.target.checked } })}
                  />
                  Les règles de pesée de ce texte sont renseignées
                </label>
                {state.weighIn.enabled ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Tolérance au-dessus du maximum (kg)" htmlFor="v-tolAbove" hint="0 s'il n'y en a pas." error={errors['config.weighIn.toleranceAboveMaxKg']}>
                      <Input
                        id="v-tolAbove"
                        inputMode="decimal"
                        value={state.weighIn.toleranceAboveMaxKg}
                        disabled={disabled}
                        onChange={(e) => update({ weighIn: { ...state.weighIn, toleranceAboveMaxKg: e.target.value } })}
                      />
                    </Field>
                    <Field label="Tolérance en dessous du minimum (kg)" htmlFor="v-tolBelow" hint="0 s'il n'y en a pas." error={errors['config.weighIn.toleranceBelowMinKg']}>
                      <Input
                        id="v-tolBelow"
                        inputMode="decimal"
                        value={state.weighIn.toleranceBelowMinKg}
                        disabled={disabled}
                        onChange={(e) => update({ weighIn: { ...state.weighIn, toleranceBelowMinKg: e.target.value } })}
                      />
                    </Field>
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={state.weighIn.minBoundInclusive}
                        disabled={disabled}
                        onChange={(e) => update({ weighIn: { ...state.weighIn, minBoundInclusive: e.target.checked } })}
                      />
                      Borne minimum incluse (poids égal au minimum accepté)
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={state.weighIn.maxBoundInclusive}
                        disabled={disabled}
                        onChange={(e) => update({ weighIn: { ...state.weighIn, maxBoundInclusive: e.target.checked } })}
                      />
                      Borne maximum incluse (poids égal au maximum accepté)
                    </label>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <SandaRulesEditor
              value={state.sanda}
              onChange={(next) => update({ sanda: next })}
              disabled={disabled}
              ageCodes={ageCodes}
              errors={Object.fromEntries(errorList.map(([k, v]) => [k, friendlyIssueMessage(v)]))}
            />
          </>
        ) : null}

        {version.discipline === 'TAOLU' ? (
          <TaoluRulesEditor
            value={state.taolu}
            onChange={(next) => update({ taolu: next })}
            disabled={disabled}
            errors={Object.fromEntries(errorList.map(([k, v]) => [k, friendlyIssueMessage(v)]))}
          />
        ) : null}
      </div>

      {confirm === 'validate' ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setConfirm(null)}
          title="Valider cette version ?"
          description="Vous confirmez que son contenu correspond au texte officiel. Une fois validée, elle n'est plus modifiable (on peut la copier en nouvelle version) et devient sélectionnable par les compétitions."
          confirmLabel="Valider la version"
          onConfirm={() => lifecycle.mutateAsync('validate')}
        />
      ) : null}
      {confirm === 'retire' ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setConfirm(null)}
          title="Retirer cette version ?"
          description="Elle ne sera plus proposée pour les nouvelles compétitions. Les compétitions qui l'utilisent la gardent, mais ne pourront plus ouvrir leurs inscriptions avec elle."
          confirmLabel="Retirer"
          destructive
          onConfirm={() => lifecycle.mutateAsync('retire')}
        />
      ) : null}
      {confirm === 'delete' ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setConfirm(null)}
          title="Supprimer ce brouillon ?"
          description="Le brouillon et son contenu seront supprimés."
          confirmLabel="Supprimer"
          destructive
          onConfirm={() => lifecycle.mutateAsync('delete')}
        />
      ) : null}
      {copying ? <CopyDialog version={version} onClose={() => setCopying(false)} /> : null}
    </>
  );
}
