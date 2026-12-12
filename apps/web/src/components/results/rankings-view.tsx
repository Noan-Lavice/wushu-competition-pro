'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { DISCIPLINE_LABELS, PERMISSIONS } from '@wcp/shared';
import type { CategoryRankingDto, CategoryRankingRowDto, CompetitionDto, Medal, Paginated } from '@wcp/types';
import { Alert, AlertDescription, AlertTitle } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { Tabs } from '@wcp/ui/tabs';
import { cn } from '@wcp/ui/utils';
import { AlertTriangle, ArrowDown, ArrowUp, Loader2, Megaphone, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ErrorAlert, Field, LoadingBlock } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { CATEGORY_SEX_LABELS } from '@/lib/labels';
import { formatScore, MEDAL_CLASSES, MEDAL_LABELS, moveItem, useCategoryRanking, useCompetitionRankings, useInvalidateTaolu, useLiveTaoluCompetition } from '@/lib/taolu';

type View = 'categorie' | 'podiums' | 'clubs' | 'athletes';

function MedalBadge({ medal }: { medal: Medal | null }) {
  if (!medal) return null;
  return <span className={cn('rounded px-1.5 py-0.5 text-xs font-bold print:border', MEDAL_CLASSES[medal])}>{MEDAL_LABELS[medal]}</span>;
}

function RankingTable({ rows, discipline, decimals, testId }: { rows: CategoryRankingRowDto[]; discipline: 'TAOLU' | 'SANDA'; decimals: number | null; testId: string }) {
  return (
    <Table data-testid={testId}>
      <TableHeader>
        <TableRow>
          <TableHead className="w-16 text-center">Rang</TableHead>
          <TableHead>Athlète</TableHead>
          <TableHead>Club</TableHead>
          {discipline === 'TAOLU' ? <TableHead className="text-right">Note</TableHead> : null}
          <TableHead>Médaille</TableHead>
          <TableHead className="hidden md:table-cell print:table-cell">Remarque</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length ? (
          rows.map((r) => (
            <TableRow key={r.registrationId} className="print-break-inside-avoid">
              <TableCell className="text-center text-lg font-bold tabular-nums">
                {r.rank ?? '—'}
                {r.tied && r.rank ? <span className="ml-1 text-xs font-normal text-muted-foreground">ex æquo</span> : null}
              </TableCell>
              <TableCell className="font-medium">
                {r.athleteName}
                {r.bibNumber ? <span className="text-xs text-muted-foreground"> · {r.bibNumber}</span> : null}
              </TableCell>
              <TableCell>{r.clubName ?? '—'}</TableCell>
              {discipline === 'TAOLU' ? <TableCell className="text-right font-semibold tabular-nums">{formatScore(r.score, decimals ?? undefined)}</TableCell> : null}
              <TableCell>
                <MedalBadge medal={r.medal} />
              </TableCell>
              <TableCell className="hidden text-xs text-muted-foreground md:table-cell print:table-cell">
                {r.note ?? (r.decidedBy ? `Départagé : ${r.decidedBy}` : '')}
                {r.unresolvedGroup !== null ? <Badge variant="warning">égalité à trancher</Badge> : null}
              </TableCell>
            </TableRow>
          ))
        ) : (
          <TableEmpty colSpan={6}>Aucun athlète classé.</TableEmpty>
        )}
      </TableBody>
    </Table>
  );
}

