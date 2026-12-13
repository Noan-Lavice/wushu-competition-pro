import { useLocalSearchParams, useRouter } from 'expo-router';
import { RequireSession } from '../src/components/require-session';
import { Body, Button, Card, ErrorText, Loading, Screen, Subtitle, Title } from '../src/components/ui';
import { functionsLabel, useMyArenas } from '../src/state/queries';

/** Sélection de l'aire dans une compétition. */
function Arenas() {
  const { competition } = useLocalSearchParams<{ competition: string }>();
  const router = useRouter();
  const arenas = useMyArenas();
  const list = (arenas.data ?? []).filter((a) => a.competitionId === competition);
  return (
    <Screen testID="screen-arenas">
      <Title>{list[0]?.competitionName ?? 'Aires'}</Title>
      {arenas.isLoading ? <Loading /> : null}
      <ErrorText error={arenas.error} />
      {list.map((a) => (
        <Card key={a.arenaId}>
          <Subtitle>{a.arenaName}</Subtitle>
          <Body muted>{functionsLabel(a)}</Body>
          <Button label="Ouvrir" onPress={() => router.push({ pathname: '/aire', params: { competition: a.competitionId, aire: a.arenaId } })} />
        </Card>
      ))}
    </Screen>
  );
}

export default function ArenasScreen() {
  return (
    <RequireSession>
      <Arenas />
    </RequireSession>
  );
}
