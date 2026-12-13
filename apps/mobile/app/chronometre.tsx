import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ClockDisplay } from '../src/components/clock';
import { RequireSession } from '../src/components/require-session';
import { Badge, Banner, Body, Button, ErrorText, Field, Loading, Row, Screen, Subtitle } from '../src/components/ui';
import { errorMessage } from '../src/lib/api';
import { athleteLabel, MATCH_STATUS_LABELS } from '../src/lib/format';
import { useArenaCurrentMatch, useLiveMatch, useMatchCommand, useMyArenas } from '../src/state/queries';

/**
 * Chronomètre de la table. Le temps officiel est tenu par le serveur : chaque
 * commande lui est envoyée et l'écran affiche l'état qu'il renvoie. Sans
 * connexion, les commandes sont bloquées (pas de chronomètre parallèle).
 */
function ClockForMatch({ competitionId, matchId }: { competitionId: string; matchId: string }) {
  const { data: state, error, isLoading, live } = useLiveMatch(competitionId, matchId);
  const command = useMatchCommand(competitionId, matchId);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  if (isLoading) return <Loading />;
  if (!state) return <ErrorText error={error ?? new Error('Combat introuvable')} />;

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    setActionError(null);
    try {
      await command('clock', body);
      setReason('');
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const clock = state.clock;
  const status = state.match.status;
  const off = busy || !live;
  const roundDone = !!clock && clock.completedRounds >= clock.round;

  return (
    <View style={{ gap: 14 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Body>
          Combat {state.match.number} · {state.match.categoryCode} · {MATCH_STATUS_LABELS[status]}
        </Body>
        <Badge label={live ? 'En direct' : 'Hors connexion'} tone={live ? 'success' : 'warning'} testID="clock-live" />
      </Row>
      <Body muted>
        {athleteLabel(state.match, 'RED')} (rouge) contre {athleteLabel(state.match, 'BLUE')} (bleu)
      </Body>
      <ClockDisplay state={state} size="huge" />
      {!live ? <Banner tone="warning">Connexion au serveur perdue : les commandes du chronomètre sont bloquées jusqu’au retour du réseau.</Banner> : null}
      {actionError ? <Banner tone="danger">{actionError}</Banner> : null}

      {status === 'READY' || status === 'SCHEDULED' ? (
        <>
          {state.startBlockers.length ? (
            <Banner tone="warning" title="Le combat ne peut pas commencer">
              {state.startBlockers.map((b) => `• ${b}`).join('\n')}
            </Banner>
          ) : null}
          <Button label="Commencer le combat" large disabled={off || state.startBlockers.length > 0} busy={busy} onPress={() => void act({ action: 'START' })} testID="clock-start" />
        </>
      ) : null}

      {status === 'IN_PROGRESS' && clock ? (
        <View style={{ gap: 10 }}>
          {clock.phase === 'READY' ? (
            <Button label={`Commencer le round ${clock.round}`} large disabled={off} busy={busy} onPress={() => void act({ action: 'START' })} testID="clock-start" />
          ) : null}
          {clock.phase === 'RUNNING' ? (
            <>
              <Button
                label="Arrêt"
                large
                variant="outline"
                disabled={off}
                busy={busy}
                onPress={() => void act({ action: 'PAUSE', ...(reason.trim() ? { reason: reason.trim() } : {}) })}
                testID="clock-pause"
              />
              <Field label="Motif de l’arrêt (facultatif)" value={reason} onChangeText={setReason} maxLength={200} />
              <Button label="Fin du round" variant="outline" disabled={off} onPress={() => void act({ action: 'END_ROUND' })} testID="clock-end-round" />
            </>
          ) : null}
          {clock.phase === 'PAUSED' && !roundDone ? (
            <>
              <Button label="Reprise" large disabled={off} busy={busy} onPress={() => void act({ action: 'RESUME' })} testID="clock-resume" />
              <Button label="Fin du round" variant="outline" disabled={off} onPress={() => void act({ action: 'END_ROUND' })} testID="clock-end-round" />
            </>
          ) : null}
          {clock.phase === 'REST' ? (
            <Button label="Fin du repos" large variant="outline" disabled={off} busy={busy} onPress={() => void act({ action: 'END_REST' })} testID="clock-end-rest" />
          ) : null}
          <Body muted>La correction du temps et la remise à zéro d’un round se font sur la feuille de combat de l’interface web.</Body>
        </View>
      ) : null}

      {status === 'FINISHED' ? <Banner tone="info">Combat terminé : le résultat attend sa validation.</Banner> : null}
    </View>
  );
}

function Clock() {
  useKeepAwake();
  const { competition, aire } = useLocalSearchParams<{ competition: string; aire: string }>();
  const current = useArenaCurrentMatch(competition, aire);
  const arena = useMyArenas().data?.find((a) => a.arenaId === aire);
  const matchId = current.data?.matchId ?? null;
  return (
    <Screen testID="screen-clock">
      <Subtitle>Chronomètre · {arena?.arenaName ?? 'Aire'}</Subtitle>
      {current.isLoading ? <Loading /> : null}
      {current.error && !current.data ? <ErrorText error={current.error} /> : null}
      {current.data && !matchId ? <Body muted>Aucun combat à venir sur cette aire pour l’instant.</Body> : null}
      {matchId ? <ClockForMatch key={matchId} competitionId={competition} matchId={matchId} /> : null}
    </Screen>
  );
}

export default function ClockScreen() {
  return (
    <RequireSession>
      <Clock />
    </RequireSession>
  );
}