/** Ordre des athlètes à égalité, choisi par la direction de compétition avant publication. */
function TieDecisions({
  ranking,
  decisions,
  onChange,
}: {
  ranking: CategoryRankingDto;
  decisions: string[][];
  onChange: (next: string[][]) => void;
}) {
  const names = new Map(ranking.unresolved.flat().map((a) => [a.registrationId, a.athleteName]));
  return (
    <div className="flex flex-col gap-3 print:hidden" data-testid="tie-decisions">
      {decisions.map((group, g) => (
        <div key={g} className="rounded-md border p-3">
          <div className="mb-2 text-sm font-medium">Égalité n°{g + 1} : ordre décidé (du mieux classé au moins bien classé)</div>
          <ol className="flex flex-col gap-1">
            {group.map((id, i) => (
              <li key={id} className="flex items-center gap-2 text-sm">
                <span className="w-5 text-right tabular-nums text-muted-foreground">{i + 1}.</span>
                <span className="flex-1">{names.get(id)}</span>
                <Button size="icon" variant="ghost" aria-label={`Monter ${names.get(id)}`} disabled={i === 0} onClick={() => onChange(decisions.map((d, j) => (j === g ? moveItem(d, i, -1) : d)))}>
                  <ArrowUp />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Descendre ${names.get(id)}`}
                  disabled={i === group.length - 1}
                  onClick={() => onChange(decisions.map((d, j) => (j === g ? moveItem(d, i, 1) : d)))}
                >
                  <ArrowDown />
                </Button>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

function CategoryRanking({ competitionId, categoryId }: { competitionId: string; categoryId: string }) {
  const { can } = usePermissions();
  const canPublish = can(PERMISSIONS.RESULTS_PUBLISH, { competitionId });
  const { data: ranking, error, isLoading } = useCategoryRanking(competitionId, categoryId);
  const invalidate = useInvalidateTaolu(competitionId);
  const [decisions, setDecisions] = useState<string[][]>([]);
  const [reason, setReason] = useState('');
  const unresolvedKey = JSON.stringify(ranking?.unresolved.map((g) => g.map((a) => a.registrationId)) ?? []);
  useEffect(() => setDecisions(JSON.parse(unresolvedKey) as string[][]), [unresolvedKey]);

  const publish = useMutation({
    mutationFn: () =>
      api<CategoryRankingDto>(`/competitions/${competitionId}/categories/${categoryId}/ranking/publish`, {
        method: 'POST',
        body: { decisions, reason: reason.trim() || undefined },
      }),
    onSuccess: (result) => {
      toast.success(`Classement publié (version ${result.published?.version})`);
      setReason('');
      void invalidate();
    },
  });

  if (isLoading) return <LoadingBlock />;
  if (!ranking) return <ErrorAlert error={error ?? new Error('Classement introuvable')} />;
  const blocking = ranking.blockers.filter((b) => !b.startsWith('Égalité à trancher'));
  const canSubmit = canPublish && blocking.length === 0 && ranking.rows.some((r) => r.rank !== null);

  return (
    <div className="flex flex-col gap-4">
      <Card className="print:border-0 print:shadow-none">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            {ranking.code} — {ranking.name}
            <Badge variant="secondary">{DISCIPLINE_LABELS[ranking.discipline]}</Badge>
            <Badge variant="outline">{CATEGORY_SEX_LABELS[ranking.sex]}</Badge>
          </CardTitle>
          <CardDescription>
            {ranking.published
              ? `Classement officiel : version ${ranking.published.version}, publiée le ${formatDateTime(ranking.published.publishedAt)}${ranking.published.publishedByName ? ` par ${ranking.published.publishedByName}` : ''}.`
              : 'Classement pas encore publié.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {ranking.outdated ? (
            <Alert variant="warning" className="print:hidden" data-testid="ranking-outdated">
              <AlertTriangle className="size-4" />
              <AlertDescription>Des résultats ont changé depuis la publication : le classement publié n&apos;est plus à jour. Publiez une nouvelle version.</AlertDescription>
            </Alert>
          ) : null}
          {ranking.published ? (
            <RankingTable rows={ranking.published.rows} discipline={ranking.discipline} decimals={ranking.scoreDecimals} testId="published-ranking" />
          ) : (
            <p className="text-sm text-muted-foreground print:hidden">Le classement provisoire ci-dessous n&apos;est pas officiel.</p>
          )}
        </CardContent>
      </Card>

      <Card className="print:hidden">
        <CardHeader>
          <CardTitle className="text-base">Classement calculé (provisoire)</CardTitle>
          <CardDescription>
            Calculé à partir des résultats validés, selon les critères de départage du règlement. Il devient officiel une fois publié ; chaque
            publication crée une nouvelle version, les précédentes restent dans l&apos;historique.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {ranking.blockers.length ? (
            <Alert variant="warning" data-testid="ranking-blockers">
              <AlertTriangle className="size-4" />
              <AlertTitle>Avant de publier</AlertTitle>
              <AlertDescription>
                <ul className="list-disc pl-4">
                  {ranking.blockers.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}
          <RankingTable rows={ranking.rows} discipline={ranking.discipline} decimals={ranking.scoreDecimals} testId="computed-ranking" />
          {canPublish && decisions.length ? <TieDecisions ranking={ranking} decisions={decisions} onChange={setDecisions} /> : null}
          {canPublish ? (
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Motif ou référence de la décision (facultatif)" htmlFor="publish-reason" className="min-w-64 flex-1">
                <Input id="publish-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
              </Field>
              <Button disabled={!canSubmit || publish.isPending} onClick={() => publish.mutate()}>
                {publish.isPending ? <Loader2 className="animate-spin" /> : <Megaphone />}
                {ranking.published ? 'Publier une nouvelle version' : 'Publier le classement'}
              </Button>
            </div>
          ) : null}
          <ErrorAlert error={publish.error} />
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * Résultats d'une compétition : classement de chaque catégorie (publication
 * versionnée), podiums, médailles par club, résultats par athlète. Imprimable.
 */
export function RankingsView({
  competitionId: initialCompetition,
  categoryId: initialCategory,
  fixedCompetition = false,
}: {
  competitionId: string | null;
  categoryId: string | null;
  /** Vue intégrée à la fiche d'une compétition : pas de choix de compétition. */
  fixedCompetition?: boolean;
}) {
  const competitions = useQuery({
    queryKey: ['competitions', 'results-picker'],
    queryFn: () => api<Paginated<CompetitionDto>>('/competitions', { query: { page: 1, pageSize: 100 } }),
  });
  const [competitionId, setCompetitionId] = useState(initialCompetition ?? '');
  const [discipline, setDiscipline] = useState('');
  const [sex, setSex] = useState('');
  const [view, setView] = useState<View>('categorie');
  const [categoryId, setCategoryId] = useState(initialCategory ?? '');
  const overall = useCompetitionRankings(competitionId || null, { discipline: discipline || undefined, sex: sex || undefined });
  const competition = competitions.data?.items.find((c) => c.id === competitionId);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <Field label="Compétition" htmlFor="results-competition" className={cn('min-w-64 flex-1', fixedCompetition && 'hidden')}>
          <Select
            id="results-competition"
            value={competitionId}
            onChange={(e) => {
              setCompetitionId(e.target.value);
              setCategoryId('');
            }}
          >
            <option value="">Choisir…</option>
            {(competitions.data?.items ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Discipline" htmlFor="results-discipline">
          <Select id="results-discipline" className="w-40" value={discipline} onChange={(e) => setDiscipline(e.target.value)}>
            <option value="">Toutes</option>
            <option value="TAOLU">Taolu</option>
            <option value="SANDA">Sanda</option>
          </Select>
        </Field>
        <Field label="Sexe" htmlFor="results-sex">
          <Select id="results-sex" className="w-40" value={sex} onChange={(e) => setSex(e.target.value)}>
            <option value="">Tous</option>
            <option value="FEMALE">{CATEGORY_SEX_LABELS.FEMALE}</option>
            <option value="MALE">{CATEGORY_SEX_LABELS.MALE}</option>
            <option value="MIXED">{CATEGORY_SEX_LABELS.MIXED}</option>
          </Select>
        </Field>
        {fixedCompetition ? <div className="flex-1" /> : null}
        <Button variant="outline" onClick={() => window.print()} disabled={!competitionId}>
          <Printer /> Imprimer
        </Button>
      </div>
      <ErrorAlert error={competitions.error ?? overall.error} />
      {competitionId ? <LiveRankings competitionId={competitionId} /> : null}
      {competition ? (
        <div className="hidden print:block">
          <h1 className="text-xl font-bold">{competition.name}</h1>
          <p className="text-sm">
            {competition.city} · {competition.startDate}
            {discipline ? ` · ${DISCIPLINE_LABELS[discipline as 'TAOLU' | 'SANDA']}` : ''}
            {sex ? ` · ${CATEGORY_SEX_LABELS[sex as 'MALE' | 'FEMALE' | 'MIXED']}` : ''} · imprimé le {formatDateTime(new Date().toISOString())}
          </p>
        </div>
      ) : null}

      {!competitionId ? (
        <p className="text-sm text-muted-foreground">Choisissez une compétition.</p>
      ) : overall.isLoading ? (
        <LoadingBlock />
      ) : overall.data ? (
        <>
          <Tabs
            className="h-auto flex-wrap print:hidden"
            value={view}
            onChange={(v) => setView(v)}
            items={[
              { value: 'categorie', label: 'Par catégorie' },
              { value: 'podiums', label: 'Podiums' },
              { value: 'clubs', label: 'Médailles par club' },
              { value: 'athletes', label: 'Athlètes' },
            ]}
          />
          {view === 'categorie' ? (
            <div className="flex flex-col gap-4">
              <Field label="Catégorie" htmlFor="results-category" className="max-w-md print:hidden">
                <Select id="results-category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">Choisir…</option>
                  {overall.data.categories.map((c) => (
                    <option key={c.categoryId} value={c.categoryId}>
                      {c.code} — {c.name}
                      {c.published ? ` (publié v${c.published.version})` : ''}
                    </option>
                  ))}
                </Select>
              </Field>
              {categoryId ? <CategoryRanking key={categoryId} competitionId={competitionId} categoryId={categoryId} /> : null}
            </div>
          ) : null}

          {view === 'podiums' ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 print:grid-cols-2" data-testid="podiums">
              {overall.data.categories.filter((c) => c.published).length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun classement publié.</p>
              ) : null}
              {overall.data.categories
                .filter((c) => c.published)
                .map((c) => (
                  <Card key={c.categoryId} className="print-break-inside-avoid">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base">
                        {c.code} <span className="font-normal text-muted-foreground">— {c.name}</span>
                      </CardTitle>
                      <CardDescription>
                        {DISCIPLINE_LABELS[c.discipline]} · {CATEGORY_SEX_LABELS[c.sex]} · version {c.published!.version}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <ol className="flex flex-col gap-1 text-sm">
                        {c.podium.map((p, i) => (
                          <li key={i} className="flex items-center gap-2">
                            <span className="w-5 font-bold tabular-nums">{p.rank}</span>
                            <MedalBadge medal={p.medal} />
                            <span className="flex-1">{p.athleteName}</span>
                            <span className="text-xs text-muted-foreground">{p.clubName ?? ''}</span>
                          </li>
                        ))}
                      </ol>
                    </CardContent>
                  </Card>
                ))}
            </div>
          ) : null}

          {view === 'clubs' ? (
            <Card className="print:border-0 print:shadow-none">
              <CardHeader>
                <CardTitle className="text-base">Médailles par club</CardTitle>
                <CardDescription>
                  D&apos;après les classements publiés. Tri par médailles d&apos;or, puis d&apos;argent, puis de bronze (usage courant, à
                  confirmer pour votre compétition).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table data-testid="club-medals">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-16 text-center">Rang</TableHead>
                      <TableHead>Club</TableHead>
                      <TableHead className="text-right">Or</TableHead>
                      <TableHead className="text-right">Argent</TableHead>
                      <TableHead className="text-right">Bronze</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {overall.data.clubs.length ? (
                      overall.data.clubs.map((c) => (
                        <TableRow key={c.key}>
                          <TableCell className="text-center font-bold tabular-nums">{c.rank}</TableCell>
                          <TableCell>{c.label}</TableCell>
                          <TableCell className="text-right tabular-nums">{c.gold}</TableCell>
                          <TableCell className="text-right tabular-nums">{c.silver}</TableCell>
                          <TableCell className="text-right tabular-nums">{c.bronze}</TableCell>
                          <TableCell className="text-right font-semibold tabular-nums">{c.total}</TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableEmpty colSpan={6}>Aucune médaille dans les classements publiés.</TableEmpty>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ) : null}

          {view === 'athletes' ? (
            <Card className="print:border-0 print:shadow-none">
              <CardHeader>
                <CardTitle className="text-base">Résultats par athlète</CardTitle>
                <CardDescription>D&apos;après les classements publiés.</CardDescription>
              </CardHeader>
              <CardContent>
                <Table data-testid="athlete-results">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Athlète</TableHead>
                      <TableHead>Club</TableHead>
                      <TableHead>Résultats</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {overall.data.athletes.length ? (
                      [...overall.data.athletes]
                        .sort((a, b) => a.athleteName.localeCompare(b.athleteName, 'fr'))
                        .map((a) => (
                          <TableRow key={a.athleteId} className="print-break-inside-avoid">
                            <TableCell className="font-medium">{a.athleteName}</TableCell>
                            <TableCell>{a.clubName ?? '—'}</TableCell>
                            <TableCell className="text-sm">
                              {a.results.map((r) => (
                                <div key={r.categoryId} className="flex items-center gap-2">
                                  <span className="tabular-nums">{r.rank ? `${r.rank}e` : '—'}</span>
                                  <MedalBadge medal={r.medal} />
                                  <span>
                                    {r.categoryCode}
                                    {r.score ? ` · ${formatScore(r.score)}` : ''}
                                  </span>
                                </div>
                              ))}
                            </TableCell>
                          </TableRow>
                        ))
                    ) : (
                      <TableEmpty colSpan={3}>Aucun résultat publié.</TableEmpty>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function LiveRankings({ competitionId }: { competitionId: string }) {
  useLiveTaoluCompetition(competitionId);
  return null;
}
