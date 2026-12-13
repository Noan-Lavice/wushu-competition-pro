import { useQuery } from '@tanstack/react-query';
import { PERMISSIONS } from '@wcp/shared';
import type { Corner, MatchSummaryDto } from '@wcp/types';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { RequireSession } from '../src/components/require-session';
import { Badge, Banner, Body, Button, Card, colors, ErrorText, Field, KeyValue, Loading, Row, Screen, Subtitle } from '../src/components/ui';
import { errorMessage } from '../src/lib/api';
import { athleteLabel, CORNER_LABELS, formatTime, MATCH_STATUS_LABELS } from '../src/lib/format';
import { useAppState } from '../src/state/app-state';
import { usePermissions } from '../src/state/permissions';
import { useLiveMatch, useMatchCommand, useMyArenas } from '../src/state/queries';

const WIN_METHOD_LABELS: Record<string, string> = {
  POINTS: 'aux points',
  DECISION: 'sur décision',
  TECHNICAL: 'supériorité technique',
  ABANDON: 'abandon',
  DISQUALIFICATION: 'disqualification',
  FORFEIT: 'forfait',
  WALKOVER: 'sans combattre',
  OTHER: 'autre',
};

/** Validation des saisies et du résultat d'un combat (en ligne uniquement). */
function MatchValidation({ competitionId, arenaId, matchId }: { competitionId: string; arenaId: string; matchId: string }) {
  const { data: state, error, isLoading, live } = useLiveMatch(competitionId, matchId);
  const command = useMatchCommand(competitionId, matchId);
  const can = usePermissions();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [override, setOverride] = useState(false);
  const [winner, setWinner] = useState<Corner | null>(null);
  const [reason, setReason] = useState('');

  if (isLoading) return <Loading />;
  if (!state) return <ErrorText error={error ?? new Error('Combat introuvable')} />;

  const ctx = { competitionId, arenaId };
  const canReview = can(PERMISSIONS.MATCHES_EVENTS_VALIDATE, ctx);
  const canValidate = can(PERMISSIONS.MATCHES_RESULT_VALIDATE, ctx);
  const toReview = state.events.filter((e) => e.status === 'RECORDED' && state.eventTypes.find((t) => t.code === e.type)?.requiresValidation);
  const proposal = state.proposal;

  const run = async (path: string, body: unknown, success: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await command(path, body);
      setMessage({ tone: 'success', text: success });
    } catch (e) {
      setMessage({ tone: 'danger', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const decisionNeeded = proposal?.kind !== 'WINNER';
  const custom = override || decisionNeeded;

  return (
    <View style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Subtitle>Combat {state.match.number}</Subtitle>
        <Badge label={MATCH_STATUS_LABELS[state.match.status]} tone="neutral" testID="validation-status" />
      </Row>
      <Body muted>
        {athleteLabel(state.match, 'RED')} (rouge) contre {athleteLabel(state.match, 'BLUE')} (bleu)
      </Body>
      {!live ? <Banner tone="warning">Connexion au serveur obligatoire pour valider.</Banner> : null}
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}

      {state.evaluation ? (
        <Card>
          <Subtitle>Feuilles</Subtitle>
          {state.evaluation.sheets.map((s) => (
            <KeyValue key={String(s.seat)} label={s.seat ? `Juge ${s.seat}` : 'Feuille de la table'} value={`${s.total.RED} – ${s.total.BLUE}`} />
          ))}
          <KeyValue label="Rounds gagnés" value={`${state.evaluation.roundsWon.RED} – ${state.evaluation.roundsWon.BLUE}`} />
        </Card>
      ) : null}

      {canReview && toReview.length ? (
        <Card testID="validation-events">
          <Subtitle>Saisies à valider</Subtitle>
          {toReview.map((e) => (
            <View key={e.id} style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.cardBorder, paddingTop: 8 }}>
              <Body>
                {e.typeLabel} · {e.corner ? CORNER_LABELS[e.corner] : '—'} · round {e.roundNumber ?? '—'} · {formatTime(e.receivedAt)}
                {e.authorName ? ` · ${e.authorName}` : ''}
              </Body>
              <Row>
                <Button label="Valider" variant="success" disabled={busy || !live} onPress={() => void run(`events/${e.id}/review`, { status: 'VALIDATED' }, 'Saisie validée')} />
                <Button label="Refuser" variant="outline" disabled={busy || !live} onPress={() => void run(`events/${e.id}/review`, { status: 'REJECTED', reason: 'Refusée par l’arbitre' }, 'Saisie refusée')} />
              </Row>
            </View>
          ))}
        </Card>
      ) : null}

      {state.match.status === 'FINISHED' && canValidate ? (
        <Card testID="validation-result">
          <Subtitle>Résultat</Subtitle>
          {proposal?.kind === 'WINNER' ? (
            <Body>
              Calcul : {CORNER_LABELS[proposal.winner]} — {athleteLabel(state.match, proposal.winner)} ({WIN_METHOD_LABELS[proposal.method] ?? proposal.method}). {proposal.detail}
            </Body>
          ) : (
            <Banner tone="warning">{`Décision requise : ${proposal && 'detail' in proposal ? proposal.detail : 'le règlement ne désigne pas de vainqueur.'}`}</Banner>
          )}
          {toReview.length ? <Banner tone="warning">{`${toReview.length} saisie(s) attendent encore la validation de l’arbitre.`}</Banner> : null}
          {!decisionNeeded ? (
            <Button label={override ? 'Revenir au calcul' : 'Désigner un autre vainqueur'} variant="ghost" onPress={() => setOverride((o) => !o)} />
          ) : null}
          {custom ? (
            <>
              <Text style={{ color: colors.text, fontWeight: '600' }}>Vainqueur</Text>
              <Row>
                {(['RED', 'BLUE'] as const).map((c) => (
                  <Button key={c} label={`${CORNER_LABELS[c]} — ${athleteLabel(state.match, c)}`} variant={winner === c ? 'primary' : 'outline'} onPress={() => setWinner(c)} />
                ))}
              </Row>
              <Field label="Motif" value={reason} onChangeText={setReason} maxLength={500} />
            </>
          ) : null}
          <Button
            label="Valider le résultat"
            large
            disabled={busy || !live || (custom && (!winner || reason.trim().length < 3))}
            busy={busy}
            onPress={() => void run('validate', custom ? { winner, reason: reason.trim() } : {}, 'Résultat validé')}
            testID="validate-result"
          />
        </Card>
      ) : null}
      {state.match.status === 'FINISHED' && !canValidate ? <Banner tone="info">La validation du résultat revient à un autre officiel.</Banner> : null}
    </View>
  );
}

