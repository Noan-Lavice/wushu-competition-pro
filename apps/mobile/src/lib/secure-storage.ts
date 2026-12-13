import * as SecureStore from 'expo-secure-store';

/**
 * Stockage chiffré du système (Keychain sur iOS, Keystore sur Android) : secret
 * de l'appareil, adresse du serveur, jeton de session.
 */
export async function getSecureItem(key: string): Promise<string | null> {
  return SecureStore.getItemAsync(key);
}

export async function setSecureItem(key: string, value: string): Promise<void> {
  await SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
}

export async function deleteSecureItem(key: string): Promise<void> {
  await SecureStore.deleteItemAsync(key);
}
