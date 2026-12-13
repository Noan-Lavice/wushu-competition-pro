import { useRouter } from 'expo-router';
import { RequireSession } from '../src/components/require-session';
import { Body, Button, Card, ErrorText, Loading, Screen, Subtitle, Title } from '../src/components/ui';
import { useMyArenas } from '../src/state/queries';

/** Sélection de la compétition (parmi celles où l'officiel a une affectation). */
function Competitions() {
  const router = useRouter();
  const arenas = useMyArenas();
  const competitions = new Map<string, { name: string; arenas: number }>();
  for (const a of arenas.data ?? []) {
    const entry = competitions.get(a.competitionId) ?? { name: a.competitionName, arenas: 0 };
    entry.arenas += 1;
    competitions.set(a.competitionId, entry);
  }
  return (
    <Screen testID="screen-competitions">
      <Title>Compétitions</Title>
      {arenas.isLoading ? <Loading /> : null}
      <ErrorText error={arenas.error} />
      {[...competitions.entries()].map(([id, c]) => (
        <Card key={id}>
          <Subtitle>{c.name}</Subtitle>
          <Body muted>{c.arenas} aire(s) où vous êtes affecté(e)</Body>
          <Button label="Choisir" onPress={() => router.push({ pathname: '/aires', params: { competition: id } })} />
        </Card>
      ))}
    </Screen>
  );
}

export default function CompetitionsScreen() {
  return (
    <RequireSession>
      <Competitions />
    </RequireSession>
  );
}
