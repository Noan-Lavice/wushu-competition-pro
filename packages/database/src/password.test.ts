import { describe, expect, it } from 'vitest';
import { hashPassword, needsRehash, verifyPassword } from './password.js';

describe('mots de passe (Argon2id)', () => {
  it('vérifie le bon mot de passe et refuse un mauvais', async () => {
    const hashed = await hashPassword('Wushu2026Secret');
    expect(hashed.startsWith('$argon2id$')).toBe(true);
    expect(hashed).not.toContain('Wushu2026Secret');
    await expect(verifyPassword(hashed, 'Wushu2026Secret')).resolves.toBe(true);
    await expect(verifyPassword(hashed, 'wushu2026secret')).resolves.toBe(false);
  });

  it('produit un sel différent à chaque hachage', async () => {
    const [a, b] = await Promise.all([hashPassword('MemeMotDePasse1'), hashPassword('MemeMotDePasse1')]);
    expect(a).not.toBe(b);
  });

  it('refuse un hash illisible sans lever d’erreur', async () => {
    await expect(verifyPassword('pas-un-hash', 'peu importe')).resolves.toBe(false);
  });

  it('demande un nouveau hachage si les paramètres sont plus faibles', async () => {
    expect(needsRehash(await hashPassword('Wushu2026Secret'))).toBe(false);
    expect(needsRehash('$argon2id$v=19$m=4096,t=1,p=1$c2FsdA$aGFzaA')).toBe(true);
    expect(needsRehash('$2b$10$abcdefghijklmnopqrstuv')).toBe(true);
  });
});
