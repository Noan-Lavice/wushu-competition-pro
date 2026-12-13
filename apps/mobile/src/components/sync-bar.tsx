import { useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useAppState } from '../state/app-state';
import { colors } from './ui';

/**
 * Bandeau d'état toujours visible : connexion au serveur et saisies en attente.
 * Un appui ouvre l'écran de synchronisation.
 */
export function SyncBar() {
  const { realtime, counts, sync } = useAppState();
  const router = useRouter();
  const offline = !realtime.connected;
  const pending = counts.pending;
  const attention = counts.needsAttention;
  const tone = attention > 0 ? colors.danger : offline || pending > 0 ? colors.warning : colors.success;
  const parts: string[] = [offline ? 'Hors connexion' : 'Connecté au serveur'];
  if (pending > 0) parts.push(`${pending} saisie(s) en attente d’envoi`);
  else if (!offline) parts.push('tout est envoyé');
  if (attention > 0) parts.push(`${attention} refusée(s) à voir`);
  if (sync.status === 'syncing') parts.push('envoi…');
  return (
    <Pressable
      onPress={() => router.push('/synchronisation')}
      accessibilityRole="button"
      accessibilityLabel={`État de synchronisation : ${parts.join(', ')}`}
      testID="sync-bar"
    >
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, borderWidth: 1, borderColor: tone, paddingHorizontal: 12, paddingVertical: 8 }}
      >
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: tone }} />
        <Text style={{ color: colors.text, fontSize: 14, flex: 1 }} testID="sync-bar-text">
          {parts.join(' · ')}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 13 }}>Détails ›</Text>
      </View>
    </Pressable>
  );
}
