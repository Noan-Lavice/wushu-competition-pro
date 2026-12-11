import { describe, expect, it } from 'vitest';
import {
  assignRoleSchema,
  changePasswordSchema,
  createRoleSchema,
  createUserSchema,
  loginSchema,
  passwordSchema,
} from './index.js';

describe('passwordSchema', () => {
  it('refuse un mot de passe trop court', () => {
    expect(passwordSchema.safeParse('abc123').success).toBe(false);
  });
  it('exige lettres et chiffres', () => {
    expect(passwordSchema.safeParse('abcdefghijkl').success).toBe(false);
    expect(passwordSchema.safeParse('123456789012').success).toBe(false);
    expect(passwordSchema.safeParse('Sanda2026Taolu').success).toBe(true);
  });
});

describe('loginSchema', () => {
  it("normalise l'identifiant et applique le client web par défaut", () => {
    const parsed = loginSchema.parse({ username: '  Admin ', password: 'x' });
    expect(parsed.username).toBe('admin');
    expect(parsed.client).toBe('web');
  });
});

describe('changePasswordSchema', () => {
  it("refuse un nouveau mot de passe identique à l'ancien", () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: 'Sanda2026Taolu',
      newPassword: 'Sanda2026Taolu',
    });
    expect(result.success).toBe(false);
  });
});

describe('createUserSchema', () => {
  it('accepte un compte valide et transforme un e-mail vide en absent', () => {
    const parsed = createUserSchema.parse({
      username: 'juge.taolu-01',
      displayName: 'Juge 1',
      email: '',
      password: 'Juge2026Aire1',
    });
    expect(parsed.email).toBeUndefined();
    expect(parsed.mustChangePassword).toBe(true);
  });
  it('refuse un identifiant avec espaces ou accents', () => {
    expect(
      createUserSchema.safeParse({ username: 'jean é', displayName: 'J', password: 'Juge2026Aire1' }).success,
    ).toBe(false);
  });
});

describe('assignRoleSchema', () => {
  it("exige la compétition pour une attribution d'aire", () => {
    const result = assignRoleSchema.safeParse({
      roleCode: 'ARENA_MANAGER',
      arenaId: '0190f1c4-7b0a-7cc1-9a51-3c1a2b3c4d5e',
    });
    expect(result.success).toBe(false);
  });
});

describe('createRoleSchema', () => {
  it('refuse une permission inconnue', () => {
    const result = createRoleSchema.safeParse({
      code: 'CHRONO',
      label: 'Chronométreur',
      allowedScopes: ['ARENA'],
      permissions: ['matches.timer.control', 'inexistante.permission'],
    });
    expect(result.success).toBe(false);
  });
  it('met le code en majuscules', () => {
    const parsed = createRoleSchema.parse({
      code: 'chrono_aire',
      label: 'Chronométreur',
      allowedScopes: ['ARENA'],
      permissions: ['matches.timer.control'],
    });
    expect(parsed.code).toBe('CHRONO_AIRE');
  });
});
