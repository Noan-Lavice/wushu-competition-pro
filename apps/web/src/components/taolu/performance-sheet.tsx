'use client';

import { PERMISSIONS } from '@wcp/shared';
import type { JudgeScoreDto, PerformanceStateDto } from '@wcp/types';
import { Alert, AlertDescription, AlertTitle } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { Textarea } from '@wcp/ui/textarea';
import { cn } from '@wcp/ui/utils';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CheckCircle2,
  Flag,
  Loader2,
  Megaphone,
  Minus,
  Pencil,
  Play,
  RotateCcw,
  Tablet,
  Undo2,
  UserX,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { ErrorAlert, Field, LoadingBlock, PageHeader } from '@/components/common';
import { LiveBadge } from '@/components/sanda/match-common';
import { errorMessage } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { competitionHref, resultsHref, taoluPadHref } from '@/lib/routes';
import { newClientEventId } from '@/lib/sanda';
import {
  decimalsOf,
  formatScore,
  isFinalPerformance,
  JUDGE_SCORE_STATUS_LABELS,
  PERFORMANCE_STATUS_LABELS,
  PERFORMANCE_STATUS_VARIANTS,
  useLivePerformance,
  usePerformanceCommand,
} from '@/lib/taolu';

type Run = (path: string, body?: unknown, success?: string) => Promise<boolean>;

