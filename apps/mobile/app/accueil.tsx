import { useRouter } from 'expo-router';
import { Alert, Platform, View } from 'react-native';
import { RequireSession } from '../src/components/require-session';
import { SyncBar } from '../src/components/sync-bar';
import { Badge, Banner, Body, Button, Card, ErrorText, Loading, Row, Screen, Subtitle, Title } from '../src/components/ui';
import { isOfflineError } from '../src/lib/api';
import { useAppState } from '../src/state/app-state';
import { functionsLabel, useMyArenas } from '../src/state/queries';

function Dashboard() {
  const { session, config, logout, counts } = useAppState();
  const router = useRouter();
  const arenas = useMyArenas();
  const user = session!.user;
  const mine = arenas.data ?? [];
  const competitions = [...new Map(mine.map((a) => [a.competitionId, a.competitionName])).entries()];
  // Appareil appairé pour une aire : elle est proposée en premier.
  const sorted = [...mine].sort((a, b) => Number(b.arenaId === config?.arenaId) - Number(a.arenaId === config?.arenaId));

  const doLogout = () => {
    const go = () => void logout().then(() => router.replace('/connexion'));
    if (counts.pending === 0) return go();
    const message = `${counts.pending} saisie(s) ne sont pas encore envoyées. Elles restent sur l’appareil et partiront à votre prochaine connexion ici.`;
    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(`${message}\n\nSe déconnecter quand même ?`) ?? true) go();
      return;
    }
    Alert.alert('Saisies en attente', message, [
      { text: 'Rester connecté', style: 'cancel' },
      { text: 'Se déconnecter', style: 'destructive', onPress: go },
    ]);
  };

  return (
    <Screen testID="screen-dashboard">
      <Title>Bonjour {user.displayName}</Title>
      <SyncBar />
      {config?.arenaName || config?.competitionName ? (
        <Body muted>
          Appareil prévu pour : {[config.competitionName, config.arenaName].filter(Boolean).join(' · ')}
        </Body>
      ) : null}

      <Subtitle>Mes aires</Subtitle>
      {arenas.isLoading ? <Loading /> : null}
      {arenas.error ? (
        isOfflineError(arenas.error) ? (
          <Banner tone="warning">Serveur injoignable : la liste des aires sera mise à jour au retour du réseau.</Banner>
        ) : (
          <ErrorText error={arenas.error} />
        )
      ) : null}
      {arenas.data && mine.length === 0 ? (
        <Banner tone="info" title="Aucune affectation">
          Vous n’êtes affecté(e) à aucune aire. Demandez au responsable de la compétition de vous ajouter au jury d’une aire.
        </Banner>
      ) : null}
      {sorted.map((arena) => (
        <Card key={`${arena.competitionId}-${arena.arenaId}`} testID={`arena-${arena.arenaName}`}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Subtitle>{arena.arenaName}</Subtitle>
            {arena.arenaId === config?.arenaId ? <Badge label="Aire de cet appareil" tone="success" /> : null}
          </Row>
          <Body muted>{arena.competitionName}</Body>
          <Body>{functionsLabel(arena)}</Body>
          <Button
            label="Ouvrir"
            onPress={() => router.push({ pathname: '/aire', params: { competition: arena.competitionId, aire: arena.arenaId } })}
            testID={`open-arena-${arena.arenaName}`}
          />
        </Card>
      ))}

      {competitions.length > 1 ? (
        <Button label="Choisir par compétition" variant="outline" onPress={() => router.push('/competitions')} />
      ) : null}

      <View style={{ gap: 10, marginTop: 8 }}>
        <Button label="Historique des saisies" variant="outline" onPress={() => router.push('/historique')} testID="nav-history" />
        <Button label="État de synchronisation" variant="outline" onPress={() => router.push('/synchronisation')} testID="nav-sync" />
        <Button label="Paramètres de l’appareil" variant="outline" onPress={() => router.push('/parametres')} testID="nav-settings" />
        <Button label="Se déconnecter" variant="ghost" onPress={doLogout} testID="logout" />
      </View>
    </Screen>
  );
}

export default function DashboardScreen() {
  return (
    <RequireSession>
      <Dashboard />
    </RequireSession>
  );
}