function Validation() {
  const { competition, aire } = useLocalSearchParams<{ competition: string; aire: string }>();
  const { api } = useAppState();
  const arena = useMyArenas().data?.find((a) => a.arenaId === aire);
  const matches = useQuery({
    queryKey: ['competitions', competition, 'matches', { arenaId: aire }],
    queryFn: () => api<MatchSummaryDto[]>(`/competitions/${competition}/matches?arenaId=${encodeURIComponent(aire)}`),
    refetchInterval: 10_000,
  });
  const list = (matches.data ?? []).filter((m) => m.arenaId === aire && (m.status === 'IN_PROGRESS' || m.status === 'FINISHED'));
  const [selected, setSelected] = useState<string | null>(null);
  const matchId = selected ?? list[0]?.id ?? null;

  return (
    <Screen testID="screen-validation">
      <Subtitle>Validation · {arena?.arenaName ?? 'Aire'}</Subtitle>
      {matches.isLoading ? <Loading /> : null}
      <ErrorText error={matches.error} />
      {matches.data && list.length === 0 ? <Body muted>Aucun combat en cours ou à valider sur cette aire.</Body> : null}
      {list.length > 1 ? (
        <Row>
          {list.map((m) => (
            <Button key={m.id} label={`Combat ${m.number}`} variant={m.id === matchId ? 'primary' : 'outline'} onPress={() => setSelected(m.id)} />
          ))}
        </Row>
      ) : null}
      {matchId ? <MatchValidation key={matchId} competitionId={competition} arenaId={aire} matchId={matchId} /> : null}
    </Screen>
  );
}

export default function ValidationScreen() {
  return (
    <RequireSession>
      <Validation />
    </RequireSession>
  );
}
