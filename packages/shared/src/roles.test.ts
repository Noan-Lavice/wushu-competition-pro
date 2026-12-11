import { describe, expect, it } from 'vitest';
import { ALL_PERMISSION_CODES, PERMISSION_DEFINITIONS } from './permissions.js';
import { SYSTEM_ROLE_CODES, SYSTEM_ROLES } from './roles.js';

describe('catalogue des permissions', () => {
  it('a des codes uniques et tous décrits', () => {
    const codes = PERMISSION_DEFINITIONS.map((d) => d.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect([...codes].sort()).toEqual([...ALL_PERMISSION_CODES].sort());
  });

  it('respecte le format module.action', () => {
    for (const code of ALL_PERMISSION_CODES) {
      expect(code).toMatch(/^[a-z_]+(\.[a-z_]+)+$/);
    }
  });
});

describe('rôles système', () => {
  it('définit les 12 rôles du cahier des charges', () => {
    expect(SYSTEM_ROLES).toHaveLength(12);
    expect(SYSTEM_ROLES.map((r) => r.code).sort()).toEqual(Object.values(SYSTEM_ROLE_CODES).sort());
  });

  it("n'utilise que des permissions existantes, sans doublon", () => {
    for (const role of SYSTEM_ROLES) {
      for (const permission of role.permissions) {
        expect(ALL_PERMISSION_CODES).toContain(permission);
      }
      expect(new Set(role.permissions).size, `doublon dans ${role.code}`).toBe(role.permissions.length);
      expect(role.allowedScopes.length).toBeGreaterThan(0);
    }
  });

  it("réserve system.admin au rôle administrateur, en périmètre global", () => {
    for (const role of SYSTEM_ROLES) {
      if (role.code === 'ADMIN') {
        expect(role.permissions).toContain('system.admin');
        expect(role.allowedScopes).toEqual(['GLOBAL']);
      } else {
        expect(role.permissions).not.toContain('system.admin');
      }
    }
  });
});
