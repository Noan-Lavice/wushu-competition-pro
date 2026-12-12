'use client';

import { useMutation } from '@tanstack/react-query';
import { PERMISSIONS } from '@wcp/shared';
import type { CompetitionDto, PerformanceSummaryDto, StartOrderMethod, TaoluCategoryDto } from '@wcp/types';
import { Alert, AlertDescription } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { cn } from '@wcp/ui/utils';
import { AlertTriangle, ArrowDown, ArrowUp, ExternalLink, Hash, ListOrdered, Loader2, Shuffle, Trash2, Trophy } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorAlert, Field, LoadingBlock } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { performanceSheetHref, resultsHref } from '@/lib/routes';
import {
  formatScore,
  moveItem,
  PERFORMANCE_STATUS_LABELS,
  PERFORMANCE_STATUS_VARIANTS,
  START_ORDER_METHOD_LABELS,
  useInvalidateTaolu,
  useLiveTaoluCompetition,
  useTaoluCategory,
  useTaoluOverview,
} from '@/lib/taolu';

const ORDER_STATUSES = new Set(['REGISTRATION_CLOSED', 'IN_PROGRESS']);

function PerformanceRow({ p, competitionId, actions }: { p: PerformanceSummaryDto; competitionId: string; actions?: React.ReactNode }) {
  return (
    <TableRow data-testid={`order-row-${p.order}`}>
      <TableCell className="w-12 text-center font-bold tabular-nums">{p.order}</TableCell>
      <TableCell>
        <div className="font-medium">{p.athlete.athleteName}</div>
        <div className="text-xs text-muted-foreground">
          {p.athlete.clubName ?? 'Sans club'}
          {p.athlete.bibNumber ? ` · dossard ${p.athlete.bibNumber}` : ''}
        </div>
      </TableCell>
      <TableCell className="hidden text-sm text-muted-foreground sm:table-cell">{p.arenaName ?? 'Non programmé'}</TableCell>
      <TableCell>
        <Badge variant={PERFORMANCE_STATUS_VARIANTS[p.status]}>{PERFORMANCE_STATUS_LABELS[p.status]}</Badge>
      </TableCell>
      <TableCell className="text-right font-semibold tabular-nums">{formatScore(p.finalScore)}</TableCell>
      <TableCell className="w-24 text-right">
        {actions}
        <Button asChild size="icon" variant="ghost" aria-label={`Ouvrir la fiche du passage ${p.order}`}>
          <Link href={performanceSheetHref(competitionId, p.id)}>
            <ExternalLink />
          </Link>
        </Button>
      </TableCell>
    </TableRow>
  );
}

