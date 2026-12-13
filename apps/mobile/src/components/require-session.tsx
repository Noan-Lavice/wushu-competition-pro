import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';
import { useAppState } from '../state/app-state';
import { Loading, Screen } from './ui';

/** Affiche l'écran seulement si un officiel est connecté sur un appareil autorisé. */
export function RequireSession({ children }: { children: ReactNode }) {
  const { ready, config, session } = useAppState();
  if (!ready) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }
  if (!config || config.status !== 'AUTHORIZED' || !session) return <Redirect href="/" />;
  if (session.user.mustChangePassword) return <Redirect href="/mot-de-passe" />;
  return <>{children}</>;
}
