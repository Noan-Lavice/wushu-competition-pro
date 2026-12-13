import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionWatcher } from '../src/components/session-watcher';
import { colors } from '../src/components/ui';
import { AppStateProvider } from '../src/state/app-state';

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, staleTime: 5_000, refetchOnWindowFocus: false },
          mutations: { retry: 0 },
        },
      }),
  );
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AppStateProvider>
          <StatusBar style="light" />
          <SessionWatcher />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: colors.card },
              headerTintColor: colors.text,
              headerTitleStyle: { fontWeight: '700' },
              contentStyle: { backgroundColor: colors.background },
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="appairage" options={{ title: 'Appairage' }} />
            <Stack.Screen name="attente" options={{ title: 'Autorisation', headerBackVisible: false }} />
            <Stack.Screen name="connexion" options={{ title: 'Connexion', headerBackVisible: false }} />
            <Stack.Screen name="mot-de-passe" options={{ title: 'Nouveau mot de passe', headerBackVisible: false }} />
            <Stack.Screen name="accueil" options={{ title: 'Tableau de bord', headerBackVisible: false }} />
            <Stack.Screen name="competitions" options={{ title: 'Compétitions' }} />
            <Stack.Screen name="aires" options={{ title: 'Aires' }} />
            <Stack.Screen name="aire" options={{ title: 'Aire' }} />
            <Stack.Screen name="sanda" options={{ title: 'Arbitrage Sanda' }} />
            <Stack.Screen name="chronometre" options={{ title: 'Chronomètre' }} />
            <Stack.Screen name="validation" options={{ title: 'Validation' }} />
            <Stack.Screen name="taolu" options={{ title: 'Notation Taolu' }} />
            <Stack.Screen name="taolu-arbitre" options={{ title: 'Juge-arbitre Taolu' }} />
            <Stack.Screen name="historique" options={{ title: 'Historique' }} />
            <Stack.Screen name="synchronisation" options={{ title: 'Synchronisation' }} />
            <Stack.Screen name="parametres" options={{ title: 'Paramètres de l’appareil' }} />
          </Stack>
        </AppStateProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
