import { getSystemRole, hasPermissionAnywhere, type PermissionGrant } from '@wcp/shared';
import { describe, expect, it } from 'vitest';
import { passwordSchema } from '@wcp/validation';
import { ApiError, buildUrl, firstErrorPerField } from './api';
import { describeUserAgent, formatDuration } from './format';
import { visibleNavigation } from './navigation';

function grantsFor(roleCode: string): PermissionGrant[] {
  const role = getSystemRole(roleCode)!;
  return [{ roleCode, permissions: role.permissions, competitionId: null, arenaId: null }];
}

describe('visibleNavigation', () => {
  it("montre toute l'administration à l'administrateur", () => {
    const grants = grantsFor('ADMIN');
    const nav = visibleNavigation((p) => hasPermissionAnywhere(grants, p));
    const admin = nav.find((s) => s.title === 'Administration');
    expect(admin?.items.map((i) => i.href)).toContain('/utilisateurs');
    expect(admin?.items.map((i) => i.href)).toContain('/systeme');
  });

  it("masque l'administration à un juge", () => {
    const grants = grantsFor('VIEWER');
    const nav = visibleNavigation((p) => hasPermissionAnywhere(grants, p));
    expect(nav.find((s) => s.title === 'Administration')).toBeUndefined();
    expect(nav[0]?.items[0]?.href).toBe('/');
  });
});

describe('api helpers', () => {
  it('construit les URL en ignorant les paramètres vides', () => {
    expect(buildUrl('/users', { page: 2, search: '', isActive: undefined })).toBe('/api/users?page=2');
  });

  it('expose les erreurs de validation par champ', () => {
    const error = new ApiError(400, 'Données invalides', [{ path: 'username', message: 'Trop court' }]);
    expect(error.fieldErrors).toEqual({ username: 'Trop court' });
  });

  it("garde la première erreur d'un champ (la longueur avant la composition)", () => {
    const parsed = passwordSchema.safeParse('court');
    expect(parsed.success).toBe(false);
    const errors = firstErrorPerField(parsed.error!.issues.map((i) => ({ ...i, path: ['newPassword'] })));
    expect(errors.newPassword).toContain('au moins 10 caractères');
  });
});

describe('format', () => {
  it('résume les agents utilisateurs', () => {
    expect(describeUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36')).toBe('Chrome · Windows');
    expect(describeUserAgent(null)).toBe('Inconnu');
  });
  it('formate une durée', () => {
    expect(formatDuration(90_000)).toBe('1 j 1 h');
    expect(formatDuration(3_700)).toBe('1 h 1 min');
  });
});
