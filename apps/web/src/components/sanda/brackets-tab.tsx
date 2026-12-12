'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { PERMISSIONS, WIN_METHOD_LABELS, MATCH_STATUS_LABELS } from '@wcp/shared';
import type { BracketDto, CompetitionDto, MatchSummaryDto, Paginated, RegistrationDto, SandaCategoryOverviewDto } from '@wcp/types';
import { Alert, AlertDescription, AlertTitle } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Checkbox } from '@wcp/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { cn } from '@wcp/ui/utils';
import { AlertTriangle, ArrowLeft, ArrowLeftRight, Dices, Loader2, Medal, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorAlert, Field, LoadingBlock } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { BRACKET_FORMAT_LABELS } from '@/lib/labels';
import { BRACKET_STATUS_LABELS, MATCH_STATUS_VARIANTS, athleteLabel, useBracket, useInvalidateSanda, useLiveCompetition, useSandaOverview } from '@/lib/sanda';
import { matchSheetHref } from '@/lib/routes';

type Format = 'SINGLE_ELIMINATION' | 'ROUND_ROBIN';

function GenerateDialog({
  competition,
  category,
  bracket,
  onClose,
  onDone,
}: {
  competition: CompetitionDto;
  category: SandaCategoryOverviewDto;
  bracket: BracketDto | null;
  onClose: () => void;
  onDone: (bracket: BracketDto) => void;
}) {
  const [format, setFormat] = useState<Format>(bracket?.format === 'ROUND_ROBIN' ? 'ROUND_ROBIN' : 'SINGLE_ELIMINATION');
  const [separateClubs, setSeparateClubs] = useState(bracket?.config.separateClubs ?? true);
  const [requireWeighIn, setRequireWeighIn] = useState(bracket?.config.requireWeighIn ?? true);
  const [seeds, setSeeds] = useState<Record<string, string>>(() =>
    Object.fromEntries((bracket?.entries ?? []).filter((e) => e.seed && e.registrationId).map((e) => [e.registrationId!, String(e.seed)])),
  );
  const [drawSeed, setDrawSeed] = useState('');

  const registrations = useQuery({
    queryKey: ['competitions', competition.id, 'registrations', 'bracket', category.categoryId],
    queryFn: () =>
      api<Paginated<RegistrationDto>>(`/competitions/${competition.id}/registrations`, {
        query: { categoryId: category.categoryId, status: 'VALIDATED', pageSize: 200 },
      }),
  });
  const eligible = (registrations.data?.items ?? []).filter((r) => !requireWeighIn || r.weighInStatus === 'PASSED');

  const mutation = useMutation({
    mutationFn: () =>
      api<BracketDto>(`/competitions/${competition.id}/brackets`, {
        method: 'POST',
        body: {
          categoryId: category.categoryId,
          format,
          separateClubs,
          requireWeighIn,
          seeds:
            format === 'SINGLE_ELIMINATION'
              ? Object.entries(seeds)
                  .filter(([id, value]) => value.trim() !== '' && eligible.some((r) => r.id === id))
                  .map(([registrationId, value]) => ({ registrationId, seed: Number(value) }))
              : [],
          ...(drawSeed.trim() ? { drawSeed: drawSeed.trim() } : {}),
        },
      }),
    onSuccess: (result) => {
      toast.success(bracket ? 'Nouveau tirage effectué' : 'Tableau généré');
      onDone(result);
    },
  });

  return (
    <Dialog open onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {bracket ? 'Refaire le tirage' : 'Générer le tableau'} — {category.code} {category.name}
          </DialogTitle>
          <DialogDescription>
            Tirage au sort reproductible : la graine utilisée est enregistrée et permet de rejouer exactement le même tirage.
            {bracket ? ' Le tableau actuel et ses combats (aucun n’a commencé) seront remplacés.' : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Format" htmlFor="bracket-format">
            <Select id="bracket-format" value={format} onChange={(e) => setFormat(e.target.value as Format)}>
              <option value="SINGLE_ELIMINATION">{BRACKET_FORMAT_LABELS.SINGLE_ELIMINATION}</option>
              <option value="ROUND_ROBIN">{BRACKET_FORMAT_LABELS.ROUND_ROBIN}</option>
            </Select>
          </Field>
          <Field label="Graine (facultatif)" htmlFor="bracket-seed" hint="Pour rejouer un tirage déjà effectué. Vide : tirée au hasard.">
            <Input id="bracket-seed" value={drawSeed} onChange={(e) => setDrawSeed(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={requireWeighIn} onChange={(e) => setRequireWeighIn(e.target.checked)} />
            Seulement les athlètes à la pesée conforme
          </label>
          {format === 'SINGLE_ELIMINATION' ? (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={separateClubs} onChange={(e) => setSeparateClubs(e.target.checked)} />
              Éviter deux athlètes du même club au premier tour
            </label>
          ) : null}
        </div>
        <div className="max-h-72 overflow-y-auto rounded-md border">
          {registrations.isLoading ? (
            <LoadingBlock />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Athlète retenu ({eligible.length})</TableHead>
                  <TableHead>Club</TableHead>
                  {format === 'SINGLE_ELIMINATION' ? <TableHead className="w-32">Tête de série</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {eligible.length ? (
                  eligible.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>{r.athleteName}</TableCell>
                      <TableCell className="text-muted-foreground">{r.clubName ?? '—'}</TableCell>
                      {format === 'SINGLE_ELIMINATION' ? (
                        <TableCell>
                          <Input
                            aria-label={`Tête de série de ${r.athleteName}`}
                            type="number"
                            min={1}
                            className="h-8 w-20"
                            value={seeds[r.id] ?? ''}
                            onChange={(e) => setSeeds((s) => ({ ...s, [r.id]: e.target.value }))}
                          />
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))
                ) : (
                  <TableEmpty colSpan={3}>Aucun athlète retenu : inscriptions validées {requireWeighIn ? 'et pesées conformes ' : ''}requises.</TableEmpty>
                )}
              </TableBody>
            </Table>
          )}
        </div>
        {format === 'SINGLE_ELIMINATION' ? (
          <p className="text-xs text-muted-foreground">
            Têtes de série numérotées 1, 2, 3… sans trou. Elles sont placées aux positions standard (1 et 2 aux deux extrémités) et
            les exemptions de premier tour leur reviennent en priorité.
          </p>
        ) : null}
        <ErrorAlert error={mutation.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Annuler
          </Button>
          <Button onClick={() => mutation.mutate()} disabled={mutation.isPending || eligible.length < 2}>
            {mutation.isPending ? <Loader2 className="animate-spin" /> : <Dices />}
            {bracket ? 'Refaire le tirage' : 'Tirer au sort'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SwapDialog({ competition, bracket, onClose }: { competition: CompetitionDto; bracket: BracketDto; onClose: () => void }) {
  const invalidate = useInvalidateSanda(competition.id);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const positions = [...bracket.entries].sort((x, y) => x.position - y.position);
  const label = (p: (typeof positions)[number]) =>
    `${p.position}. ${p.isBye ? 'Exempt' : (p.athleteName ?? '—')}${p.seed ? ` (TS ${p.seed})` : ''}`;
  const mutation = useMutation({
    mutationFn: () =>
      api(`/competitions/${competition.id}/brackets/${bracket.id}/swap`, {
        method: 'POST',
        body: { positionA: Number(a), positionB: Number(b) },
      }),
    onSuccess: () => {
      toast.success('Positions échangées');
      void invalidate();
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Échanger deux positions</DialogTitle>
          <DialogDescription>
            Correction manuelle du tirage, enregistrée dans le journal. Les têtes de série ne peuvent pas être déplacées.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Position A" htmlFor="swap-a">
            <Select id="swap-a" value={a} onChange={(e) => setA(e.target.value)}>
              <option value="">Choisir…</option>
              {positions.map((p) => (
                <option key={p.id} value={p.position}>
                  {label(p)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Position B" htmlFor="swap-b">
            <Select id="swap-b" value={b} onChange={(e) => setB(e.target.value)}>
              <option value="">Choisir…</option>
              {positions.map((p) => (
                <option key={p.id} value={p.position}>
                  {label(p)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <ErrorAlert error={mutation.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button onClick={() => mutation.mutate()} disabled={!a || !b || a === b || mutation.isPending}>
            {mutation.isPending ? <Loader2 className="animate-spin" /> : <ArrowLeftRight />}
            Échanger
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Competitor({ match, corner }: { match: MatchSummaryDto; corner: 'RED' | 'BLUE' }) {
  const athlete = corner === 'RED' ? match.red : match.blue;
  const won = match.winnerCorner === corner && (match.status === 'VALIDATED' || match.status === 'PUBLISHED');
  return (
    <div
      className={cn(
        'flex items-center gap-2 border-l-4 px-2 py-1 text-sm',
        corner === 'RED' ? 'border-l-red-600' : 'border-l-blue-600',
        won && 'font-semibold',
        !athlete && 'italic text-muted-foreground',
      )}
    >
      <span className="min-w-0 flex-1 truncate">{athleteLabel(match, corner)}</span>
      {won ? <Medal className="size-3.5 text-success" aria-label="Vainqueur" /> : null}
    </div>
  );
}

export function MatchCard({ match, competitionId }: { match: MatchSummaryDto; competitionId: string }) {
  return (
    <Link
      href={matchSheetHref(competitionId, match.id)}
      className="block rounded-md border bg-card shadow-xs transition-colors hover:border-primary"
      data-testid={`match-card-${match.number}`}
    >
      <div className="flex items-center justify-between gap-2 border-b px-2 py-1 text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">Combat {match.number}</span>
        <Badge variant={MATCH_STATUS_VARIANTS[match.status]} className="px-1.5 py-0 text-[10px]">
          {MATCH_STATUS_LABELS[match.status]}
        </Badge>
      </div>
      <Competitor match={match} corner="RED" />
      <Competitor match={match} corner="BLUE" />
      {match.winMethod && (match.status === 'VALIDATED' || match.status === 'PUBLISHED') ? (
        <div className="border-t px-2 py-1 text-[11px] text-muted-foreground">{WIN_METHOD_LABELS[match.winMethod]}</div>
      ) : match.arenaName ? (
        <div className="border-t px-2 py-1 text-[11px] text-muted-foreground">
          {match.arenaName}
          {match.sequence ? ` · n° ${match.sequence}` : ''}
        </div>
      ) : null}
    </Link>
  );
}

function EliminationView({ bracket }: { bracket: BracketDto }) {
  const main = bracket.matches.filter((m) => !m.isThirdPlace);
  const rounds = [...new Set(main.map((m) => m.bracketRound ?? 0))].sort((a, b) => a - b);
  const third = bracket.matches.find((m) => m.isThirdPlace);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-4 overflow-x-auto pb-2" data-testid="bracket-rounds">
        {rounds.map((round) => {
          const matches = main.filter((m) => m.bracketRound === round).sort((a, b) => (a.bracketPosition ?? 0) - (b.bracketPosition ?? 0));
          return (
            <div key={round} className="flex w-56 shrink-0 flex-col gap-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{matches[0]?.roundLabel ?? `Tour ${round}`}</div>
              <div className="flex flex-1 flex-col justify-around gap-3">
                {matches.map((m) => (
                  <MatchCard key={m.id} match={m} competitionId={bracket.competitionId} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {third ? (
        <div className="w-56">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Troisième place</div>
          <MatchCard match={third} competitionId={bracket.competitionId} />
        </div>
      ) : null}
    </div>
  );
}

function PoolView({ bracket }: { bracket: BracketDto }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div>
        <div className="mb-2 text-sm font-semibold">Classement de la poule</div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">Rang</TableHead>
              <TableHead>Athlète</TableHead>
              <TableHead className="text-right">Combats</TableHead>
              <TableHead className="text-right">V</TableHead>
              <TableHead className="text-right">D</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(bracket.standings ?? []).map((s) => (
              <TableRow key={s.registrationId}>
                <TableCell className="font-semibold tabular-nums">
                  {s.rank}
                  {s.unresolvedTie ? <span title="Égalité non départagée : décision de l’organisateur"> *</span> : null}
                </TableCell>
                <TableCell>
                  {s.athleteName}
                  <div className="text-xs text-muted-foreground">{s.clubName ?? ''}</div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{s.played}</TableCell>
                <TableCell className="text-right tabular-nums">{s.wins}</TableCell>
                <TableCell className="text-right tabular-nums">{s.losses}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {(bracket.standings ?? []).some((s) => s.unresolvedTie) ? (
          <p className="mt-2 text-xs text-muted-foreground">
            * Égalité que les victoires et la confrontation directe ne départagent pas : à trancher par l&apos;organisateur selon son
            règlement.
          </p>
        ) : null}
      </div>
      <div>
        <div className="mb-2 text-sm font-semibold">Combats</div>
        <div className="grid gap-3 sm:grid-cols-2">
          {bracket.matches.map((m) => (
            <MatchCard key={m.id} match={m} competitionId={bracket.competitionId} />
          ))}
        </div>
      </div>
    </div>
  );
}

function BracketView({
  competition,
  category,
  bracketId,
  onBack,
  onRedraw,
}: {
  competition: CompetitionDto;
  category: SandaCategoryOverviewDto;
  bracketId: string;
  onBack: () => void;
  onRedraw: (bracket: BracketDto) => void;
}) {
  const { can } = usePermissions();
  const ctx = { competitionId: competition.id };
  const invalidate = useInvalidateSanda(competition.id);
  const { data: bracket, error, isLoading } = useBracket(competition.id, bracketId);
  const [swapping, setSwapping] = useState(false);
  const [removing, setRemoving] = useState(false);

  if (isLoading) return <LoadingBlock />;
  if (!bracket) return <ErrorAlert error={error ?? new Error('Tableau introuvable')} />;

  const entries = [...bracket.entries].sort((a, b) => a.position - b.position);
  return (
    <div className="flex flex-col gap-4" data-testid="bracket-view">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft /> Toutes les catégories
        </Button>
        <div className="flex-1" />
        {bracket.editable && can(PERMISSIONS.BRACKETS_MANAGE, ctx) ? (
          <Button variant="outline" size="sm" onClick={() => setSwapping(true)} disabled={bracket.format !== 'SINGLE_ELIMINATION'}>
            <ArrowLeftRight /> Échanger deux positions
          </Button>
        ) : null}
        {bracket.editable && can(PERMISSIONS.BRACKETS_DRAW, ctx) ? (
          <Button variant="outline" size="sm" onClick={() => onRedraw(bracket)}>
            <Dices /> Refaire le tirage
          </Button>
        ) : null}
        {bracket.editable && can(PERMISSIONS.BRACKETS_MANAGE, ctx) ? (
          <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setRemoving(true)}>
            <Trash2 /> Supprimer
          </Button>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {category.code} — {category.name}
          </CardTitle>
          <CardDescription className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{BRACKET_FORMAT_LABELS[bracket.format]}</Badge>
            <Badge variant={bracket.status === 'COMPLETED' ? 'success' : 'outline'}>{BRACKET_STATUS_LABELS[bracket.status]}</Badge>
            <span>
              Tirage du {formatDateTime(bracket.drawnAt)}
              {bracket.drawnByName ? ` par ${bracket.drawnByName}` : ''} · version {bracket.version}
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="text-xs text-muted-foreground">
            Graine du tirage : <code className="break-all rounded bg-muted px-1 py-0.5" data-testid="draw-seed">{bracket.drawSeed ?? '—'}</code>
          </div>
          {bracket.config.warnings.length ? (
            <Alert variant="warning">
              <AlertTriangle className="size-4" />
              <AlertTitle>À vérifier</AlertTitle>
              <AlertDescription>
                <ul className="list-disc pl-4">
                  {bracket.config.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}
          {!bracket.editable ? (
            <p className="text-xs text-muted-foreground">Des combats ont commencé : le tirage n&apos;est plus modifiable.</p>
          ) : null}

          {bracket.podium.length ? (
            <div className="flex flex-wrap gap-3" data-testid="podium">
              {bracket.podium.map((p) => (
                <div key={`${p.rank}-${p.registrationId}`} className="flex items-center gap-2 rounded-lg border px-3 py-2">
                  <Medal className={cn('size-5', p.rank === 1 ? 'text-yellow-500' : p.rank === 2 ? 'text-slate-400' : 'text-amber-700')} />
                  <div className="text-sm">
                    <div className="font-semibold">
                      {p.rank}. {p.athleteName}
                    </div>
                    <div className="text-xs text-muted-foreground">{p.clubName ?? ''}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {bracket.format === 'ROUND_ROBIN' ? <PoolView bracket={bracket} /> : <EliminationView bracket={bracket} />}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Positions du tirage</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">Pos.</TableHead>
                <TableHead>Athlète</TableHead>
                <TableHead>Club</TableHead>
                <TableHead className="w-28">Tête de série</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="tabular-nums">{e.position}</TableCell>
                  <TableCell className={cn(e.isBye && 'italic text-muted-foreground')}>{e.isBye ? 'Exempt (qualifié d’office au tour suivant)' : e.athleteName}</TableCell>
                  <TableCell className="text-muted-foreground">{e.clubName ?? '—'}</TableCell>
                  <TableCell>{e.seed ?? ''}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {swapping ? <SwapDialog competition={competition} bracket={bracket} onClose={() => setSwapping(false)} /> : null}
      {removing ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setRemoving(false)}
          title="Supprimer ce tableau ?"
          description="Le tableau et ses combats (aucun n’a commencé) seront supprimés. L’opération est enregistrée dans le journal."
          confirmLabel="Supprimer"
          destructive
          onConfirm={async () => {
            await api(`/competitions/${competition.id}/brackets/${bracket.id}`, { method: 'DELETE' });
            toast.success('Tableau supprimé');
            await invalidate();
            onBack();
          }}
        />
      ) : null}
    </div>
  );
}

/** Onglet « Tableaux » : tirage, consultation et podium de chaque catégorie Sanda. */
export function BracketsTab({ competition }: { competition: CompetitionDto }) {
  useLiveCompetition(competition.id);
  const { can } = usePermissions();
  const canDraw = can(PERMISSIONS.BRACKETS_DRAW, { competitionId: competition.id });
  const { data: categories, error, isLoading } = useSandaOverview(competition.id);
  const [selected, setSelected] = useState<string | null>(null);
  const [generating, setGenerating] = useState<{ category: SandaCategoryOverviewDto; bracket: BracketDto | null } | null>(null);
  const invalidate = useInvalidateSanda(competition.id);
  const drawOpen = competition.status === 'REGISTRATION_CLOSED' || competition.status === 'IN_PROGRESS';

  const selectedCategory = categories?.find((c) => c.categoryId === selected);

  return (
    <>
      {selectedCategory?.bracket ? (
        <BracketView
          competition={competition}
          category={selectedCategory}
          bracketId={selectedCategory.bracket.id}
          onBack={() => setSelected(null)}
          onRedraw={(bracket) => setGenerating({ category: selectedCategory, bracket })}
        />
      ) : (
        <Card>
          <CardContent className="pt-5">
            <p className="mb-4 text-sm text-muted-foreground">
              Un tableau par catégorie Sanda, tiré au sort parmi les inscriptions validées (et pesées conformes si demandé).
              {drawOpen ? '' : ' Le tirage est possible une fois les inscriptions clôturées.'}
            </p>
            <ErrorAlert error={error} />
            {isLoading ? (
              <LoadingBlock />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Catégorie</TableHead>
                    <TableHead className="text-right">Validés</TableHead>
                    <TableHead className="text-right">Pesés</TableHead>
                    <TableHead>Tableau</TableHead>
                    <TableHead className="text-right">Combats terminés</TableHead>
                    <TableHead className="w-40" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {categories?.length ? (
                    categories.map((c) => (
                      <TableRow key={c.categoryId} data-testid={`sanda-category-${c.code}`}>
                        <TableCell>
                          <span className="font-semibold">{c.code}</span> <span className="text-muted-foreground">{c.name}</span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{c.validatedCount}</TableCell>
                        <TableCell className="text-right tabular-nums">{c.weighedCount}</TableCell>
                        <TableCell>
                          {c.bracket ? (
                            <span className="flex flex-wrap gap-1">
                              <Badge variant="secondary">{BRACKET_FORMAT_LABELS[c.bracket.format]}</Badge>
                              <Badge variant={c.bracket.status === 'COMPLETED' ? 'success' : 'outline'}>{BRACKET_STATUS_LABELS[c.bracket.status]}</Badge>
                            </span>
                          ) : (
                            <span className="text-sm text-muted-foreground">Pas encore tiré</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{c.bracket ? `${c.bracket.finished} / ${c.bracket.matches}` : '—'}</TableCell>
                        <TableCell className="text-right">
                          {c.bracket ? (
                            <Button size="sm" variant="outline" onClick={() => setSelected(c.categoryId)}>
                              Voir le tableau
                            </Button>
                          ) : canDraw && drawOpen ? (
                            <Button size="sm" onClick={() => setGenerating({ category: c, bracket: null })} disabled={c.validatedCount < 2}>
                              <Dices /> Générer
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableEmpty colSpan={6}>Aucune catégorie Sanda.</TableEmpty>
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}
      {generating ? (
        <GenerateDialog
          competition={competition}
          category={generating.category}
          bracket={generating.bracket}
          onClose={() => setGenerating(null)}
          onDone={(bracket) => {
            setGenerating(null);
            void invalidate();
            setSelected(bracket.categoryId);
          }}
        />
      ) : null}
    </>
  );
}
