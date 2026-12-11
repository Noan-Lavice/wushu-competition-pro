import { hash, verify } from '@node-rs/argon2';

/**
 * Hachage des mots de passe avec Argon2id (algorithme par défaut de
 * @node-rs/argon2), paramètres recommandés par l'OWASP : 19 Mio, 2 itérations,
 * 1 fil. Binaire précompilé pour Windows, macOS et Linux : aucune compilation
 * native n'est nécessaire à l'installation.
 */
const OPTIONS = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export async function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    // Hash illisible ou corrompu : on refuse sans divulguer la cause.
    return false;
  }
}

/** Indique si le hash a été produit avec des paramètres plus faibles qu'aujourd'hui. */
export function needsRehash(passwordHash: string): boolean {
  const match = /^\$argon2id\$v=\d+\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(passwordHash);
  if (!match) return true;
  const [, m, t] = match;
  return Number(m) < OPTIONS.memoryCost || Number(t) < OPTIONS.timeCost;
}
