import type { OutboxEntry, OutboxStatus } from '@wcp/sync';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Badge, Body, Button, Card, Row, Screen, Title } from '../src/components/ui';
import { formatDateTime } from '../src/lib/format';
import { useAppState } from '../src/state/app-state';

const OUTBOX_STATUS: Record<OutboxStatus, { label: string; tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral' }> = {
  PENDING: { label: 'En attente d’envoi', tone: 'warning' },
  APPLIED: { label: 'Enregistrée', tone: 'success' },
  DUPLICATE: { label: 'Enregistrée (renvoi)', tone: 'success' },
  CONFLICT: { label: 'Non comptée (état changé)', tone: 'danger' },
  REJECTED: { label: 'Refusée', tone: 'danger' },
};

/** Historique des saisies faites sur cet appareil (file locale). */
export default function HistoryScreen() {
  const { outbox, outboxVersion, session } = useAppState();
  const [mineOnly, setMineOnly] = useState(true);
  const [entries, setEntries] = useState<OutboxEntry[]>([]);

  useEffect(() => {
    if (!outbox) return;
    let active = true;
    void outbox.history({ limit: 300, userId: mineOnly && session ? session.user.id : undefined }).then((list) => {
      if (active) setEntries(list);
    });
    return () => {
      active = false;
    };
  }, [outbox, outboxVersion, mineOnly, session]);

  return (
    <Screen testID="screen-history">
      <Title>Historique des saisies</Title>
      <Body muted>Saisies faites sur cet appareil, des plus récentes aux plus anciennes (gardées 30 jours après confirmation).</Body>
      {session ? (
        <Row>
          <Button label="Mes saisies" variant={mineOnly ? 'primary' : 'outline'} onPress={() => setMineOnly(true)} />
          <Button label="Tout l’appareil" variant={!mineOnly ? 'primary' : 'outline'} onPress={() => setMineOnly(false)} />
        </Row>
      ) : null}
      {entries.length === 0 ? <Body muted>Aucune saisie.</Body> : null}
      {entries.map((e) => (
        <Card key={e.clientEventId} testID="history-entry">
          <Row style={{ justifyContent: 'space-between' }}>
            <Badge label={OUTBOX_STATUS[e.status].label} tone={OUTBOX_STATUS[e.status].tone} testID={`history-status-${e.status}`} />
            <Body muted>{formatDateTime(e.createdAt)}</Body>
          </Row>
          <Body>{e.summary}</Body>
          <View>
            <Body muted>
              Par {e.userName}
              {e.attempts > 1 ? ` · ${e.attempts} envois` : ''}
              {e.confirmedAt ? ` · confirmée ${formatDateTime(e.confirmedAt)}` : ''}
            </Body>
            {e.lastError ? <Body muted>{e.lastError}</Body> : null}
          </View>
        </Card>
      ))}
    </Screen>
  );
}
