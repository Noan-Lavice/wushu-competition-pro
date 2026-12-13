import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform } from 'react-native';
import { Banner, Body, Button, Card, Field, KeyValue, Row, Screen, Subtitle, Title } from '../src/components/ui';
import { errorMessage } from '../src/lib/api';
import { APP_VERSION } from '../src/lib/device-identity';
import { formatDateTime } from '../src/lib/format';
import { useAppState } from '../src/state/app-state';

const STATUS_LABELS = { PENDING: 'En attente d’autorisation', AUTHORIZED: 'Autorisé', REVOKED: 'Révoqué' } as const;

function confirmAction(title: string, message: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(`${title}\n\n${message}`) ?? true) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Annuler', style: 'cancel' },
    { text: 'Confirmer', style: 'destructive', onPress: onConfirm },
  ]);
}

/** Paramètres de l'appareil : serveur, identité, adresse du serveur, désappairage. */
export default function SettingsScreen() {
  const { config, session, counts, switchServerUrl, refreshDevice, forgetServer } = useAppState();
  const router = useRouter();
  const [address, setAddress] = useState('');
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const change = async (url: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await switchServerUrl(url);
      setMessage({ tone: 'success', text: `Adresse du serveur : ${url}` });
      setAddress('');
    } catch (e) {
      setMessage({ tone: 'danger', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const check = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const self = await refreshDevice();
      setMessage(self ? { tone: 'success', text: `État de l’appareil sur le serveur : ${STATUS_LABELS[self.status]}` } : { tone: 'danger', text: 'Appareil révoqué.' });
    } catch (e) {
      setMessage({ tone: 'danger', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const forget = () => {
    const pendingTotal = counts.pending + counts.pendingOtherUsers;
    confirmAction(
      'Oublier ce serveur ?',
      pendingTotal > 0
        ? `${pendingTotal} saisie(s) n’ont pas encore été envoyées : elles resteront sur l’appareil mais ne pourront partir qu’après un nouvel appairage avec ce même serveur.`
        : 'L’appareil devra être appairé de nouveau pour être utilisé.',
      () => void forgetServer().then(() => router.replace('/appairage')),
    );
  };

  return (
    <Screen testID="screen-settings">
      <Title>Paramètres de l’appareil</Title>
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
      <Card>
        <Subtitle>Appareil</Subtitle>
        <KeyValue label="Nom" value={config?.deviceName ?? '—'} />
        <KeyValue label="Type" value={config ? (config.kind === 'TABLET' ? 'Tablette' : 'Téléphone') : '—'} />
        <KeyValue label="État" value={config ? STATUS_LABELS[config.status] : 'Non appairé'} testID="settings-status" />
        <KeyValue label="Appairé le" value={formatDateTime(config?.pairedAt)} />
        <KeyValue label="Version de l’application" value={APP_VERSION} />
        <KeyValue label="Officiel connecté" value={session?.user.displayName ?? '—'} />
      </Card>

      {config ? (
        <>
          <Card>
            <Subtitle>Serveur</Subtitle>
            <KeyValue label="Adresse utilisée" value={config.serverUrl} testID="settings-server" />
            <KeyValue label="Identifiant du serveur" value={config.serverId.slice(0, 8)} />
            {config.serverUrls.filter((u) => u !== config.serverUrl).length ? (
              <>
                <Body muted>Autres adresses connues de ce serveur (si l’ordinateur a changé de réseau) :</Body>
                <Row>
                  {config.serverUrls
                    .filter((u) => u !== config.serverUrl)
                    .map((u) => (
                      <Button key={u} label={u} variant="outline" disabled={busy} onPress={() => void change(u)} />
                    ))}
                </Row>
              </>
            ) : null}
            <Field label="Nouvelle adresse du même serveur" placeholder="192.168.1.20:4000" value={address} onChangeText={setAddress} keyboardType="url" />
            <Row>
              <Button label="Utiliser cette adresse" disabled={busy || !address.trim()} onPress={() => void change(address)} />
              <Button label="Vérifier l’appareil" variant="outline" disabled={busy} onPress={() => void check()} />
            </Row>
          </Card>
          <Card>
            <Subtitle>Désappairer</Subtitle>
            <Body muted>Efface l’adresse du serveur, le secret de l’appareil et la session. L’historique local est conservé.</Body>
            <Button label="Oublier ce serveur" variant="danger" onPress={forget} testID="settings-forget" />
          </Card>
        </>
      ) : null}
      <Body muted>
        Les données restent sur le réseau local : l’application ne contacte aucun service sur Internet.
      </Body>
    </Screen>
  );
}
