'use client';

import { MATCH_STATUS_LABELS, PERMISSIONS, WIN_METHOD_LABELS } from '@wcp/shared';
import type { Corner, MatchStateDto, ScoreEventDto } from '@wcp/types';
import { Alert, AlertDescription, AlertTitle } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { Textarea } from '@wcp/ui/textarea';
import { cn } from '@wcp/ui/utils';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Flag,
  Gavel,
  Loader2,
  Megaphone,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  SkipForward,
  Square,
  Tablet,
  Timer,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorAlert, Field, LoadingBlock, PageHeader } from '@/components/common';
import { errorMessage } from '@/lib/api';
import { useMe, usePermissions } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { competitionHref, judgePadHref } from '@/lib/routes';
import {
  CLOCK_ACTION_LABELS,
  CORNER_LABELS,
  DECISION_METHOD_LABELS,
  EVENT_STATUS_LABELS,
  MATCH_STATUS_VARIANTS,
  athleteLabel,
  formatClock,
  newClientEventId,
  useLiveMatch,
  useMatchCommand,
} from '@/lib/sanda';
import { ClockDisplay, CornerHeader, LiveBadge } from './match-common';

type Run = (path: string, body: unknown, success?: string) => Promise<boolean>;

function useRunner(competitionId: string, matchId: string): { run: Run; pending: string | null } {
  const command = useMatchCommand(competitionId, matchId);
  const [pending, setPending] = useState<string | null>(null);
  const run: Run = async (path, body, success) => {
    const key = `${path}:${JSON.stringify(body)}`;
    setPending(key);
    try {
      await command(path, body);
      if (success) toast.success(success);
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    } finally {
      setPending(null);
    }
  };
  return { run, pending };
}

const timeOfDay = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function parseClockInput(value: string): number | null {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(value.trim());
  if (match) return (Number(match[1]) * 60 + Number(match[2])) * 1000;
  const seconds = /^\d{1,4}$/.test(value.trim()) ? Number(value.trim()) : NaN;
  return Number.isFinite(seconds) ? seconds * 1000 : null;
}

// -----------------------------------------------------------------------------
// Chronomètre
// -----------------------------------------------------------------------------