function DrawDialog({ onClose, onDraw }: { onClose: () => void; onDraw: (seed: string | undefined) => Promise<unknown> }) {
  const [seed, setSeed] = useState('');
  const [pending, setPending] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tirer au sort l&apos;ordre de passage</DialogTitle>
          <DialogDescription>
            Le tirage est enregistré avec sa graine : la même graine redonne le même ordre (contrôle possible a posteriori).
            Laissez vide pour un nouveau tirage.
          </DialogDescription>
        </DialogHeader>
        <Field label="Graine d'un tirage à rejouer (facultatif)" htmlFor="draw-seed">
          <Input id="draw-seed" value={seed} onChange={(e) => setSeed(e.target.value.trim())} placeholder="32 caractères hexadécimaux" />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button
            disabled={pending}
            onClick={async () => {
              setPending(true);
              try {
                await onDraw(seed || undefined);
                onClose();
              } catch {
                setPending(false);
              }
            }}
          >
            {pending ? <Loader2 className="animate-spin" /> : <Shuffle />} Tirer au sort
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CategoryOrder({ competition, categoryId, canManage }: { competition: CompetitionDto; categoryId: string; canManage: boolean }) {
  const { data: category, error, isLoading } = useTaoluCategory(competition.id, categoryId);
  const invalidate = useInvalidateTaolu(competition.id);
  const [drawing, setDrawing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [manual, setManual] = useState<PerformanceSummaryDto[] | null>(null);
  useEffect(() => setManual(null), [categoryId]);

  const setOrder = useMutation({
    mutationFn: (body: { method: StartOrderMethod; seed?: string; registrationIds?: string[] }) =>
      api<TaoluCategoryDto>(`/competitions/${competition.id}/taolu/categories/${categoryId}/start-order`, { method: 'POST', body }),
    onSuccess: (result) => {
      toast.success(`Ordre de passage établi : ${START_ORDER_METHOD_LABELS[result.startOrder!.method].toLowerCase()}`);
      setManual(null);
      void invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  if (isLoading) return <LoadingBlock />;
  if (!category) return <ErrorAlert error={error ?? new Error('Catégorie introuvable')} />;
  const started = category.performancesList.some((p) => !['SCHEDULED', 'CALLED', 'DID_NOT_START'].includes(p.status));
  const canSet = canManage && category.editable && ORDER_STATUSES.has(competition.status) && !started;
  const rows = manual ?? category.performancesList;

  return (
    <Card data-testid="taolu-category-order">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2">
          <span>
            {category.code} — {category.name}
          </span>
          <Button asChild size="sm" variant="outline">
            <Link href={resultsHref(competition.id, category.categoryId)}>
              <Trophy /> Classement
            </Link>
          </Button>
        </CardTitle>
        <CardDescription>
          {category.event ?? 'Épreuve non précisée'}
          {category.weapon ? ` · ${category.weapon}` : ''} · {category.validatedCount} inscription(s) validée(s)
          {category.startOrder ? (
            <>
              {' '}
              · {START_ORDER_METHOD_LABELS[category.startOrder.method]}
              {category.startOrder.at ? ` le ${formatDateTime(category.startOrder.at)}` : ''}
              {category.startOrder.byName ? ` par ${category.startOrder.byName}` : ''}
            </>
          ) : null}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {category.startOrder?.seed ? (
          <p className="text-xs text-muted-foreground">
            Graine du tirage : <code className="rounded bg-muted px-1 py-0.5" data-testid="draw-seed">{category.startOrder.seed}</code>
          </p>
        ) : null}
        {!ORDER_STATUSES.has(competition.status) ? (
          <Alert variant="info">
            <AlertDescription>L&apos;ordre de passage s&apos;établit une fois les inscriptions clôturées (ou pendant la compétition).</AlertDescription>
          </Alert>
        ) : null}
        {started && canManage ? (
          <Alert variant="info">
            <AlertDescription>Des passages ont commencé : l&apos;ordre ne peut plus être refait.</AlertDescription>
          </Alert>
        ) : null}
        {category.performancesList.length > 0 && category.performancesList.length !== category.validatedCount ? (
          <Alert variant="warning">
            <AlertTriangle className="size-4" />
            <AlertDescription>
              Le nombre d&apos;inscriptions validées a changé depuis l&apos;établissement de l&apos;ordre : refaites-le pour inclure tout le
              monde.
            </AlertDescription>
          </Alert>
        ) : null}

        {canSet ? (
          <div className="flex flex-wrap gap-2">
            {manual ? (
              <>
                <Button disabled={setOrder.isPending} onClick={() => setOrder.mutate({ method: 'MANUAL', registrationIds: manual.map((p) => p.athlete.registrationId) })}>
                  {setOrder.isPending ? <Loader2 className="animate-spin" /> : <ListOrdered />} Enregistrer cet ordre
                </Button>
                <Button variant="outline" onClick={() => setManual(null)}>
                  Annuler
                </Button>
              </>
            ) : (
              <>
                <Button onClick={() => setDrawing(true)} disabled={category.validatedCount === 0}>
                  <Shuffle /> Tirer au sort
                </Button>
                <Button variant="outline" disabled={category.validatedCount === 0 || setOrder.isPending} onClick={() => setOrder.mutate({ method: 'BIB' })}>
                  <Hash /> Ordre des dossards
                </Button>
                {category.performancesList.length > 0 ? (
                  <>
                    <Button variant="outline" onClick={() => setManual(category.performancesList)}>
                      <ListOrdered /> Modifier l&apos;ordre à la main
                    </Button>
                    <Button variant="ghost" className="text-destructive" onClick={() => setClearing(true)}>
                      <Trash2 /> Supprimer l&apos;ordre
                    </Button>
                  </>
                ) : null}
              </>
            )}
          </div>
        ) : null}
        <ErrorAlert error={setOrder.error} />

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-center">Ordre</TableHead>
                <TableHead>Athlète</TableHead>
                <TableHead className="hidden sm:table-cell">Aire</TableHead>
                <TableHead>État</TableHead>
                <TableHead className="text-right">Note</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length ? (
                rows.map((p, i) => (
                  <PerformanceRow
                    key={p.id}
                    p={manual ? { ...p, order: i + 1 } : p}
                    competitionId={competition.id}
                    actions={
                      manual ? (
                        <span className="mr-1 inline-flex">
                          <Button size="icon" variant="ghost" aria-label={`Monter ${p.athlete.athleteName}`} disabled={i === 0} onClick={() => setManual(moveItem(manual, i, -1))}>
                            <ArrowUp />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Descendre ${p.athlete.athleteName}`}
                            disabled={i === manual.length - 1}
                            onClick={() => setManual(moveItem(manual, i, 1))}
                          >
                            <ArrowDown />
                          </Button>
                        </span>
                      ) : null
                    }
                  />
                ))
              ) : (
                <TableEmpty colSpan={6}>Pas encore d&apos;ordre de passage pour cette catégorie.</TableEmpty>
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
      {drawing ? <DrawDialog onClose={() => setDrawing(false)} onDraw={(seed) => setOrder.mutateAsync({ method: 'DRAW', seed })} /> : null}
      {clearing ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setClearing(false)}
          title="Supprimer l'ordre de passage ?"
          description="Les passages de la catégorie (pas encore commencés) sont retirés, y compris du programme des aires."
          confirmLabel="Supprimer"
          destructive
          onConfirm={async () => {
            await api(`/competitions/${competition.id}/taolu/categories/${categoryId}/start-order`, { method: 'DELETE' });
            toast.success('Ordre de passage supprimé');
            await invalidate();
          }}
        />
      ) : null}
    </Card>
  );
}

/** Onglet « Ordre de passage » : catégories Taolu, ordre de passage et passages de chaque catégorie. */
export function StartOrderTab({ competition }: { competition: CompetitionDto }) {
  useLiveTaoluCompetition(competition.id);
  const { can } = usePermissions();
  const canManage = can(PERMISSIONS.TAOLU_MANAGE, { competitionId: competition.id });
  const overview = useTaoluOverview(competition.id);
  const [selected, setSelected] = useState<string | null>(null);

  if (overview.isLoading) return <LoadingBlock />;
  const categories = overview.data ?? [];
  const current = selected ?? categories[0]?.categoryId ?? null;

  return (
    <div className="flex flex-col gap-6">
      <ErrorAlert error={overview.error} />
      <Card>
        <CardHeader>
          <CardTitle>Catégories Taolu</CardTitle>
          <CardDescription>Un passage par inscription validée. Choisissez une catégorie pour établir ou consulter son ordre de passage.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Catégorie</TableHead>
                <TableHead className="text-right">Inscrits</TableHead>
                <TableHead>Ordre</TableHead>
                <TableHead className="text-right">Passés</TableHead>
                <TableHead className="text-right">Non partants</TableHead>
                <TableHead>Classement</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {categories.length ? (
                categories.map((c) => (
                  <TableRow
                    key={c.categoryId}
                    className={cn('cursor-pointer', current === c.categoryId && 'bg-primary/5')}
                    onClick={() => setSelected(c.categoryId)}
                    data-testid={`taolu-category-${c.code}`}
                  >
                    <TableCell>
                      <button type="button" className="text-left font-medium hover:underline" onClick={() => setSelected(c.categoryId)}>
                        {c.code}
                      </button>
                      <div className="text-xs text-muted-foreground">
                        {c.name}
                        {c.event ? ` · ${c.event}` : ''}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{c.validatedCount}</TableCell>
                    <TableCell>{c.startOrder ? START_ORDER_METHOD_LABELS[c.startOrder.method] : <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {c.done}/{c.performances}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{c.absent}</TableCell>
                    <TableCell>{c.rankingVersion ? <Badge variant="success">Publié (v{c.rankingVersion})</Badge> : <span className="text-muted-foreground">—</span>}</TableCell>
                  </TableRow>
                ))
              ) : (
                <TableEmpty colSpan={6}>Aucune catégorie Taolu : créez-les dans l&apos;onglet Catégories.</TableEmpty>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {current ? <CategoryOrder competition={competition} categoryId={current} canManage={canManage} /> : null}
    </div>
  );
}
