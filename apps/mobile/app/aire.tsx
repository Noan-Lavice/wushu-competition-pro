import { PERMISSIONS } from '@wcp/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { RequireSession } from '../src/components/require-session';
import { SyncBar } from '../src/components/sync-bar';
import { Banner, Body, Button, Card, ErrorText, Loading, Screen, Subtitle, Title } from '../src/components/ui';
import { usePermissions } from '../src/state/permissions';
import { functionsLabel, useMyArenas } from '../src/state/queries';

interface Entry {
  key: string;
  label: string;
  description: string;
  pathname: '/sanda' | '/chronometre' | '/validation' | '/taolu' | '/taolu-arbitre';
  mode?: 'JUDGE' | 'REFEREE';
  offline: boolean;
}

/** Écran d'une aire : les outils correspondant aux fonctions de l'officiel. */
function Arena() {
  const { competition, aire } = useLocalSearchParams<{ competition: string; aire: string }>();
  const router = useRouter();
  const arenas = useMyArenas();
  const can = usePermissions();
  const arena = arenas.data?.find((a) => a.arenaId === aire && a.competitionId === competition);

  if (arenas.isLoading) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }
  if (!arena) {
    return (
      <Screen>
        <ErrorText error={arenas.error} />
        <Banner tone="warning">Vous n’avez plus d’affectation sur cette aire.</Banner>
      </Screen>
    );
  }

  const ctx = { competitionId: competition, arenaId: aire };
  const has = (fn: string) => arena.functions.some((f) => f.function === fn);
  const entries: Entry[] = [];
  if (has('SANDA_JUDGE') && can(PERMISSIONS.MATCHES_JUDGE_DECISION, ctx)) {
    entries.push({ key: 'judge', label: 'Pupitre de juge Sanda', description: 'Saisie des points de votre feuille de juge.', pathname: '/sanda', mode: 'JUDGE', offline: true });
  }
  if ((has('CENTRAL_REFEREE') || has('TABLE_SECRETARY')) && can(PERMISSIONS.MATCHES_EVENTS_RECORD, ctx)) {
    entries.push({
      key: 'referee',
      label: 'Saisies de l’arbitre et de la table',
      description: 'Chutes, avertissements, pénalités : comptés sur toutes les feuilles.',
      pathname: '/sanda',
      mode: 'REFEREE',
      offline: true,
    });
  }
  if (can(PERMISSIONS.MATCHES_TIMER_CONTROL, ctx)) {
    entries.push({ key: 'clock', label: 'Chronomètre', description: 'Pilotage du chronomètre officiel (tenu par le serveur).', pathname: '/chronometre', offline: false });
  }
  if (can(PERMISSIONS.MATCHES_EVENTS_VALIDATE, ctx) || can(PERMISSIONS.MATCHES_RESULT_VALIDATE, ctx)) {
    entries.push({ key: 'validate', label: 'Validation Sanda', description: 'Validation des saisies et du résultat du combat.', pathname: '/validation', offline: false });
  }
  if (has('TAOLU_JUDGE') && can(PERMISSIONS.TAOLU_SCORES_SUBMIT, ctx)) {
    entries.push({ key: 'taolu', label: 'Notation Taolu', description: 'Saisie de votre note sur le passage en cours.', pathname: '/taolu', offline: true });
  }
  if (can(PERMISSIONS.TAOLU_DEDUCTIONS_RECORD, ctx) || can(PERMISSIONS.TAOLU_SCORES_VALIDATE, ctx)) {
    entries.push({ key: 'head', label: 'Juge-arbitre Taolu', description: 'Déductions, contrôle des notes et validation du passage.', pathname: '/taolu-arbitre', offline: false });
  }

  return (
    <Screen testID="screen-arena">
      <Title>{arena.arenaName}</Title>
      <Body muted>
        {arena.competitionName} · {functionsLabel(arena)}
      </Body>
      <SyncBar />
      {entries.length === 0 ? (
        <Banner tone="info">Aucun outil de saisie ne correspond à vos fonctions sur cette aire.</Banner>
      ) : (
        entries.map((e) => (
          <Card key={e.key}>
            <Subtitle>{e.label}</Subtitle>
            <Body muted>{e.description}</Body>
            <Body muted>{e.offline ? 'Fonctionne aussi hors connexion : les saisies attendent le retour du réseau.' : 'Connexion au serveur obligatoire.'}</Body>
            <View>
              <Button
                label="Ouvrir"
                onPress={() => router.push({ pathname: e.pathname, params: { competition, aire, ...(e.mode ? { mode: e.mode } : {}) } })}
                testID={`tool-${e.key}`}
              />
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

export default function ArenaScreen() {
  return (
    <RequireSession>
      <Arena />
    </RequireSession>
  );
}
