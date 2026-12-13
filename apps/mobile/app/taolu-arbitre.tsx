import { useQuery } from '@tanstack/react-query';
import { PERMISSIONS } from '@wcp/shared';
import type { PerformanceSummaryDto } from '@wcp/types';
import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { RequireSession } from '../src/components/require-session';
import { SyncBar } from '../src/components/sync-bar';
import { Badge, Banner, Body, Button, Card, colors, ErrorText, Field, KeyValue, Loading, Row, Screen, Subtitle } from '../src/components/ui';
import { errorMessage } from '../src/lib/api';
import { formatScore, formatTime, PERFORMANCE_STATUS_LABELS } from '../src/lib/format';
import { useAppState } from '../src/state/app-state';
import { usePermissions } from '../src/state/permissions';
import { useArenaCurrentPerformance, useLivePerformance, usePerformanceCommand, useMyArenas } from '../src/state/queries';

/**
 * Juge-arbitre Taolu : déductions (gardées sur l'appareil si le réseau tombe),
 * contrôle des notes des juges et validation du passage (en ligne uniquement).
 */
function HeadJudgeForPerformance({ competitionId, arenaId, performanceId }: { competitionId: string; arenaId: string; performanceId: string }) {
  const { enqueue } = useAppState();
  const { data: state, error, isLoading, live } = useLivePerformance(competitionId, performanceId);
  const command = usePerformanceCommand(competitionId, performanceId);
  const can = usePermissions();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  if (isLoading) return <Loading />;
  if (!state) return <ErrorText error={error ?? new Error('Passage introuvable')} />;

  const ctx = { competitionId, arenaId };
  const canDeduct = can(PERMISSIONS.TAOLU_DEDUCTIONS_RECORD, ctx);
  const canReview = can(PERMISSIONS.TAOLU_SCORES_REVIEW, ctx);
  const canValidate = can(PERMISSIONS.TAOLU_SCORES_VALIDATE, ctx);
  const p = state.performance;
  const open = ['IN_PROGRESS', 'SCORING', 'SCORED'].includes(p.status);
  const activeScores = state.scores.filter((s) => s.status === 'SUBMITTED' || s.status === 'ACCEPTED');

  const run = async (path: string, body: unknown, success: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await command(path, body);
      setMessage({ tone: 'success', text: success });
      return true;
    } catch (e) {
      setMessage({ tone: 'danger', text: errorMessage(e) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flexShrink: 1 }}>
          <Subtitle>{p.athlete.athleteName}</Subtitle>
          <Body muted>
            {p.categoryCode} · passage n° {p.order} · {PERFORMANCE_STATUS_LABELS[p.status]}
          </Body>
        </View>
        <Badge label={live ? 'En direct' : 'Hors connexion'} tone={live ? 'success' : 'warning'} testID="head-live" />
      </Row>
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}

      <Card testID="head-scores">
        <Subtitle>Notes des juges</Subtitle>
        {state.scoresHidden ? <Body muted>Les notes sont masquées tant que toutes ne sont pas arrivées.</Body> : null}
        {activeScores.length === 0 ? <Body muted>Aucune note reçue.</Body> : null}
        {activeScores.map((s) => (
          <View key={s.id} style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.cardBorder, paddingTop: 6 }}>
            <KeyValue label={`Juge ${s.panelCode}${s.seat} · ${s.authorName}`} value={`${formatScore(s.score)} · ${formatTime(s.receivedAt)}`} />
            {canReview && open && live ? (
              rejecting === s.id ? (
                <View style={{ gap: 6 }}>
                  <Field label="Motif du renvoi au juge" value={reason} onChangeText={setReason} maxLength={300} />
                  <Row>
                    <Button
                      label="Renvoyer la note"
                      variant="danger"
                      disabled={busy || reason.trim().length < 3}
                      onPress={() =>
                        void run(`scores/${s.id}/reject`, { reason: reason.trim() }, 'Note renvoyée au juge').then((ok) => {
                          if (ok) {
                            setRejecting(null);
                            setReason('');
                          }
                        })
                      }
                    />
                    <Button label="Annuler" variant="outline" onPress={() => setRejecting(null)} />
                  </Row>
                </View>
              ) : (
                <Button label="Renvoyer au juge" variant="ghost" onPress={() => setRejecting(s.id)} />
              )
            ) : null}
          </View>
        ))}
        {state.result?.final ? <KeyValue label="Note finale calculée" value={formatScore(state.result.final)} testID="head-final" /> : null}
      </Card>

      {canDeduct && (state.rules?.headDeductionTypes.length ?? 0) > 0 ? (
        <Card testID="head-deductions">
          <Subtitle>Déductions du juge-arbitre</Subtitle>
          {open ? (
            <Row>
              {state.rules!.headDeductionTypes.map((t) => (
                <Button
                  key={t.code}
                  label={`${t.label} (−${formatScore(t.value)})`}
                  variant="outline"
                  onPress={() => {
                    setMessage(null);
                    void enqueue({
                      event: { kind: 'taolu.deduction', competitionId, performanceId, payload: { code: t.code } },
                      summary: `Déduction ${t.label} · ${p.athlete.athleteName} (passage n° ${p.order})`,
                    })
                      .then(() => setMessage({ tone: 'success', text: `Déduction ${t.label} enregistrée sur l’appareil, envoi en cours.` }))
                      .catch((e: unknown) => setMessage({ tone: 'danger', text: errorMessage(e) }));
                  }}
                  testID={`head-deduction-${t.code}`}
                />
              ))}
            </Row>
          ) : (
            <Body muted>Le passage n’est plus en notation.</Body>
          )}
          {state.headDeductions.map((d) => (
            <Row key={d.id} style={{ justifyContent: 'space-between' }}>
              <Body muted={!!d.cancelledAt}>
                {d.label} (−{formatScore(d.value)}) · {formatTime(d.appliedAt)}
                {d.cancelledAt ? ' · annulée' : ''}
              </Body>
              {open && live && !d.cancelledAt ? (
                <Button label="Annuler" variant="ghost" disabled={busy} onPress={() => void run(`deductions/${d.id}/cancel`, {}, 'Déduction annulée')} />
              ) : null}
            </Row>
          ))}
        </Card>
      ) : null}

      {canValidate ? (
        <Card testID="head-validate">
          <Subtitle>Validation</Subtitle>
          {p.status === 'SCORED' ? (
            <Button label="Valider la note du passage" large disabled={busy || !live} busy={busy} onPress={() => void run('validate', {}, 'Note validée')} testID="head-validate-button" />
          ) : (
            <Body muted>{p.status === 'VALIDATED' || p.status === 'PUBLISHED' ? 'Passage validé.' : 'Validation possible quand toutes les notes sont arrivées.'}</Body>
          )}
          {!live ? <Body muted>Connexion au serveur obligatoire pour valider.</Body> : null}
        </Card>
      ) : null}
    </View>
  );
}

