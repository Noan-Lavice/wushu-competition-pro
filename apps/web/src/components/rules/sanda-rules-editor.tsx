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
  emptyEventRow,
  SANDA_BENEFICIARY_LABELS,
  SANDA_ENTERED_BY_LABELS,
  SANDA_EVENT_KIND_LABELS,
  SANDA_JUDGING_MODE_LABELS,
  SANDA_LIMIT_OUTCOME_LABELS,
  SANDA_LIMIT_PER_LABELS,
  SANDA_THIRD_PLACE_LABELS,
  SANDA_TIE_BREAKER_LABELS,
  SANDA_UNIT_LABELS,
  SANDA_VOTE_RULE_LABELS,
  type SandaEventRow,
  type SandaFormState,
  type SandaTieBreakerRow,
} from '@/lib/sanda-rules-form';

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

function TieBreakers({
  title,
  rows,
  eventCodes,
  disabled,
  onChange,
  idPrefix,
}: {
  title: string;
  rows: SandaTieBreakerRow[];
  eventCodes: string[];
  disabled: boolean;
  onChange: (rows: SandaTieBreakerRow[]) => void;
  idPrefix: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="text-sm font-medium">{title}</div>
      {rows.length === 0 ? <p className="text-xs text-muted-foreground">Aucun critère.</p> : null}
      <ol className="flex flex-col gap-2">
        {rows.map((row, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2">
            <span className="w-5 text-right text-xs text-muted-foreground tabular-nums">{i + 1}.</span>
            <Select
              aria-label={`${title} ${i + 1}`}
              className="w-64"
              value={row.type}
              disabled={disabled}
              onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, type: e.target.value } : r)))}
            >
              <Options labels={SANDA_TIE_BREAKER_LABELS} placeholder="Critère…" />
            </Select>
            {row.type === 'FEWER_EVENTS' || row.type === 'MORE_EVENTS' ? (
              <Select
                aria-label={`${title} ${i + 1} — événement`}
                id={`${idPrefix}-${i}-event`}
                className="w-48"
                value={row.eventCode}
                disabled={disabled}
                onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, eventCode: e.target.value } : r)))}
              >
                <option value="">Événement…</option>
                {eventCodes.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </Select>
            ) : null}
            {!disabled ? (
              <Button size="icon" variant="ghost" aria-label={`Retirer le critère ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
                <X />
              </Button>
            ) : null}
          </li>
        ))}
      </ol>
      {!disabled ? (
        <Button variant="outline" size="sm" className="self-start" onClick={() => onChange([...rows, { type: '', eventCode: '' }])}>
          <Plus /> Ajouter un critère
        </Button>
      ) : null}
    </div>
  );
}

function EventTypeCard({
  row,
  index,
  disabled,
  tableMode,
  onChange,
  onRemove,
  error,
}: {
  row: SandaEventRow;
  index: number;
  disabled: boolean;
  tableMode: boolean;
  onChange: (patch: Partial<SandaEventRow>) => void;
  onRemove: () => void;
  error: (field: string) => string | undefined;
}) {
  const id = (field: string) => `sanda-ev-${index}-${field}`;
  return (
    <div className="rounded-lg border p-3" data-testid={`sanda-event-${index}`}>
      <div className="mb-3 flex items-center justify-between">
        <div className="text-sm font-semibold">Événement n°{index + 1}</div>
        {!disabled ? (
          <Button size="icon" variant="ghost" aria-label={`Retirer l'événement ${index + 1}`} onClick={onRemove}>
            <X />
          </Button>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Code" htmlFor={id('code')} error={error('code')}>
          <Input id={id('code')} value={row.code} disabled={disabled} onChange={(e) => onChange({ code: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="Libellé (affiché sur les boutons)" htmlFor={id('label')} error={error('label')}>
          <Input id={id('label')} value={row.label} disabled={disabled} onChange={(e) => onChange({ label: e.target.value })} />
        </Field>
        <Field label="Nature" htmlFor={id('kind')} error={error('kind')}>
          <Select id={id('kind')} value={row.kind} disabled={disabled} onChange={(e) => onChange({ kind: e.target.value })}>
            <Options labels={SANDA_EVENT_KIND_LABELS} />
          </Select>
        </Field>
        <Field label="Saisi par" htmlFor={id('enteredBy')} error={error('enteredBy')} hint={tableMode ? 'Feuille unique : arbitre / table.' : undefined}>
          <Select id={id('enteredBy')} value={row.enteredBy} disabled={disabled} onChange={(e) => onChange({ enteredBy: e.target.value })}>
            <Options labels={SANDA_ENTERED_BY_LABELS} />
          </Select>
        </Field>
        <Field label="Points" htmlFor={id('points')} error={error('points')} hint="0 si l'événement ne rapporte rien.">
          <Input id={id('points')} type="number" min={0} value={row.points} disabled={disabled} onChange={(e) => onChange({ points: e.target.value })} />
        </Field>
        <Field label="Points attribués" htmlFor={id('beneficiary')} error={error('beneficiary')}>
          <Select id={id('beneficiary')} value={row.beneficiary} disabled={disabled} onChange={(e) => onChange({ beneficiary: e.target.value })}>
            <Options labels={SANDA_BENEFICIARY_LABELS} />
          </Select>
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm sm:col-span-2">
          <Checkbox checked={row.requiresValidation} disabled={disabled} onChange={(e) => onChange({ requiresValidation: e.target.checked })} />
          Compte seulement après validation par l&apos;arbitre central
        </label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-4">
          <Checkbox checked={row.limitEnabled} disabled={disabled} onChange={(e) => onChange({ limitEnabled: e.target.checked })} />
          Une accumulation de cet événement fait perdre le combat
        </label>
        {row.limitEnabled ? (
          <>
            <Field label="À partir de (nombre)" htmlFor={id('atCount')} error={error('limit.atCount')}>
              <Input id={id('atCount')} type="number" min={1} value={row.limitAtCount} disabled={disabled} onChange={(e) => onChange({ limitAtCount: e.target.value })} />
            </Field>
            <Field label="Compté" htmlFor={id('per')} error={error('limit.per')}>
              <Select id={id('per')} value={row.limitPer} disabled={disabled} onChange={(e) => onChange({ limitPer: e.target.value })}>
                <Options labels={SANDA_LIMIT_PER_LABELS} />
              </Select>
            </Field>
            <Field label="Conséquence" htmlFor={id('outcome')} error={error('limit.outcome')}>
              <Select id={id('outcome')} value={row.limitOutcome} disabled={disabled} onChange={(e) => onChange({ limitOutcome: e.target.value })}>
                <Options labels={SANDA_LIMIT_OUTCOME_LABELS} />
              </Select>
            </Field>
          </>
        ) : null}
      </div>
    </div>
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

/**
 * Règles de combat Sanda : durées, jugement, événements, décision, 3e place.
 * Aucune valeur pré-remplie : tout vient du texte officiel choisi.
 */
export function SandaRulesEditor({
  value,
  onChange,
  disabled,
  ageCodes,
  errors,
}: {
  value: SandaFormState;
  onChange: (next: SandaFormState) => void;
  disabled: boolean;
  ageCodes: string[];
  errors: Record<string, string>;
}) {
  const set = (patch: Partial<SandaFormState>) => onChange({ ...value, ...patch });
  const err = (path: string) => errors[`config.sanda.${path}`];
  const eventCodes = value.eventTypes.map((e) => e.code).filter(Boolean);
  const tableMode = value.judgingMode === 'TABLE';

  return (
    <Card data-testid="sanda-rules">
      <CardHeader>
        <CardTitle>Règles de combat</CardTitle>
        <CardDescription>
          Durées, jugement, événements comptés et décision. Obligatoires pour valider une version Sanda. Rien n&apos;est
          pré-rempli : reportez les valeurs du texte officiel ; ce qui n&apos;y figure pas va dans les points à valider.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={value.enabled} disabled={disabled} onChange={(e) => set({ enabled: e.target.checked })} />
          Les règles de combat de ce texte sont renseignées
        </label>
        {value.enabled ? (
          <>
            <Section title="Durées" description="En secondes. Les catégories d'âge peuvent avoir leurs propres durées.">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Nombre de rounds" htmlFor="sanda-roundsCount" error={err('timing.roundsCount')}>
                  <Input id="sanda-roundsCount" type="number" min={1} value={value.roundsCount} disabled={disabled} onChange={(e) => set({ roundsCount: e.target.value })} />
                </Field>
                <Field label="Durée d'un round (s)" htmlFor="sanda-roundDuration" error={err('timing.roundDurationSec')}>
                  <Input id="sanda-roundDuration" type="number" min={5} value={value.roundDurationSec} disabled={disabled} onChange={(e) => set({ roundDurationSec: e.target.value })} />
                </Field>
                <Field label="Repos entre rounds (s)" htmlFor="sanda-restDuration" error={err('timing.restDurationSec')}>
                  <Input id="sanda-restDuration" type="number" min={0} value={value.restDurationSec} disabled={disabled} onChange={(e) => set({ restDurationSec: e.target.value })} />
                </Field>
              </div>
              {value.overrides.map((o, i) => (
                <div key={i} className="flex flex-wrap items-end gap-2 rounded-md bg-muted/40 p-2">
                  <Field label="Catégorie d'âge" htmlFor={`sanda-ov-${i}-age`} error={err(`timingOverrides.${i}.ageCategoryCode`)}>
                    <Select
                      id={`sanda-ov-${i}-age`}
                      className="w-32"
                      value={o.ageCategoryCode}
                      disabled={disabled}
                      onChange={(e) => set({ overrides: value.overrides.map((r, j) => (j === i ? { ...r, ageCategoryCode: e.target.value } : r)) })}
                    >
                      <option value="">Choisir…</option>
                      {ageCodes.map((code) => (
                        <option key={code} value={code}>
                          {code}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {(['roundsCount', 'roundDurationSec', 'restDurationSec'] as const).map((field) => (
                    <Field
                      key={field}
                      label={field === 'roundsCount' ? 'Rounds' : field === 'roundDurationSec' ? 'Round (s)' : 'Repos (s)'}
                      htmlFor={`sanda-ov-${i}-${field}`}
                      error={err(`timingOverrides.${i}.${field}`)}
                    >
                      <Input
                        id={`sanda-ov-${i}-${field}`}
                        className="w-24"
                        type="number"
                        placeholder="général"
                        value={o[field]}
                        disabled={disabled}
                        onChange={(e) => set({ overrides: value.overrides.map((r, j) => (j === i ? { ...r, [field]: e.target.value } : r)) })}
                      />
                    </Field>
                  ))}
                  {!disabled ? (
                    <Button size="icon" variant="ghost" aria-label={`Retirer les durées par âge ${i + 1}`} onClick={() => set({ overrides: value.overrides.filter((_, j) => j !== i) })}>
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
                  onClick={() => set({ overrides: [...value.overrides, { ageCategoryCode: '', roundsCount: '', roundDurationSec: '', restDurationSec: '' }] })}
                >
                  <Plus /> Durées propres à une catégorie d&apos;âge
                </Button>
              ) : null}
            </Section>

            <Section title="Jugement">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Feuilles de jugement" htmlFor="sanda-judgingMode" error={err('judging.mode')}>
                  <Select id="sanda-judgingMode" value={value.judgingMode} disabled={disabled} onChange={(e) => set({ judgingMode: e.target.value })}>
                    <Options labels={SANDA_JUDGING_MODE_LABELS} />
                  </Select>
                </Field>
                {value.judgingMode === 'JUDGES' ? (
                  <Field label="Nombre de juges de côté" htmlFor="sanda-judgesCount" error={err('judging.judgesCount')}>
                    <Input id="sanda-judgesCount" type="number" min={1} max={9} value={value.judgesCount} disabled={disabled} onChange={(e) => set({ judgesCount: e.target.value })} />
                  </Field>
                ) : null}
              </div>
            </Section>

            <Section
              title="Événements"
              description="Ce que l'arbitre, la table ou les juges saisissent pendant le combat. Les événements des juges ne comptent que sur la feuille du juge qui les saisit ; ceux de l'arbitre comptent sur toutes les feuilles."
            >
              {value.eventTypes.map((row, i) => (
                <EventTypeCard
                  key={i}
                  row={row}
                  index={i}
                  disabled={disabled}
                  tableMode={tableMode}
                  onChange={(patch) => set({ eventTypes: value.eventTypes.map((r, j) => (j === i ? { ...r, ...patch } : r)) })}
                  onRemove={() => set({ eventTypes: value.eventTypes.filter((_, j) => j !== i) })}
                  error={(field) => err(`eventTypes.${i}.${field}`)}
                />
              ))}
              {!disabled ? (
                <Button variant="outline" size="sm" className="self-start" onClick={() => set({ eventTypes: [...value.eventTypes, emptyEventRow()] })}>
                  <Plus /> Ajouter un type d&apos;événement
                </Button>
              ) : null}
            </Section>

            <Section title="Décision" description="Comment le vainqueur est désigné à partir des feuilles. Les critères de départage sont appliqués dans l'ordre.">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Le combat se gagne" htmlFor="sanda-unit" error={err('decision.unit')}>
                  <Select id="sanda-unit" value={value.unit} disabled={disabled} onChange={(e) => set({ unit: e.target.value })}>
                    <Options labels={SANDA_UNIT_LABELS} />
                  </Select>
                </Field>
                <Field label="Règle de vote des feuilles" htmlFor="sanda-voteRule" error={err('decision.voteRule')}>
                  <Select id="sanda-voteRule" value={value.voteRule} disabled={disabled} onChange={(e) => set({ voteRule: e.target.value })}>
                    <Options labels={SANDA_VOTE_RULE_LABELS} />
                  </Select>
                </Field>
                {value.unit !== 'MATCH' ? (
                  <Field label="Rounds gagnés pour la victoire" htmlFor="sanda-roundsToWin" error={err('decision.roundsToWin')} hint="Vide : tous les rounds sont disputés.">
                    <Input id="sanda-roundsToWin" type="number" min={1} value={value.roundsToWin} disabled={disabled} onChange={(e) => set({ roundsToWin: e.target.value })} />
                  </Field>
                ) : null}
                <Field label="Rounds supplémentaires possibles" htmlFor="sanda-extraRounds" error={err('decision.extraRounds')} hint="0 s'il n'y en a pas.">
                  <Input id="sanda-extraRounds" type="number" min={0} value={value.extraRounds} disabled={disabled} onChange={(e) => set({ extraRounds: e.target.value })} />
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={value.extraRoundBeforeTieBreakers}
                  disabled={disabled}
                  onChange={(e) => set({ extraRoundBeforeTieBreakers: e.target.checked })}
                />
                En cas d&apos;égalité, le round supplémentaire passe avant les critères de départage du combat
              </label>
              <div className="grid gap-4 lg:grid-cols-2">
                {value.unit !== 'MATCH' ? (
                  <TieBreakers
                    title="Départage d'un round nul (sur chaque feuille)"
                    idPrefix="sanda-rtb"
                    rows={value.roundTieBreakers}
                    eventCodes={eventCodes}
                    disabled={disabled}
                    onChange={(rows) => set({ roundTieBreakers: rows })}
                  />
                ) : null}
                <TieBreakers
                  title="Départage du combat"
                  idPrefix="sanda-mtb"
                  rows={value.matchTieBreakers}
                  eventCodes={eventCodes}
                  disabled={disabled}
                  onChange={(rows) => set({ matchTieBreakers: rows })}
                />
              </div>
            </Section>

            <Section title="Tableaux">
              <Field label="Troisième place (élimination directe)" htmlFor="sanda-thirdPlace" error={err('bracket.thirdPlace')}>
                <Select id="sanda-thirdPlace" className="sm:w-80" value={value.thirdPlace} disabled={disabled} onChange={(e) => set({ thirdPlace: e.target.value })}>
                  <Options labels={SANDA_THIRD_PLACE_LABELS} />
                </Select>
              </Field>
            </Section>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
