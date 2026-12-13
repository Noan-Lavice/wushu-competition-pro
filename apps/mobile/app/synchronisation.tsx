import { estimateServerOffset, type SyncLogEntry } from '@wcp/sync';
import type { HealthDto } from '@wcp/types';
import { useEffect, useState } from 'react';
import { Badge, Banner, Body, Button, Card, KeyValue, Row, Screen, Subtitle, Title } from '../src/components/ui';
import { errorMessage } from '../src/lib/api';
import { formatDateTime, formatTime } from '../src/lib/format';
import { probeHealth, useAppState } from '../src/state/app-state';

const STATUS_LABELS: Record<string, string> = {
  idle: 'À jour',
  done: 'À jour',
  syncing: 'Envoi en cours',
  offline: 'Serveur injoignable : nouvel essai automatique',
  'server-error': 'Erreur du serveur : nouvel essai automatique',
  unauthenticated: 'Session expirée : reconnectez-vous',
  forbidden: 'Appareil non autorisé ou révoqué',
  stopped: 'Arrêté',
  'no-session': 'Aucun officiel connecté',
};

/** État de synchronisation : file locale, envois, diagnostic du serveur, journal. */
export default function SyncScreen() {
  const { config, sync, counts, realtime, syncNow, outbox, outboxVersion, refreshCounts } = useAppState();
  const [log, setLog] = useState<SyncLogEntry[]>([]);
  const [diagnostic, setDiagnostic] = useState<{ health: HealthDto; latencyMs: number; offsetMs: number } | null>(null);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (!outbox) return;
    void outbox.logEntries(50).then(setLog);
  }, [outbox, outboxVersion, sync.status]);

  const test = async () => {
    if (!config) return;
    setTesting(true);
    setDiagError(null);
    try {
      const start = Date.now();
      const health = await probeHealth(config.serverUrl);
      const end = Date.now();
      setDiagnostic({ health, latencyMs: end - start, offsetMs: estimateServerOffset(start, end, Date.parse(health.serverTime)) });
    } catch (e) {
      setDiagnostic(null);
      setDiagError(errorMessage(e));
    } finally {
      setTesting(false);
    }
  };

  const tone = sync.status === 'idle' || sync.status === 'done' ? 'success' : sync.status === 'syncing' ? 'info' : 'warning';

  return (
    <Screen testID="screen-sync">
      <Title>Synchronisation</Title>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Subtitle>File d’attente</Subtitle>
          <Badge label={STATUS_LABELS[sync.status] ?? sync.status} tone={tone} testID="sync-status" />
        </Row>
        <KeyValue label="En attente d’envoi (moi)" value={String(counts.pending)} testID="sync-pending" />
        <KeyValue label="En attente (autres officiels)" value={String(counts.pendingOtherUsers)} />
        <KeyValue label="Confirmées par le serveur" value={String(counts.confirmed)} testID="sync-confirmed" />
        <KeyValue label="Refusées ou en conflit, non vues" value={String(counts.needsAttention)} />
        <KeyValue label="Dernier envoi réussi" value={formatDateTime(sync.lastSuccessAt)} />
        <KeyValue label="Prochain essai" value={sync.nextAttemptAt ? formatTime(sync.nextAttemptAt) : '—'} />
        {sync.lastError ? <Banner tone="warning">{`Dernière erreur : ${sync.lastError}`}</Banner> : null}
        <Row>
          <Button label="Envoyer maintenant" onPress={syncNow} testID="sync-now" />
          {counts.needsAttention > 0 ? (
            <Button label="Marquer les refus comme vus" variant="outline" onPress={() => void outbox?.acknowledge().then(refreshCounts)} />
          ) : null}
        </Row>
        <Body muted>
          Une saisie ne quitte la file qu’après la réponse du serveur. Un renvoi après une coupure n’est jamais compté deux fois.
        </Body>
      </Card>

      <Card>
        <Subtitle>Serveur</Subtitle>
        <KeyValue label="Adresse" value={config?.serverUrl ?? '—'} />
        <KeyValue label="Temps réel" value={realtime.connected ? 'Connecté' : 'Déconnecté'} testID="sync-realtime" />
        <KeyValue label="Écart d’horloge (temps réel)" value={realtime.clockOffsetMs === null ? '—' : `${realtime.clockOffsetMs} ms`} />
        <KeyValue label="Aller-retour (temps réel)" value={realtime.roundTripMs === null ? '—' : `${realtime.roundTripMs} ms`} />
        {diagnostic ? (
          <>
            <KeyValue label="Serveur" value={`${diagnostic.health.appName} ${diagnostic.health.version}`} />
            <KeyValue label="Base de données" value={diagnostic.health.database === 'up' ? 'Disponible' : 'Indisponible'} />
            <KeyValue label="Temps de réponse" value={`${diagnostic.latencyMs} ms`} testID="diag-latency" />
            <KeyValue label="Écart d’horloge estimé" value={`${diagnostic.offsetMs} ms`} />
            {config && diagnostic.health.serverId !== config.serverId ? <Banner tone="danger">Un autre serveur répond à cette adresse.</Banner> : null}
          </>
        ) : null}
        {diagError ? <Banner tone="danger">{`Serveur injoignable : ${diagError}`}</Banner> : null}
        <Button label="Tester la connexion" variant="outline" busy={testing} onPress={() => void test()} testID="diag-test" />
      </Card>

      <Card>
        <Subtitle>Journal</Subtitle>
        {log.length === 0 ? <Body muted>Aucun événement.</Body> : null}
        {log.map((l) => (
          <Body key={l.id} muted={l.level === 'info'}>
            {formatTime(l.at)} · {l.message}
          </Body>
        ))}
      </Card>
    </Screen>
  );
}