function useRunner(competitionId: string, performanceId: string): Run {
  const command = usePerformanceCommand(competitionId, performanceId);
  return async (path, body = {}, success) => {
    try {
      await command(path, body);
      if (success) toast.success(success);
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
  };
}

/** Demande un motif avant une action (non partant, refus d'une note, réouverture…). */
function ReasonDialog({
  title,
  description,
  confirmLabel,
  minLength,
  destructive,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  minLength: number;
  destructive?: boolean;
  onConfirm: (reason: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Field label="Motif" htmlFor="reason" hint={`${minLength} caractères au moins. Enregistré dans le journal.`}>
          <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button
            variant={destructive ? 'destructive' : 'default'}
            disabled={busy || reason.trim().length < minLength}
            onClick={async () => {
              setBusy(true);
              if (await onConfirm(reason.trim())) onClose();
              else setBusy(false);
            }}
          >
            {busy ? <Loader2 className="animate-spin" /> : null}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type ReasonAction = { kind: 'absent' } | { kind: 'restore' } | { kind: 'cancel-start' } | { kind: 'reopen' } | { kind: 'reject'; score: JudgeScoreDto };

function scoreEntryText(s: JudgeScoreDto, entry: string): string {
  if (entry === 'COMPONENTS' && s.components) return Object.entries(s.components).map(([code, value]) => `${code} ${formatScore(value)}`).join(' · ');
  if (entry === 'DEDUCTIONS' && s.deductions) return s.deductions.length ? s.deductions.join(', ') : 'aucune déduction';
  return '';
}

/** Notes des juges, par groupe et par siège, avec les notes écartées du calcul. */
function JudgeScores({ state, canReview, onReject }: { state: PerformanceStateDto; canReview: boolean; onReject: (s: JudgeScoreDto) => void }) {
  const panels = state.rules?.panels ?? [];
  const reviewable = ['IN_PROGRESS', 'SCORING', 'SCORED'].includes(state.performance.status);
  if (state.scoresHidden) {
    const mine = state.scores.filter((s) => s.status === 'SUBMITTED' || s.status === 'ACCEPTED');
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Notes des juges</CardTitle>
          <CardDescription>Les notes des autres juges restent cachées jusqu&apos;à la fin de la notation.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm">
          {mine.length ? (
            mine.map((s) => (
              <div key={s.id}>Votre note : {formatScore(s.score, decimalsOf(state.rules?.panels.find((p) => p.code === s.panelCode)?.step))}</div>
            ))
          ) : (
            <p className="text-muted-foreground">Vous n&apos;avez pas encore noté.</p>
          )}
        </CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Notes des juges</CardTitle>
        <CardDescription>Une note remplacée ou renvoyée au juge reste visible, barrée. Les notes écartées du calcul sont signalées.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {panels.map((panel) => {
          const result = state.result?.panels.find((p) => p.code === panel.code);
          const scores = state.scores.filter((s) => s.panelCode === panel.code).sort((a, b) => a.seat - b.seat || a.receivedAt.localeCompare(b.receivedAt));
          return (
            <div key={panel.code} data-testid={`panel-scores-${panel.code}`}>
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <div className="text-sm font-semibold">
                  Groupe {panel.code} — {panel.label}
                </div>
                <div className="text-sm tabular-nums">
                  Note du groupe : <span className="font-bold" data-testid={`panel-score-${panel.code}`}>{formatScore(result?.score)}</span>
                </div>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">Siège</TableHead>
                    <TableHead>Juge</TableHead>
                    <TableHead className="text-right">Note</TableHead>
                    <TableHead className="hidden md:table-cell">Saisie</TableHead>
                    <TableHead>État</TableHead>
                    {canReview ? <TableHead className="w-10" /> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {Array.from({ length: panel.judgesCount }, (_, i) => i + 1).flatMap((seat) => {
                    const rows = scores.filter((s) => s.seat === seat);
                    const judge = state.officials?.judges.find((j) => j.panelCode === panel.code && j.seat === seat);
                    const excluded = result?.judges.find((j) => j.seat === seat)?.excluded ?? false;
                    if (rows.length === 0) {
                      return [
                        <TableRow key={`${seat}-empty`}>
                          <TableCell className="font-semibold">
                            {panel.code}
                            {seat}
                          </TableCell>
                          <TableCell>{judge?.name ?? '—'}</TableCell>
                          <TableCell className="text-right text-muted-foreground">attendue</TableCell>
                          <TableCell className="hidden md:table-cell" />
                          <TableCell />
                          {canReview ? <TableCell /> : null}
                        </TableRow>,
                      ];
                    }
                    return rows.map((s) => {
                      const active = s.status === 'SUBMITTED' || s.status === 'ACCEPTED';
                      return (
                        <TableRow key={s.id} className={cn(!active && 'text-muted-foreground line-through')} data-testid={`score-${panel.code}${seat}`}>
                          <TableCell className="font-semibold">
                            {panel.code}
                            {seat}
                          </TableCell>
                          <TableCell>{s.authorName}</TableCell>
                          <TableCell className="text-right font-semibold tabular-nums">
                            {formatScore(s.score, decimalsOf(panel.step))}
                            {active && excluded ? (
                              <Badge variant="outline" className="ml-2 no-underline">
                                écartée
                              </Badge>
                            ) : null}
                          </TableCell>
                          <TableCell className="hidden text-xs md:table-cell">{scoreEntryText(s, panel.entry)}</TableCell>
                          <TableCell className="text-xs">
                            {JUDGE_SCORE_STATUS_LABELS[s.status]}
                            {s.reviewReason ? <div className="no-underline">Motif : {s.reviewReason}</div> : null}
                          </TableCell>
                          {canReview ? (
                            <TableCell>
                              {s.status === 'SUBMITTED' && reviewable ? (
                                <Button size="icon" variant="ghost" aria-label={`Renvoyer la note ${panel.code}${seat} au juge`} onClick={() => onReject(s)}>
                                  <Undo2 />
                                </Button>
                              ) : null}
                            </TableCell>
                          ) : null}
                        </TableRow>
                      );
                    });
                  })}
                </TableBody>
              </Table>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

/** Détail du calcul : notes de groupe, déductions du juge-arbitre, note finale. */
function Computation({ state }: { state: PerformanceStateDto }) {
  const result = state.result;
  if (!result) return null;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Calcul de la note</CardTitle>
        <CardDescription>
          {result.complete ? 'Toutes les notes attendues sont arrivées.' : 'Notes incomplètes : la note finale sera calculée à la dernière note reçue.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm" data-testid="computation">
        {result.panels.map((p) => (
          <div key={p.code} className="rounded-md border px-3 py-2">
            <div className="flex justify-between gap-2 font-medium">
              <span>
                Groupe {p.code}
                {p.weight !== '1' ? ` (coefficient ${formatScore(p.weight)})` : ''}
              </span>
              <span className="tabular-nums">{formatScore(p.weighted)}</span>
            </div>
            <div className="text-xs text-muted-foreground">{p.detail}</div>
            {p.missingSeats.length ? <div className="text-xs text-warning-foreground">Sièges sans note : {p.missingSeats.map((s) => `${p.code}${s}`).join(', ')}</div> : null}
          </div>
        ))}
        {result.headDeductions.length ? (
          <div className="flex justify-between gap-2 rounded-md border px-3 py-2">
            <span>Déductions du juge-arbitre ({result.headDeductions.map((d) => d.label).join(', ')})</span>
            <span className="tabular-nums">−{formatScore(result.headDeductionsTotal)}</span>
          </div>
        ) : null}
        <div className="flex justify-between gap-2 px-3 pt-2 text-lg font-bold">
          <span>Note finale</span>
          <span className="tabular-nums" data-testid="final-score">
            {formatScore(result.final)}
          </span>
        </div>
        {result.ignored ? <p className="text-xs text-warning-foreground">{result.ignored} saisie(s) ignorée(s) : groupe ou siège hors du jury prévu.</p> : null}
      </CardContent>
    </Card>
  );
}

function HeadDeductions({ state, run, canDeduct }: { state: PerformanceStateDto; run: Run; canDeduct: boolean }) {
  const types = state.rules?.headDeductionTypes ?? [];
  const open = ['IN_PROGRESS', 'SCORING', 'SCORED'].includes(state.performance.status);
  if (types.length === 0 && state.headDeductions.length === 0) return null;
  return (
    <Card data-testid="head-deductions">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Déductions du juge-arbitre</CardTitle>
        <CardDescription>Retirées de la note finale. Une déduction annulée reste visible, barrée.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {canDeduct && open ? (
          <div className="flex flex-wrap gap-2">
            {types.map((t) => (
              <Button key={t.code} size="sm" variant="outline" onClick={() => void run('deductions', { clientEventId: newClientEventId(), code: t.code }, `Déduction appliquée : ${t.label}`)}>
                <Minus /> {t.label} ({formatScore(t.value)})
              </Button>
            ))}
          </div>
        ) : null}
        {state.headDeductions.length ? (
          <ul className="flex flex-col gap-1">
            {state.headDeductions.map((d) => (
              <li key={d.id} className={cn('flex items-center gap-2 rounded border px-2 py-1', d.cancelledAt && 'text-muted-foreground line-through')}>
                <span className="flex-1">
                  {d.label} (−{formatScore(d.value)}) · {formatDateTime(d.appliedAt)}
                  {d.appliedByName ? ` · ${d.appliedByName}` : ''}
                  {d.cancelledAt ? ` · annulée${d.cancelledByName ? ` par ${d.cancelledByName}` : ''}` : ''}
                </span>
                {canDeduct && open && !d.cancelledAt ? (
                  <Button size="icon" variant="ghost" aria-label={`Annuler la déduction ${d.label}`} onClick={() => void run(`deductions/${d.id}/cancel`, {}, 'Déduction annulée')}>
                    <X />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">Aucune déduction.</p>
        )}
      </CardContent>
    </Card>
  );
}

/** Fiche d'un passage Taolu : conduite, notes des juges, déductions, calcul, validation. */
export function PerformanceSheet({ competitionId, performanceId }: { competitionId: string; performanceId: string }) {
  const { can } = usePermissions();
  const { data: state, error, isLoading, live, liveError } = useLivePerformance(competitionId, performanceId);
  const run = useRunner(competitionId, performanceId);
  const [reasonAction, setReasonAction] = useState<ReasonAction | null>(null);
  const [confirmValidate, setConfirmValidate] = useState(false);

  if (isLoading) return <LoadingBlock />;
  if (!state) return <ErrorAlert error={error ?? new Error('Passage introuvable')} />;
  const p = state.performance;
  const ctx = { competitionId, arenaId: p.arenaId };
  const canControl = can(PERMISSIONS.TAOLU_PERFORMANCE_CONTROL, ctx);
  const canReview = can(PERMISSIONS.TAOLU_SCORES_REVIEW, ctx);
  const canDeduct = can(PERMISSIONS.TAOLU_DEDUCTIONS_RECORD, ctx);
  const canValidate = can(PERMISSIONS.TAOLU_SCORES_VALIDATE, ctx);
  const canPublish = can(PERMISSIONS.RESULTS_PUBLISH, ctx);
  const notStarted = p.status === 'SCHEDULED' || p.status === 'CALLED';

  return (
    <>
      <Link
        href={competitionHref(competitionId, 'programme-taolu')}
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Programme Taolu
      </Link>
      <PageHeader
        title={`${p.athlete.athleteName}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge variant={PERFORMANCE_STATUS_VARIANTS[p.status]} data-testid="performance-status">
              {PERFORMANCE_STATUS_LABELS[p.status]}
            </Badge>
            {p.categoryCode} {p.categoryName} · passage n° {p.order}
            {p.event ? ` · ${p.event}` : ''} · {p.arenaName ?? 'aire non attribuée'}
            {p.athlete.clubName ? ` · ${p.athlete.clubName}` : ''}
            <LiveBadge live={live} error={liveError} />
          </span>
        }
        actions={
          <>
            {p.arenaId ? (
              <Button asChild variant="outline" size="sm">
                <Link href={taoluPadHref(competitionId, p.arenaId)}>
                  <Tablet /> Pupitre de juge
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline" size="sm">
              <Link href={resultsHref(competitionId, p.categoryId)}>Classement de la catégorie</Link>
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-6">
        {p.statusReason ? (
          <Alert variant="info">
            <AlertDescription>Motif : {p.statusReason}</AlertDescription>
          </Alert>
        ) : null}
        {notStarted && state.startBlockers.length ? (
          <Alert variant="warning" data-testid="start-blockers">
            <AlertTriangle className="size-4" />
            <AlertTitle>Avant de commencer</AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4">
                {state.startBlockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-6">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-baseline justify-between gap-2 text-base">
                  <span>Résultat</span>
                  <span className="text-3xl font-black tabular-nums" data-testid="performance-final">
                    {formatScore(p.finalScore, state.rules?.final.rounding.decimals)}
                  </span>
                </CardTitle>
                <CardDescription>
                  {p.validatedAt
                    ? `Validé le ${formatDateTime(p.validatedAt)}${p.validatedByName ? ` par ${p.validatedByName}` : ''}${p.publishedAt ? ` · publié le ${formatDateTime(p.publishedAt)}` : ''}`
                    : 'La note finale est calculée automatiquement à la dernière note reçue, puis validée.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 text-sm">
                <div className="flex flex-wrap gap-2">
                  {canControl && p.status === 'SCHEDULED' ? (
                    <Button size="sm" variant="outline" onClick={() => void run('control', { action: 'CALL' }, 'Athlète appelé')}>
                      <BellRing /> Appeler
                    </Button>
                  ) : null}
                  {canControl && notStarted ? (
                    <>
                      <Button size="sm" disabled={state.startBlockers.length > 0} onClick={() => void run('control', { action: 'START' }, 'Passage commencé')}>
                        <Play /> Commencer
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setReasonAction({ kind: 'absent' })}>
                        <UserX /> Non partant
                      </Button>
                    </>
                  ) : null}
                  {canControl && p.status === 'IN_PROGRESS' ? (
                    <>
                      <Button size="sm" onClick={() => void run('control', { action: 'FINISH' }, 'Fin du passage : notation')}>
                        <Flag /> Fin du passage
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setReasonAction({ kind: 'cancel-start' })}>
                        <RotateCcw /> Annuler le départ
                      </Button>
                    </>
                  ) : null}
                  {canControl && p.status === 'DID_NOT_START' ? (
                    <Button size="sm" variant="outline" onClick={() => setReasonAction({ kind: 'restore' })}>
                      <RotateCcw /> Rétablir le passage
                    </Button>
                  ) : null}
                  {canValidate && p.status === 'SCORED' ? (
                    <Button size="sm" onClick={() => setConfirmValidate(true)}>
                      <CheckCircle2 /> Valider la note
                    </Button>
                  ) : null}
                  {canPublish && p.status === 'VALIDATED' ? (
                    <Button size="sm" onClick={() => void run('publish', {}, 'Note publiée')}>
                      <Megaphone /> Publier
                    </Button>
                  ) : null}
                  {canValidate && isFinalPerformance(p.status) ? (
                    <Button size="sm" variant="outline" onClick={() => setReasonAction({ kind: 'reopen' })}>
                      <Pencil /> Rouvrir pour correction
                    </Button>
                  ) : null}
                </div>
                {state.revisions.length ? (
                  <div>
                    <div className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Historique du résultat</div>
                    <ol className="flex flex-col gap-1 text-xs" data-testid="revisions">
                      {state.revisions.map((r) => (
                        <li key={r.revision} className="rounded border px-2 py-1">
                          <span className="font-semibold">Révision {r.revision}</span> · {formatDateTime(r.createdAt)}
                          {r.createdByName ? ` · ${r.createdByName}` : ''} — note {formatScore(r.finalScore, state.rules?.final.rounding.decimals)}
                          {r.reason ? <div className="text-muted-foreground">Motif : {r.reason}</div> : null}
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : null}
              </CardContent>
            </Card>
            <Computation state={state} />
            <HeadDeductions state={state} run={run} canDeduct={canDeduct} />
          </div>
          <div className="flex flex-col gap-6">
            <JudgeScores state={state} canReview={canReview} onReject={(score) => setReasonAction({ kind: 'reject', score })} />
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Jury du passage</CardTitle>
                <CardDescription>
                  {p.startedAt ? 'Recopié au début du passage : il ne change plus.' : 'Le jury de l’aire est recopié au moment où le passage commence.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="text-sm">
                {state.officials ? (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                    <dt className="text-muted-foreground">Juge-arbitre</dt>
                    <dd>{state.officials.headJudge?.name ?? '—'}</dd>
                    {state.officials.judges.map((j) => (
                      <div key={`${j.panelCode}${j.seat}`} className="contents">
                        <dt className="text-muted-foreground">
                          Juge {j.panelCode}
                          {j.seat}
                        </dt>
                        <dd>{j.name}</dd>
                      </div>
                    ))}
                    <dt className="text-muted-foreground">Table</dt>
                    <dd>{state.officials.table.map((t) => t.name).join(', ') || '—'}</dd>
                  </dl>
                ) : (
                  <p className="text-muted-foreground">Pas encore de jury enregistré pour ce passage.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {confirmValidate ? (
        <Dialog open onOpenChange={(open) => !open && setConfirmValidate(false)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Valider la note de {p.athlete.athleteName} ?</DialogTitle>
              <DialogDescription>
                Note finale : {formatScore(p.finalScore, state.rules?.final.rounding.decimals)}. Une fois validée, la note ne change plus sans réouverture motivée (tracée dans
                l&apos;historique).
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirmValidate(false)}>
                Annuler
              </Button>
              <Button
                onClick={async () => {
                  if (await run('validate', {}, 'Note validée')) setConfirmValidate(false);
                }}
              >
                <CheckCircle2 /> Valider
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
      {reasonAction?.kind === 'absent' ? (
        <ReasonDialog
          title="Déclarer non partant ?"
          description="Le passage ne sera pas noté et l'athlète ne sera pas classé. Le passage peut être rétabli ensuite (arrivée en retard, erreur)."
          confirmLabel="Non partant"
          minLength={3}
          destructive
          onConfirm={(reason) => run('control', { action: 'ABSENT', reason }, 'Non partant enregistré')}
          onClose={() => setReasonAction(null)}
        />
      ) : null}
      {reasonAction?.kind === 'restore' ? (
        <ReasonDialog
          title="Rétablir le passage ?"
          description="Le passage revient au programme, à sa place."
          confirmLabel="Rétablir"
          minLength={3}
          onConfirm={(reason) => run('control', { action: 'RESTORE', reason }, 'Passage rétabli')}
          onClose={() => setReasonAction(null)}
        />
      ) : null}
      {reasonAction?.kind === 'cancel-start' ? (
        <ReasonDialog
          title="Annuler le départ ?"
          description="Le passage revient à « Programmé » (faux départ, problème technique). Possible seulement tant qu'aucune note ni déduction n'a été saisie."
          confirmLabel="Annuler le départ"
          minLength={3}
          destructive
          onConfirm={(reason) => run('control', { action: 'CANCEL_START', reason }, 'Départ annulé')}
          onClose={() => setReasonAction(null)}
        />
      ) : null}
      {reasonAction?.kind === 'reopen' ? (
        <ReasonDialog
          title="Rouvrir la note pour correction ?"
          description="Le passage repasse en « Noté » : le juge-arbitre peut renvoyer une note à son juge ou corriger ses déductions, puis la note est validée à nouveau (nouvelle révision)."
          confirmLabel="Rouvrir"
          minLength={5}
          onConfirm={(reason) => run('reopen', { reason }, 'Note rouverte')}
          onClose={() => setReasonAction(null)}
        />
      ) : null}
      {reasonAction?.kind === 'reject' ? (
        <ReasonDialog
          title={`Renvoyer la note ${reasonAction.score.panelCode}${reasonAction.score.seat} au juge ?`}
          description={`${reasonAction.score.authorName} devra saisir une nouvelle note. La note renvoyée (${formatScore(reasonAction.score.score, decimalsOf(state.rules?.panels.find((x) => x.code === reasonAction.score.panelCode)?.step))}) reste dans l'historique.`}
          confirmLabel="Renvoyer au juge"
          minLength={3}
          onConfirm={(reason) => run(`scores/${reasonAction.score.id}/reject`, { reason }, 'Note renvoyée au juge')}
          onClose={() => setReasonAction(null)}
        />
      ) : null}
    </>
  );
}