function ClockControls({ state, run }: { state: MatchStateDto; run: Run }) {
  const [reason, setReason] = useState('');
  const [adjusting, setAdjusting] = useState(false);
  const [remaining, setRemaining] = useState('');
  const [resetting, setResetting] = useState(false);
  const [busy, setBusy] = useState(false);
  const clock = state.clock;
  const status = state.match.status;

  const act = async (body: Record<string, unknown>, success?: string) => {
    setBusy(true);
    await run('clock', body, success);
    setBusy(false);
  };

  if (status === 'READY' || status === 'SCHEDULED') {
    return (
      <div className="flex flex-col items-center gap-3">
        {state.startBlockers.length ? (
          <Alert variant="warning" className="text-left">
            <AlertTriangle className="size-4" />
            <AlertTitle>Le combat ne peut pas commencer</AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4">
                {state.startBlockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}
        <Button size="lg" disabled={busy || state.startBlockers.length > 0} onClick={() => act({ action: 'START' }, 'Combat commencé')}>
          <Play /> Commencer le combat
        </Button>
      </div>
    );
  }
  if (status !== 'IN_PROGRESS' || !clock) return null;

  const roundDone = clock.completedRounds >= clock.round;
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex flex-wrap justify-center gap-2">
        {clock.phase === 'READY' ? (
          <Button size="lg" disabled={busy} onClick={() => act({ action: 'START' })}>
            <Play /> Commencer le round {clock.round}
          </Button>
        ) : null}
        {clock.phase === 'RUNNING' ? (
          <>
            <Button size="lg" variant="secondary" disabled={busy} onClick={() => act({ action: 'PAUSE', ...(reason.trim() ? { reason: reason.trim() } : {}) })}>
              <Pause /> Arrêt
            </Button>
            <Button size="lg" variant="outline" disabled={busy} onClick={() => act({ action: 'END_ROUND' })}>
              <Square /> Fin du round
            </Button>
          </>
        ) : null}
        {clock.phase === 'PAUSED' && !roundDone ? (
          <>
            <Button size="lg" disabled={busy} onClick={() => act({ action: 'RESUME' })}>
              <Play /> Reprise
            </Button>
            <Button size="lg" variant="outline" disabled={busy} onClick={() => act({ action: 'END_ROUND' })}>
              <Square /> Fin du round
            </Button>
          </>
        ) : null}
        {clock.phase === 'REST' ? (
          <Button size="lg" variant="outline" disabled={busy} onClick={() => act({ action: 'END_REST' })}>
            <SkipForward /> Fin du repos
          </Button>
        ) : null}
      </div>
      {clock.phase === 'RUNNING' ? (
        <Input className="h-8 max-w-64 text-center text-xs" placeholder="Motif de l'arrêt (facultatif)" value={reason} onChange={(e) => setReason(e.target.value)} />
      ) : null}
      {clock.phase === 'PAUSED' && !roundDone ? (
        <div className="flex flex-wrap justify-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setAdjusting(true)}>
            <Timer /> Corriger le temps
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setResetting(true)}>
            <RotateCcw /> Remettre le round à zéro
          </Button>
        </div>
      ) : null}

      {adjusting ? (
        <Dialog open onOpenChange={(open) => !open && setAdjusting(false)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Corriger le temps du round {clock.round}</DialogTitle>
              <DialogDescription>
                Temps restant au chronomètre officiel (m:ss). La correction est enregistrée dans le journal du combat.
              </DialogDescription>
            </DialogHeader>
            <Field label="Temps restant" htmlFor="adjust-remaining" hint={`Durée du round : ${formatClock(clock.roundDurationMs, false)}`}>
              <Input id="adjust-remaining" placeholder="1:30" value={remaining} onChange={(e) => setRemaining(e.target.value)} autoFocus />
            </Field>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAdjusting(false)}>
                Annuler
              </Button>
              <Button
                disabled={(() => {
                  const ms = parseClockInput(remaining);
                  return ms === null || ms > clock.roundDurationMs;
                })()}
                onClick={async () => {
                  const ms = parseClockInput(remaining)!;
                  await act({ action: 'ADJUST', elapsedMs: clock.roundDurationMs - ms }, 'Temps corrigé');
                  setAdjusting(false);
                }}
              >
                Corriger
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
      {resetting ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setResetting(false)}
          title={`Remettre le round ${clock.round} à zéro ?`}
          description="Le temps du round repart de zéro. Les événements déjà saisis restent (ils peuvent être annulés un par un). L'opération est enregistrée dans le journal."
          confirmLabel="Remettre à zéro"
          destructive
          onConfirm={() => run('clock', { action: 'RESET_ROUND' })}
        />
      ) : null}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Saisie arbitre / table
// -----------------------------------------------------------------------------

function RefereeEntry({ state, run, enabled }: { state: MatchStateDto; run: Run; enabled: boolean }) {
  const tableMode = state.rules?.judging.mode === 'TABLE';
  const types = state.eventTypes.filter((t) => tableMode || t.enteredBy === 'REFEREE');
  const [sending, setSending] = useState<string | null>(null);
  if (types.length === 0) return null;

  const send = async (type: string, corner: Corner) => {
    const key = `${type}-${corner}`;
    setSending(key);
    await run('events', { clientEventId: newClientEventId(), type, corner });
    setSending(null);
  };

  const column = (corner: Corner) => (
    <div className="flex flex-col gap-2">
      {types.map((t) => (
        <Button
          key={t.code}
          className={cn('h-12 justify-between text-white', corner === 'RED' ? 'bg-red-700 hover:bg-red-800' : 'bg-blue-700 hover:bg-blue-800')}
          disabled={!enabled || sending !== null}
          onClick={() => send(t.code, corner)}
          data-testid={`referee-${t.code}-${corner}`}
        >
          <span>{t.label}</span>
          <span className="text-xs opacity-80">
            {sending === `${t.code}-${corner}` ? <Loader2 className="animate-spin" /> : t.points ? `${t.beneficiary === 'OPPONENT' ? '+' : ''}${t.points} pt${t.points > 1 ? 's' : ''}${t.beneficiary === 'OPPONENT' ? ' adv.' : ''}` : ''}
          </span>
        </Button>
      ))}
    </div>
  );

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Megaphone className="size-4" /> {tableMode ? 'Saisie de la table' : 'Décisions de l’arbitre'}
        </CardTitle>
        <CardDescription>
          {enabled ? 'Chaque bouton enregistre un événement pour l’athlète désigné.' : 'Saisie possible pendant un round (chronomètre en marche ou arrêté).'}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-3">
        {column('RED')}
        {column('BLUE')}
      </CardContent>
    </Card>
  );
}

// -----------------------------------------------------------------------------
// Feuilles, rounds et événements
// -----------------------------------------------------------------------------

function ScoreSheets({ state }: { state: MatchStateDto }) {
  const evaluation = state.evaluation;
  if (!evaluation) return null;
  const roundNumbers = [...new Set([...evaluation.rounds.map((r) => r.round), ...evaluation.sheets.flatMap((s) => Object.keys(s.rounds).map(Number))])].sort(
    (a, b) => a - b,
  );
  const judgeName = (seat: number | null) =>
    seat === null ? 'Table' : `Juge ${seat}${state.officials?.judges.find((j) => j.seat === seat) ? ` — ${state.officials.judges.find((j) => j.seat === seat)!.name}` : ''}`;
  const score = (s: { RED: number; BLUE: number } | undefined) =>
    s ? (
      <span className="tabular-nums">
        <span className="font-semibold text-red-700 dark:text-red-400">{s.RED}</span>
        <span className="text-muted-foreground"> – </span>
        <span className="font-semibold text-blue-700 dark:text-blue-400">{s.BLUE}</span>
      </span>
    ) : (
      <span className="text-muted-foreground">—</span>
    );

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Feuilles de pointage</CardTitle>
        <CardDescription>Points rouge – bleu de chaque feuille, par round. Calculés par le serveur à partir des événements retenus.</CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table data-testid="score-sheets">
          <TableHeader>
            <TableRow>
              <TableHead>Feuille</TableHead>
              {roundNumbers.map((r) => (
                <TableHead key={r} className="text-center">
                  R{r}
                </TableHead>
              ))}
              {state.rules?.decision.unit === 'MATCH' ? <TableHead className="text-center">Total</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {evaluation.sheets.map((sheet) => (
              <TableRow key={sheet.seat ?? 'table'}>
                <TableCell className="text-sm">{judgeName(sheet.seat)}</TableCell>
                {roundNumbers.map((r) => (
                  <TableCell key={r} className="text-center">
                    {score(sheet.rounds[r] ?? (evaluation.rounds.some((x) => x.round === r) ? { RED: 0, BLUE: 0 } : undefined))}
                  </TableCell>
                ))}
                {state.rules?.decision.unit === 'MATCH' ? <TableCell className="text-center">{score(sheet.total)}</TableCell> : null}
              </TableRow>
            ))}
            <TableRow className="bg-muted/40">
              <TableCell className="text-sm font-semibold">Round gagné par</TableCell>
              {roundNumbers.map((r) => {
                const result = evaluation.rounds.find((x) => x.round === r);
                return (
                  <TableCell key={r} className="text-center text-xs" title={result?.detail}>
                    {result ? (
                      result.winner ? (
                        <span className={cn('font-semibold', result.winner === 'RED' ? 'text-red-700 dark:text-red-400' : 'text-blue-700 dark:text-blue-400')}>
                          {CORNER_LABELS[result.winner]} ({result.votes.RED}-{result.votes.BLUE}
                          {result.votes.DRAW ? `-${result.votes.DRAW}` : ''})
                        </span>
                      ) : (
                        'Nul'
                      )
                    ) : (
                      '—'
                    )}
                  </TableCell>
                );
              })}
              {state.rules?.decision.unit === 'MATCH' ? (
                <TableCell className="text-center text-xs">
                  {evaluation.matchVotes ? `${evaluation.matchVotes.RED}-${evaluation.matchVotes.BLUE}${evaluation.matchVotes.DRAW ? `-${evaluation.matchVotes.DRAW}` : ''}` : '—'}
                </TableCell>
              ) : null}
            </TableRow>
          </TableBody>
        </Table>
        {Object.keys(evaluation.eventCounts).length ? (
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            {state.eventTypes
              .filter((t) => evaluation.eventCounts[t.code])
              .map((t) => (
                <span key={t.code} className="rounded border px-2 py-0.5">
                  {t.label} : <span className="font-semibold text-red-700 dark:text-red-400">{evaluation.eventCounts[t.code]!.RED}</span> /{' '}
                  <span className="font-semibold text-blue-700 dark:text-blue-400">{evaluation.eventCounts[t.code]!.BLUE}</span>
                  {t.limit ? <span className="text-muted-foreground"> (limite {t.limit.atCount})</span> : null}
                </span>
              ))}
          </div>
        ) : null}
        {evaluation.ignoredEvents > 0 ? (
          <p className="mt-2 text-xs text-warning-foreground">{evaluation.ignoredEvents} événement(s) ignoré(s) : type ou siège inconnu du règlement.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function EventRow({
  event,
  state,
  myId,
  canReview,
  run,
}: {
  event: ScoreEventDto;
  state: MatchStateDto;
  myId: string | undefined;
  canReview: boolean;
  run: Run;
}) {
  const type = state.eventTypes.find((t) => t.code === event.type);
  const open = state.match.status === 'IN_PROGRESS' || state.match.status === 'FINISHED';
  const needsValidation = event.status === 'RECORDED' && type?.requiresValidation;
  const own = event.status === 'RECORDED' && myId !== undefined && event.authorUserId === myId;
  const review = (status: 'VALIDATED' | 'REJECTED' | 'CANCELLED') => run(`events/${event.id}/review`, { status });
  return (
    <TableRow className={cn((event.status === 'CANCELLED' || event.status === 'REJECTED') && 'text-muted-foreground line-through')} data-testid={`event-${event.type}-${event.corner}`}>
      <TableCell className="whitespace-nowrap text-xs tabular-nums">{timeOfDay.format(new Date(event.occurredAt))}</TableCell>
      <TableCell className="text-xs tabular-nums">
        R{event.roundNumber ?? '?'} · {event.clockMs !== null ? formatClock(event.clockMs, false) : '—'}
      </TableCell>
      <TableCell>
        <span className="flex items-center gap-2">
          {event.corner ? <span className={cn('size-2.5 rounded-full', event.corner === 'RED' ? 'bg-red-600' : 'bg-blue-600')} /> : null}
          {event.typeLabel}
        </span>
      </TableCell>
      <TableCell className="text-xs">
        {event.authorName ?? '—'}
        {event.judgeSeat ? ` (juge ${event.judgeSeat})` : ''}
      </TableCell>
      <TableCell>
        <Badge variant={event.status === 'VALIDATED' ? 'success' : event.status === 'RECORDED' ? (needsValidation ? 'warning' : 'secondary') : 'outline'}>
          {needsValidation ? 'À valider' : EVENT_STATUS_LABELS[event.status]}
        </Badge>
      </TableCell>
      <TableCell className="whitespace-nowrap text-right">
        {open && needsValidation && canReview ? (
          <>
            <Button size="sm" variant="outline" className="mr-1 h-7" onClick={() => review('VALIDATED')} aria-label={`Valider ${event.typeLabel}`}>
              <Check /> Valider
            </Button>
            <Button size="sm" variant="ghost" className="h-7" onClick={() => review('REJECTED')} aria-label={`Refuser ${event.typeLabel}`}>
              <X /> Refuser
            </Button>
          </>
        ) : null}
        {open && !needsValidation && (event.status === 'RECORDED' || event.status === 'VALIDATED') && (canReview || own) ? (
          <Button size="sm" variant="ghost" className="h-7" onClick={() => review('CANCELLED')} aria-label={`Annuler ${event.typeLabel}`}>
            <X /> Annuler
          </Button>
        ) : null}
      </TableCell>
    </TableRow>
  );
}

// -----------------------------------------------------------------------------
// Décisions et résultat
// -----------------------------------------------------------------------------

function WinnerSelect({ id, value, onChange, state }: { id: string; value: string; onChange: (v: Corner | '') => void; state: MatchStateDto }) {
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value as Corner | '')}>
      <option value="">Choisir…</option>
      <option value="RED">Rouge — {athleteLabel(state.match, 'RED')}</option>
      <option value="BLUE">Bleu — {athleteLabel(state.match, 'BLUE')}</option>
    </Select>
  );
}

function DecisionDialog({ state, run, onClose }: { state: MatchStateDto; run: Run; onClose: () => void }) {
  const [winner, setWinner] = useState<Corner | ''>('');
  const [method, setMethod] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Arrêter le combat sur décision</DialogTitle>
          <DialogDescription>
            Victoire technique, abandon, disqualification, forfait ou décision : le combat se termine et le résultat attend la
            validation.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Vainqueur" htmlFor="decision-winner">
            <WinnerSelect id="decision-winner" value={winner} onChange={setWinner} state={state} />
          </Field>
          <Field label="Motif de victoire" htmlFor="decision-method">
            <Select id="decision-method" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="">Choisir…</option>
              {Object.entries(DECISION_METHOD_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Explication (obligatoire)" htmlFor="decision-reason">
            <Textarea id="decision-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button
            variant="destructive"
            disabled={!winner || !method || reason.trim().length < 3 || busy}
            onClick={async () => {
              setBusy(true);
              const ok = await run('decision', { winner, method, reason: reason.trim() }, 'Décision enregistrée');
              setBusy(false);
              if (ok) onClose();
            }}
          >
            {busy ? <Loader2 className="animate-spin" /> : <Gavel />}
            Terminer le combat
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ValidateDialog({ state, run, onClose }: { state: MatchStateDto; run: Run; onClose: () => void }) {
  const proposal = state.proposal;
  const proposed = proposal?.kind === 'WINNER' ? proposal.winner : null;
  const [mode, setMode] = useState<'confirm' | 'other'>(proposed ? 'confirm' : 'other');
  const [winner, setWinner] = useState<Corner | ''>('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = state.events.filter((e) => e.status === 'RECORDED' && state.eventTypes.find((t) => t.code === e.type)?.requiresValidation).length;

  const submit = async () => {
    setBusy(true);
    const body = mode === 'confirm' ? {} : { winner, reason: reason.trim() };
    const ok = await run('validate', body, 'Résultat validé');
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Valider le résultat du combat {state.match.number}</DialogTitle>
          <DialogDescription>
            Une fois validé, le vainqueur avance dans le tableau. Une modification ultérieure passe par une correction motivée,
            enregistrée dans l&apos;historique.
          </DialogDescription>
        </DialogHeader>
        {pending > 0 ? (
          <Alert variant="warning">
            <AlertTriangle className="size-4" />
            <AlertDescription>{pending} événement(s) attendent encore la validation de l&apos;arbitre.</AlertDescription>
          </Alert>
        ) : null}
        {proposal?.kind === 'WINNER' ? (
          <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
            <input type="radio" name="validate-mode" checked={mode === 'confirm'} onChange={() => setMode('confirm')} className="mt-1" />
            <span>
              Confirmer le calcul : <strong>{CORNER_LABELS[proposal.winner]} — {athleteLabel(state.match, proposal.winner)}</strong>
              <br />
              <span className="text-muted-foreground">
                {WIN_METHOD_LABELS[proposal.method]} · {proposal.detail}
              </span>
            </span>
          </label>
        ) : (
          <Alert variant="info">
            <AlertDescription>
              Décision requise : {proposal?.kind === 'DECISION_REQUIRED' ? proposal.detail : 'le règlement ne désigne pas de vainqueur.'}
            </AlertDescription>
          </Alert>
        )}
        {proposed ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="validate-mode" checked={mode === 'other'} onChange={() => setMode('other')} />
            Autre décision (motif obligatoire)
          </label>
        ) : null}
        {mode === 'other' ? (
          <div className="grid gap-3">
            <Field label="Vainqueur" htmlFor="validate-winner">
              <WinnerSelect id="validate-winner" value={winner} onChange={setWinner} state={state} />
            </Field>
            <Field label="Motif" htmlFor="validate-reason">
              <Textarea id="validate-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button disabled={busy || pending > 0 || (mode === 'other' && (!winner || reason.trim().length < 3))} onClick={submit}>
            {busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            Valider le résultat
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CorrectDialog({ state, run, onClose }: { state: MatchStateDto; run: Run; onClose: () => void }) {
  const [winner, setWinner] = useState<Corner | ''>(state.match.winnerCorner ?? '');
  const [method, setMethod] = useState<string>(state.match.winMethod ?? '');
  const [detail, setDetail] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Corriger le résultat</DialogTitle>
          <DialogDescription>
            La correction crée une nouvelle révision du résultat (l&apos;ancienne reste visible). Si le vainqueur change, le tableau est
            mis à jour tant que le combat suivant n&apos;a pas commencé.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Vainqueur" htmlFor="correct-winner">
            <WinnerSelect id="correct-winner" value={winner} onChange={setWinner} state={state} />
          </Field>
          <Field label="Motif de victoire" htmlFor="correct-method">
            <Select id="correct-method" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="">Choisir…</option>
              {(['POINTS', 'DECISION', 'TECHNICAL', 'ABANDON', 'DISQUALIFICATION', 'FORFEIT'] as const).map((m) => (
                <option key={m} value={m}>
                  {WIN_METHOD_LABELS[m]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Précision (facultatif)" htmlFor="correct-detail">
            <Input id="correct-detail" value={detail} onChange={(e) => setDetail(e.target.value)} />
          </Field>
          <Field label="Motif de la correction (obligatoire)" htmlFor="correct-reason">
            <Textarea id="correct-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button
            disabled={busy || !winner || !method || reason.trim().length < 5}
            onClick={async () => {
              setBusy(true);
              const ok = await run('correct', { winner, method, reason: reason.trim(), ...(detail.trim() ? { detail: detail.trim() } : {}) }, 'Résultat corrigé');
              setBusy(false);
              if (ok) onClose();
            }}
          >
            {busy ? <Loader2 className="animate-spin" /> : <Pencil />}
            Enregistrer la correction
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResultCard({ state, children }: { state: MatchStateDto; children?: ReactNode }) {
  const m = state.match;
  const final = m.status === 'VALIDATED' || m.status === 'PUBLISHED';
  return (
    <Card data-testid="match-result">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Flag className="size-4" /> Résultat
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {final && m.winnerCorner ? (
          <div>
            Vainqueur :{' '}
            <strong className={m.winnerCorner === 'RED' ? 'text-red-700 dark:text-red-400' : 'text-blue-700 dark:text-blue-400'}>
              {athleteLabel(m, m.winnerCorner)} ({CORNER_LABELS[m.winnerCorner]})
            </strong>
            <div className="text-muted-foreground">
              {m.winMethod ? WIN_METHOD_LABELS[m.winMethod] : ''}
              {m.winMethodDetail && m.winMethodDetail !== (m.winMethod ? WIN_METHOD_LABELS[m.winMethod] : '') ? ` · ${m.winMethodDetail}` : ''}
            </div>
            {m.decisionReason ? <div className="text-muted-foreground">Motif : {m.decisionReason}</div> : null}
            <div className="text-xs text-muted-foreground">
              Validé le {formatDateTime(m.resultValidatedAt)}
              {m.resultValidatedByName ? ` par ${m.resultValidatedByName}` : ''}
              {m.publishedAt ? ` · publié le ${formatDateTime(m.publishedAt)}` : ' · non publié'}
            </div>
          </div>
        ) : state.proposal && state.proposal.kind !== 'CONTINUE' ? (
          <div data-testid="match-proposal">
            {state.proposal.kind === 'WINNER' ? (
              <>
                Résultat calculé :{' '}
                <strong>
                  {athleteLabel(m, state.proposal.winner)} ({CORNER_LABELS[state.proposal.winner]})
                </strong>{' '}
                — {WIN_METHOD_LABELS[state.proposal.method]}
                <div className="text-muted-foreground">{state.proposal.detail}</div>
              </>
            ) : (
              <span className="text-warning-foreground">Décision requise : {state.proposal.detail}</span>
            )}
            <div className="text-xs text-muted-foreground">En attente de validation.</div>
          </div>
        ) : (
          <p className="text-muted-foreground">Combat en cours ou à venir.</p>
        )}
        {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
        {state.revisions.length ? (
          <div>
            <div className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Historique du résultat</div>
            <ol className="flex flex-col gap-1 text-xs">
              {state.revisions.map((r) => (
                <li key={r.revision} className="rounded border px-2 py-1">
                  <span className="font-semibold">Révision {r.revision}</span> · {formatDateTime(r.createdAt)}
                  {r.createdByName ? ` · ${r.createdByName}` : ''} —{' '}
                  {r.winnerCorner ? `${CORNER_LABELS[r.winnerCorner]}, ${r.winMethod ? WIN_METHOD_LABELS[r.winMethod] : ''}` : 'sans vainqueur'}
                  {r.reason ? <div className="text-muted-foreground">Motif : {r.reason}</div> : null}
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

// -----------------------------------------------------------------------------
// Page
// -----------------------------------------------------------------------------

/** Feuille de combat : chronomètre, saisie de l'arbitre, feuilles, validation du résultat. */
export function MatchSheet({ competitionId, matchId }: { competitionId: string; matchId: string }) {
  const { data: me } = useMe();
  const { can } = usePermissions();
  const { data: state, error, isLoading, live, liveError } = useLiveMatch(competitionId, matchId);
  const { run } = useRunner(competitionId, matchId);
  const [dialog, setDialog] = useState<'decision' | 'validate' | 'correct' | 'publish' | null>(null);

  if (isLoading) return <LoadingBlock />;
  if (!state) return <ErrorAlert error={error ?? new Error('Combat introuvable')} />;

  const m = state.match;
  const ctx = { competitionId, arenaId: m.arenaId };
  const canClock = can(PERMISSIONS.MATCHES_TIMER_CONTROL, ctx);
  const canRecord = can(PERMISSIONS.MATCHES_EVENTS_RECORD, ctx);
  const canReview = can(PERMISSIONS.MATCHES_EVENTS_VALIDATE, ctx);
  const canDecide = canReview || can(PERMISSIONS.MATCHES_RESULT_VALIDATE, ctx);
  const canValidate = can(PERMISSIONS.MATCHES_RESULT_VALIDATE, ctx);
  const canPublish = can(PERMISSIONS.RESULTS_PUBLISH, ctx);
  const clock = state.clock;
  const inRound = m.status === 'IN_PROGRESS' && !!clock && (clock.phase === 'RUNNING' || clock.phase === 'PAUSED') && clock.completedRounds < clock.round;
  const events = [...state.events].reverse();

  return (
    <>
      <Link href={competitionHref(competitionId, 'programme')} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Programme
      </Link>
      <PageHeader
        title={`Combat ${m.number}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge variant={MATCH_STATUS_VARIANTS[m.status]} data-testid="match-status">
              {MATCH_STATUS_LABELS[m.status]}
            </Badge>
            {m.categoryCode} {m.categoryName} · {m.roundLabel ?? ''} · {m.arenaName ?? 'aire non attribuée'}
            {m.sequence ? ` (n° ${m.sequence})` : ''}
            <LiveBadge live={live} error={liveError} />
          </span>
        }
        actions={
          m.arenaId ? (
            <Button asChild variant="outline" size="sm">
              <Link href={judgePadHref(competitionId, m.arenaId)}>
                <Tablet /> Pupitre de juge
              </Link>
            </Button>
          ) : null
        }
      />

      <div className="flex flex-col gap-6">
        <div className="grid items-stretch gap-4 lg:grid-cols-[1fr_auto_1fr]">
          <CornerHeader state={state} corner="RED" />
          <div className="flex min-w-64 flex-col justify-center gap-4 rounded-xl border bg-card p-4">
            <ClockDisplay state={state} />
            {canClock ? <ClockControls state={state} run={run} /> : null}
          </div>
          <CornerHeader state={state} corner="BLUE" />
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-6">
            {canRecord && (m.status === 'IN_PROGRESS' || m.status === 'READY') ? <RefereeEntry state={state} run={run} enabled={inRound} /> : null}
            <ResultCard state={state}>
              {canDecide && ['READY', 'IN_PROGRESS', 'FINISHED'].includes(m.status) && m.red && m.blue ? (
                <Button variant="outline" size="sm" onClick={() => setDialog('decision')}>
                  <Gavel /> Décision (technique, abandon, forfait…)
                </Button>
              ) : null}
              {canValidate && m.status === 'FINISHED' ? (
                <Button size="sm" onClick={() => setDialog('validate')}>
                  <CheckCircle2 /> Valider le résultat
                </Button>
              ) : null}
              {canPublish && m.status === 'VALIDATED' ? (
                <Button size="sm" onClick={() => setDialog('publish')}>
                  <Megaphone /> Publier
                </Button>
              ) : null}
              {canValidate && (m.status === 'VALIDATED' || m.status === 'PUBLISHED') ? (
                <Button size="sm" variant="outline" onClick={() => setDialog('correct')}>
                  <Pencil /> Corriger
                </Button>
              ) : null}
            </ResultCard>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Jury du combat</CardTitle>
                <CardDescription>
                  {m.startedAt ? 'Recopié au début du combat : il ne change plus.' : 'Jury actuel de l’aire, recopié au moment où le combat commence.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="text-sm">
                {state.officials ? (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                    <dt className="text-muted-foreground">Arbitre central</dt>
                    <dd>{state.officials.referee?.name ?? '—'}</dd>
                    {state.officials.judges.map((j) => (
                      <div key={j.seat} className="contents">
                        <dt className="text-muted-foreground">Juge {j.seat}</dt>
                        <dd>{j.name}</dd>
                      </div>
                    ))}
                    <dt className="text-muted-foreground">Table</dt>
                    <dd>{state.officials.table.map((t) => t.name).join(', ') || '—'}</dd>
                  </dl>
                ) : (
                  <p className="text-muted-foreground">Pas encore de jury enregistré pour ce combat.</p>
                )}
              </CardContent>
            </Card>
          </div>
          <div className="flex flex-col gap-6">
            <ScoreSheets state={state} />
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Événements ({state.events.length})</CardTitle>
                <CardDescription>Les plus récents en premier. Un événement annulé ou refusé reste visible, barré.</CardDescription>
              </CardHeader>
              <CardContent className="max-h-[28rem] overflow-y-auto">
                <Table data-testid="match-events">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Heure</TableHead>
                      <TableHead>Temps</TableHead>
                      <TableHead>Événement</TableHead>
                      <TableHead>Saisi par</TableHead>
                      <TableHead>État</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {events.map((e) => (
                      <EventRow key={e.id} event={e} state={state} myId={me?.id} canReview={canReview} run={run} />
                    ))}
                  </TableBody>
                </Table>
                {events.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">Aucun événement.</p> : null}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Journal du chronomètre</CardTitle>
              </CardHeader>
              <CardContent className="max-h-64 overflow-y-auto">
                <ol className="flex flex-col gap-1 text-xs" data-testid="clock-log">
                  {[...state.clockEvents].reverse().map((c) => (
                    <li key={c.id} className="flex gap-2">
                      <span className="tabular-nums text-muted-foreground">{timeOfDay.format(new Date(c.createdAt))}</span>
                      <span>
                        {CLOCK_ACTION_LABELS[c.action] ?? c.action} — R{c.roundNumber} à {formatClock(c.elapsedMs, false)}
                        {c.reason ? ` (${c.reason})` : ''}
                        <span className="text-muted-foreground"> · {c.userName ?? 'serveur'}</span>
                      </span>
                    </li>
                  ))}
                  {state.clockEvents.length === 0 ? <li className="text-muted-foreground">Rien pour l&apos;instant.</li> : null}
                </ol>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {dialog === 'decision' ? <DecisionDialog state={state} run={run} onClose={() => setDialog(null)} /> : null}
      {dialog === 'validate' ? <ValidateDialog state={state} run={run} onClose={() => setDialog(null)} /> : null}
      {dialog === 'correct' ? <CorrectDialog state={state} run={run} onClose={() => setDialog(null)} /> : null}
      {dialog === 'publish' ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDialog(null)}
          title="Publier ce résultat ?"
          description="Le résultat validé devient public (écrans et listes de résultats)."
          confirmLabel="Publier"
          onConfirm={async () => {
            const ok = await run('publish', {}, 'Résultat publié');
            if (!ok) throw new Error('Publication refusée');
          }}
        />
      ) : null}
    </>
  );
}
