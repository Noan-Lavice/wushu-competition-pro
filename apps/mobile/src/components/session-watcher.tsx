import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useAppState } from '../state/app-state';

/**
 * Quand le serveur ferme la session (appareil révoqué, session expirée ou
 * fermée par un administrateur), on revient à l'aiguillage, qui mène à
 * l'écran de connexion avec le message d'explication — même si l'officiel
 * regardait un écran accessible sans connexion (historique, synchronisation).
 * La file d'attente locale n'est pas touchée.
 */
export function SessionWatcher() {
  const { sessionEndedCount } = useAppState();
  const router = useRouter();
  const seen = useRef(sessionEndedCount);
  useEffect(() => {
    if (sessionEndedCount === seen.current) return;
    seen.current = sessionEndedCount;
    // Pile vidée : on ne revient pas par « retour » sur un écran de la session fermée.
    if (router.canDismiss()) router.dismissAll();
    router.replace('/');
  }, [sessionEndedCount, router]);
  return null;
}
