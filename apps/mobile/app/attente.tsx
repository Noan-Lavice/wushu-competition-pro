import { Redirect, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Banner, Body, Button, Card, KeyValue, Loading, Screen, Title } from '../src/components/ui';
import { errorMessage } from '../src/lib/api';
import { useAppState } from '../src/state/app-state';

/** Appareil enregistré à la main : il attend qu'un administrateur l'autorise. */
export default function WaitingScreen() {
  const { config, refreshDevice, forgetServer } = useAppState();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (config?.status !== 'PENDING') return;
    const check = async () => {
      try {
        await refreshDevice();
        setError(null);
      } catch (e) {
        setError(errorMessage(e));
      }
    };
    void check();
    const timer = setInterval(() => void check(), 5_000);
    return () => clearInterval(timer);
  }, [config?.status, refreshDevice]);

  if (!config) return <Redirect href="/appairage" />;
  if (config.status === 'AUTHORIZED') return <Redirect href="/connexion" />;
  if (config.status === 'REVOKED') return <Redirect href="/appairage" />;

  return (
    <Screen testID="screen-waiting">
      <Title>En attente d’autorisation</Title>
      <Body>
        Demandez à un administrateur d’autoriser « {config.deviceName} » dans le menu Appareils de l’interface web. Cet écran se met à
        jour tout seul.
      </Body>
      <Card>
        <KeyValue label="Serveur" value={config.serverUrl} />
        <KeyValue label="Appareil" value={config.deviceName} />
      </Card>
      <Loading label="Vérification toutes les 5 secondes…" />
      {error ? <Banner tone="warning">{`Serveur injoignable pour le moment : ${error}`}</Banner> : null}
      <Button
        label="Annuler et recommencer l’appairage"
        variant="outline"
        onPress={() => {
          void forgetServer().then(() => router.replace('/appairage'));
        }}
      />
    </Screen>
  );
}
