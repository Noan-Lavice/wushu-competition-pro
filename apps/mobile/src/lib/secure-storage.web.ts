/**
 * Version navigateur (tests automatisés uniquement) : localStorage, qui n'est
 * PAS chiffré. L'application installée utilise le stockage sécurisé du système.
 */
export async function getSecureItem(key: string): Promise<string | null> {
  return globalThis.localStorage?.getItem(key) ?? null;
}

export async function setSecureItem(key: string, value: string): Promise<void> {
  globalThis.localStorage?.setItem(key, value);
}

export async function deleteSecureItem(key: string): Promise<void> {
  globalThis.localStorage?.removeItem(key);
}
