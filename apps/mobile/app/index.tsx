import { Redirect } from 'expo-router';
import { Banner, Loading, Screen, Title } from '../src/components/ui';
import { useAppState } from '../src/state/app-state';

/** Aiguillage au démarrage : appairage, attente d'autorisation, connexion ou tableau de bord. */
export default function Index() {
  const { ready, startupError, config, session } = useAppState();
  if (!ready) {
    return (
      <Screen noHeader>
        <Loading label="Ouverture de la base locale…" />
      </Screen>
    );
  }
  if (startupError) {
    return (
      <Screen noHeader>
        <Title>Wushu Competition Pro</Title>
        <Banner tone="danger" title="Démarrage impossible">
          {`Les données locales de l'application (base et stockage sécurisé) n'ont pas pu être ouvertes : ${startupError}`}
        </Banner>
      </Screen>
    );
  }
  if (!config || config.status === 'REVOKED') return <Redirect href="/appairage" />;
  if (config.status === 'PENDING') return <Redirect href="/attente" />;
  if (!session) return <Redirect href="/connexion" />;
  if (session.user.mustChangePassword) return <Redirect href="/mot-de-passe" />;
  return <Redirect href="/accueil" />;
}
