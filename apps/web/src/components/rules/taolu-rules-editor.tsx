'use client';

import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Checkbox } from '@wcp/ui/checkbox';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Plus, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Field } from '@/components/common';
import {
  emptyPanelRow,
  ROUNDING_MODE_LABELS,
  TAOLU_AGGREGATION_LABELS,
  TAOLU_ENTRY_LABELS,
  TAOLU_TIE_BREAKER_LABELS,
  TAOLU_UNRESOLVED_TIE_LABELS,
  type TaoluDeductionRow,
  type TaoluFormState,
  type TaoluPanelRow,
} from '@/lib/taolu-rules-form';

function Options({ labels, placeholder = 'Choisir selon le texte…' }: { labels: Record<string, string>; placeholder?: string }) {
  return (
    <>
      <option value="">{placeholder}</option>
      {Object.entries(labels).map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </>
  );
}

function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-t pt-4 first:border-t-0 first:pt-0">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** Liste de déductions (code, libellé, valeur) : juges d'un groupe ou juge-arbitre. */
function DeductionList({
  rows,
  onChange,
  disabled,
  idPrefix,
  error,
  addLabel,
}: {
  rows: TaoluDeductionRow[];
  onChange: (rows: TaoluDeductionRow[]) => void;
  disabled: boolean;
  idPrefix: string;
  error: (path: string) => string | undefined;
  addLabel: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, i) => (
        <div key={i} className="flex flex-wrap items-end gap-2">
          <Field label="Code" htmlFor={`${idPrefix}-${i}-code`} error={error(`${i}.code`)}>
            <Input
              id={`${idPrefix}-${i}-code`}
              className="w-28"
              value={row.code}
              disabled={disabled}
              onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, code: e.target.value.toUpperCase() } : r)))}
            />
          </Field>
          <Field label="Libellé" htmlFor={`${idPrefix}-${i}-label`} error={error(`${i}.label`)}>
            <Input
              id={`${idPrefix}-${i}-label`}
              className="w-64"
              value={row.label}
              disabled={disabled}
              onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, label: e.target.value } : r)))}
            />
          </Field>
          <Field label="Valeur retirée" htmlFor={`${idPrefix}-${i}-value`} error={error(`${i}.value`)}>
            <Input
              id={`${idPrefix}-${i}-value`}
              className="w-24"
              inputMode="decimal"
              value={row.value}
              disabled={disabled}
              onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)))}
            />
          </Field>
          {!disabled ? (
            <Button size="icon" variant="ghost" aria-label={`Retirer la déduction ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
              <X />
            </Button>
          ) : null}
        </div>
      ))}
      {!disabled ? (
        <Button variant="outline" size="sm" className="self-start" onClick={() => onChange([...rows, { code: '', label: '', value: '' }])}>
          <Plus /> {addLabel}
        </Button>
      ) : null}
    </div>
  );
}

function PanelCard({
  row,
  index,
  disabled,
  onChange,
  onRemove,
  error,
}: {
  row: TaoluPanelRow;
  index: number;
  disabled: boolean;
  onChange: (patch: Partial<TaoluPanelRow>) => void;
  onRemove: () => void;
  error: (field: string) => string | undefined;
}) {
  const id = (field: string) => `taolu-panel-${index}-${field}`;
  const canDrop = row.aggregation === 'AVERAGE' || row.aggregation === 'SUM';
  return (
    <div className="rounded-lg border p-3" data-testid={`taolu-panel-${index}`}>
      <div className="mb-3 flex items-center justify-between">
        <div className="text-sm font-semibold">Groupe de juges n°{index + 1}</div>
        {!disabled ? (
          <Button size="icon" variant="ghost" aria-label={`Retirer le groupe ${index + 1}`} onClick={onRemove}>
            <X />
          </Button>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Code du groupe" htmlFor={id('code')} error={error('code')} hint="Ex. A, B, C ou J pour un jury unique.">
          <Input id={id('code')} value={row.code} disabled={disabled} onChange={(e) => onChange({ code: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="Libellé" htmlFor={id('label')} error={error('label')}>
          <Input id={id('label')} value={row.label} disabled={disabled} onChange={(e) => onChange({ label: e.target.value })} />
        </Field>
        <Field label="Nombre de juges" htmlFor={id('judgesCount')} error={error('judgesCount')}>
          <Input id={id('judgesCount')} type="number" min={1} max={15} value={row.judgesCount} disabled={disabled} onChange={(e) => onChange({ judgesCount: e.target.value })} />
        </Field>
        <Field label="Coefficient dans la note finale" htmlFor={id('weight')} error={error('weight')} hint="1 si la note compte telle quelle.">
          <Input id={id('weight')} inputMode="decimal" value={row.weight} disabled={disabled} onChange={(e) => onChange({ weight: e.target.value })} />
        </Field>
        <Field label="Saisie des juges" htmlFor={id('entry')} error={error('entry')} className="sm:col-span-2">
          <Select id={id('entry')} value={row.entry} disabled={disabled} onChange={(e) => onChange({ entry: e.target.value })}>
            <Options labels={TAOLU_ENTRY_LABELS} />
          </Select>
        </Field>
        <Field
          label={row.entry === 'DEDUCTIONS' ? 'Note plancher' : 'Note minimale'}
          htmlFor={id('minScore')}
          error={error('minScore')}
        >
          <Input id={id('minScore')} inputMode="decimal" value={row.minScore} disabled={disabled} onChange={(e) => onChange({ minScore: e.target.value })} />
        </Field>
        <Field
          label={row.entry === 'DEDUCTIONS' ? 'Note de départ (maximale)' : 'Note maximale'}
          htmlFor={id('maxScore')}
          error={error('maxScore')}
        >
          <Input id={id('maxScore')} inputMode="decimal" value={row.maxScore} disabled={disabled} onChange={(e) => onChange({ maxScore: e.target.value })} />
        </Field>
        <Field label="Pas de saisie" htmlFor={id('step')} error={error('step')} hint="Ex. 0,01 : une note doit en être un multiple.">
          <Input id={id('step')} inputMode="decimal" value={row.step} disabled={disabled} onChange={(e) => onChange({ step: e.target.value })} />
        </Field>
        <Field label="Calcul de la note du groupe" htmlFor={id('aggregation')} error={error('aggregation')} className="sm:col-span-2 lg:col-span-3">
          <Select id={id('aggregation')} value={row.aggregation} disabled={disabled} onChange={(e) => onChange({ aggregation: e.target.value })}>
            <Options labels={TAOLU_AGGREGATION_LABELS} />
          </Select>
        </Field>
        {canDrop ? (
          <>
            <Field label="Notes hautes exclues" htmlFor={id('dropHighest')} error={error('dropHighest')} hint="0 si aucune.">
              <Input id={id('dropHighest')} type="number" min={0} max={5} value={row.dropHighest} disabled={disabled} onChange={(e) => onChange({ dropHighest: e.target.value })} />
            </Field>
            <Field label="Notes basses exclues" htmlFor={id('dropLowest')} error={error('dropLowest')} hint="0 si aucune.">
              <Input id={id('dropLowest')} type="number" min={0} max={5} value={row.dropLowest} disabled={disabled} onChange={(e) => onChange({ dropLowest: e.target.value })} />
            </Field>
          </>
        ) : null}
        {row.aggregation === 'AGREEMENT' ? (
          <Field label="Juges qui doivent relever la même déduction" htmlFor={id('agreementMin')} error={error('agreementMin')}>
            <Input id={id('agreementMin')} type="number" min={1} max={15} value={row.agreementMin} disabled={disabled} onChange={(e) => onChange({ agreementMin: e.target.value })} />
          </Field>
        ) : null}
        <Field label="Arrondi : décimales" htmlFor={id('roundingDecimals')} error={error('rounding.decimals')}>
          <Input id={id('roundingDecimals')} type="number" min={0} max={3} value={row.roundingDecimals} disabled={disabled} onChange={(e) => onChange({ roundingDecimals: e.target.value })} />
        </Field>
        <Field label="Arrondi : méthode" htmlFor={id('roundingMode')} error={error('rounding.mode')} className="sm:col-span-2">
          <Select id={id('roundingMode')} value={row.roundingMode} disabled={disabled} onChange={(e) => onChange({ roundingMode: e.target.value })}>
            <Options labels={ROUNDING_MODE_LABELS} />
          </Select>
        </Field>
      </div>

      {row.entry === 'COMPONENTS' ? (
        <div className="mt-4 flex flex-col gap-2">
          <div className="text-sm font-medium">Composantes notées par chaque juge</div>
          {error('components') ? <p className="text-xs text-destructive">{error('components')}</p> : null}
          {row.components.map((c, i) => (
            <div key={i} className="flex flex-wrap items-end gap-2">
              {(['code', 'label', 'minScore', 'maxScore'] as const).map((field) => (
                <Field
                  key={field}
                  label={field === 'code' ? 'Code' : field === 'label' ? 'Libellé' : field === 'minScore' ? 'Minimum' : 'Maximum'}
                  htmlFor={id(`c${i}-${field}`)}
                  error={error(`components.${i}.${field}`)}
                >
                  <Input
                    id={id(`c${i}-${field}`)}
                    className={field === 'label' ? 'w-56' : 'w-24'}
                    inputMode={field === 'minScore' || field === 'maxScore' ? 'decimal' : undefined}
                    value={c[field]}
                    disabled={disabled}
                    onChange={(e) =>
                      onChange({
                        components: row.components.map((r, j) => (j === i ? { ...r, [field]: field === 'code' ? e.target.value.toUpperCase() : e.target.value } : r)),
                      })
                    }
                  />
                </Field>
              ))}
              {!disabled ? (
                <Button size="icon" variant="ghost" aria-label={`Retirer la composante ${i + 1}`} onClick={() => onChange({ components: row.components.filter((_, j) => j !== i) })}>
                  <X />
                </Button>
              ) : null}
            </div>
          ))}
          {!disabled ? (
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => onChange({ components: [...row.components, { code: '', label: '', minScore: '', maxScore: '' }] })}
            >
              <Plus /> Ajouter une composante
            </Button>
          ) : null}
        </div>
      ) : null}

      {row.entry === 'DEDUCTIONS' ? (
        <div className="mt-4 flex flex-col gap-2">
          <div className="text-sm font-medium">Déductions que les juges du groupe peuvent relever</div>
          {error('deductionTypes') ? <p className="text-xs text-destructive">{error('deductionTypes')}</p> : null}
          <DeductionList
            rows={row.deductionTypes}
            onChange={(rows) => onChange({ deductionTypes: rows })}
            disabled={disabled}
            idPrefix={id('ded')}
            error={(path) => error(`deductionTypes.${path}`)}
            addLabel="Ajouter une déduction"
          />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Règles de notation Taolu : groupes de juges, calcul de chaque groupe,
 * déductions du juge-arbitre, note finale et départage. Aucune valeur
 * pré-remplie : la structure du jury dépend du règlement choisi.
 */
export function TaoluRulesEditor({
  value,
  onChange,
  disabled,
  errors,
}: {
  value: TaoluFormState;
  onChange: (next: TaoluFormState) => void;
  disabled: boolean;
  errors: Record<string, string>;
}) {
  const set = (patch: Partial<TaoluFormState>) => onChange({ ...value, ...patch });
  const err = (path: string) => errors[`config.taolu.${path}`];
  const panelCodes = value.panels.map((p) => p.code).filter(Boolean);

  return (
    <Card data-testid="taolu-rules">
      <CardHeader>
        <CardTitle>Règles de notation</CardTitle>
        <CardDescription>
          Jury, calcul des notes, déductions et départage. Obligatoires pour valider une version Taolu. Les règlements ne
          suivent pas tous la même structure : décrivez les groupes de juges du texte choisi (A, B, C… ou un jury unique).
          Rien n&apos;est pré-rempli ; ce qui n&apos;est pas dans le texte va dans les points à valider.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={value.enabled} disabled={disabled} onChange={(e) => set({ enabled: e.target.checked })} />
          Les règles de notation de ce texte sont renseignées
        </label>
        {value.enabled ? (
          <>
            <Section
              title="Groupes de juges"
              description="Chaque groupe a ses juges, sa façon de saisir, son calcul et son arrondi. La note finale est la somme des notes de groupe multipliées par leur coefficient, moins les déductions du juge-arbitre."
            >
              {err('panels') ? <p className="text-xs text-destructive">{err('panels')}</p> : null}
              {value.panels.map((row, i) => (
                <PanelCard
                  key={i}
                  row={row}
                  index={i}
                  disabled={disabled}
                  onChange={(patch) => set({ panels: value.panels.map((r, j) => (j === i ? { ...r, ...patch } : r)) })}
                  onRemove={() => set({ panels: value.panels.filter((_, j) => j !== i) })}
                  error={(field) => err(`panels.${i}.${field}`)}
                />
              ))}
              {!disabled ? (
                <Button variant="outline" size="sm" className="self-start" onClick={() => set({ panels: [...value.panels, emptyPanelRow()] })}>
                  <Plus /> Ajouter un groupe de juges
                </Button>
              ) : null}
            </Section>

            <Section title="Juge-arbitre" description="Déductions retirées de la note finale (temps, tenue, …).">
              <Field label="Juge-arbitre obligatoire pour commencer un passage" htmlFor="taolu-headRequired" error={err('headJudge.required')}>
                <Select id="taolu-headRequired" className="sm:w-80" value={value.headJudgeRequired} disabled={disabled} onChange={(e) => set({ headJudgeRequired: e.target.value })}>
                  <option value="">Choisir selon le texte…</option>
                  <option value="true">Oui</option>
                  <option value="false">Non</option>
                </Select>
              </Field>
              <DeductionList
                rows={value.headDeductionTypes}
                onChange={(rows) => set({ headDeductionTypes: rows })}
                disabled={disabled}
                idPrefix="taolu-head"
                error={(path) => err(`headDeductionTypes.${path}`)}
                addLabel="Ajouter une déduction du juge-arbitre"
              />
            </Section>

            <Section title="Note finale">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Arrondi : décimales" htmlFor="taolu-finalDecimals" error={err('final.rounding.decimals')}>
                  <Input id="taolu-finalDecimals" type="number" min={0} max={3} value={value.finalDecimals} disabled={disabled} onChange={(e) => set({ finalDecimals: e.target.value })} />
                </Field>
                <Field label="Arrondi : méthode" htmlFor="taolu-finalMode" error={err('final.rounding.mode')}>
                  <Select id="taolu-finalMode" value={value.finalMode} disabled={disabled} onChange={(e) => set({ finalMode: e.target.value })}>
                    <Options labels={ROUNDING_MODE_LABELS} />
                  </Select>
                </Field>
                <Field label="Note finale minimale" htmlFor="taolu-finalMinimum" error={err('final.minimum')} hint="Vide : pas de plancher.">
                  <Input id="taolu-finalMinimum" inputMode="decimal" value={value.finalMinimum} disabled={disabled} onChange={(e) => set({ finalMinimum: e.target.value })} />
                </Field>
              </div>
            </Section>

            <Section title="Égalités" description="Critères appliqués dans l'ordre quand deux athlètes ont la même note finale.">
              <ol className="flex flex-col gap-2">
                {value.tieBreakers.map((row, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2">
                    <span className="w-5 text-right text-xs text-muted-foreground tabular-nums">{i + 1}.</span>
                    <Select
                      aria-label={`Critère de départage ${i + 1}`}
                      className="w-80"
                      value={row.type}
                      disabled={disabled}
                      onChange={(e) => set({ tieBreakers: value.tieBreakers.map((r, j) => (j === i ? { ...r, type: e.target.value } : r)) })}
                    >
                      <Options labels={TAOLU_TIE_BREAKER_LABELS} placeholder="Critère…" />
                    </Select>
                    {row.type && row.type !== 'FEWER_HEAD_DEDUCTIONS' ? (
                      <Select
                        aria-label={`Critère de départage ${i + 1} — groupe`}
                        className="w-32"
                        value={row.panelCode}
                        disabled={disabled}
                        onChange={(e) => set({ tieBreakers: value.tieBreakers.map((r, j) => (j === i ? { ...r, panelCode: e.target.value } : r)) })}
                      >
                        <option value="">Groupe…</option>
                        {panelCodes.map((code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))}
                      </Select>
                    ) : null}
                    {err(`ranking.tieBreakers.${i}.panelCode`) ? <span className="text-xs text-destructive">{err(`ranking.tieBreakers.${i}.panelCode`)}</span> : null}
                    {!disabled ? (
                      <Button size="icon" variant="ghost" aria-label={`Retirer le critère ${i + 1}`} onClick={() => set({ tieBreakers: value.tieBreakers.filter((_, j) => j !== i) })}>
                        <X />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ol>
              {!disabled ? (
                <Button variant="outline" size="sm" className="self-start" onClick={() => set({ tieBreakers: [...value.tieBreakers, { type: '', panelCode: '' }] })}>
                  <Plus /> Ajouter un critère
                </Button>
              ) : null}
              <Field label="Égalité qui subsiste après tous les critères" htmlFor="taolu-unresolved" error={err('ranking.unresolvedTie')}>
                <Select id="taolu-unresolved" className="sm:w-80" value={value.unresolvedTie} disabled={disabled} onChange={(e) => set({ unresolvedTie: e.target.value })}>
                  <Options labels={TAOLU_UNRESOLVED_TIE_LABELS} />
                </Select>
              </Field>
            </Section>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