function HeadJudge() {
  useKeepAwake();
  const { competition, aire } = useLocalSearchParams<{ competition: string; aire: string }>();
  const { api } = useAppState();
  const current = useArenaCurrentPerformance(competition, aire);
  const arena = useMyArenas().data?.find((a) => a.arenaId === aire);
  // Les passages notés (SCORED) ne sont plus « en cours » : ils attendent la validation.
  const list = useQuery({
    queryKey: ['competitions', competition, 'taolu', 'performances', { arenaId: aire }],
    queryFn: () => api<PerformanceSummaryDto[]>(`/competitions/${competition}/taolu/performances?arenaId=${encodeURIComponent(aire)}`),
    refetchInterval: 10_000,
  });
  const candidates = (list.data ?? []).filter((x) => x.arenaId === aire && ['IN_PROGRESS', 'SCORING', 'SCORED'].includes(x.status));
  const [selected, setSelected] = useState<string | null>(null);
  const performanceId = selected ?? current.data?.currentPerformanceId ?? candidates[0]?.id ?? current.data?.nextPerformanceId ?? null;
  return (
    <Screen testID="screen-head-judge">
      <Subtitle>Juge-arbitre Taolu · {arena?.arenaName ?? 'Aire'}</Subtitle>
      <SyncBar />
      {current.isLoading ? <Loading /> : null}
      {current.error && !current.data ? <ErrorText error={current.error} /> : null}
      {candidates.length > 1 ? (
        <Row>
          {candidates.map((x) => (
            <Button key={x.id} label={`n° ${x.order} · ${PERFORMANCE_STATUS_LABELS[x.status]}`} variant={x.id === performanceId ? 'primary' : 'outline'} onPress={() => setSelected(x.id)} />
          ))}
        </Row>
      ) : null}
      {current.data && !performanceId ? <Body muted>Aucun passage en cours ou à venir sur cette aire.</Body> : null}
      {performanceId ? <HeadJudgeForPerformance key={performanceId} competitionId={competition} arenaId={aire} performanceId={performanceId} /> : null}
      <Body muted>Un passage validé quitte cet écran ; sa fiche complète reste disponible dans l’interface web.</Body>
    </Screen>
  );
}

export default function HeadJudgeScreen() {
  return (
    <RequireSession>
      <HeadJudge />
    </RequireSession>
  );
}
