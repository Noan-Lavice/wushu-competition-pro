import { describe, expect, it } from 'vitest';
import {
  hasPermission,
  hasPermissionAnywhere,
  isSystemAdmin,
  missingPermissionsToGrant,
  type PermissionGrant,
} from './access.js';
import { PERMISSIONS as P } from './permissions.js';
import { getSystemRole } from './roles.js';

const COMP_A = 'comp-a';
const COMP_B = 'comp-b';
const ARENA_A1 = 'arena-a1';
const ARENA_A2 = 'arena-a2';

function grant(
  roleCode: string,
  scope: { competitionId?: string; arenaId?: string } = {},
): PermissionGrant {
  const role = getSystemRole(roleCode);
  if (!role) throw new Error(`rôle inconnu ${roleCode}`);
  return {
    roleCode,
    permissions: role.permissions,
    competitionId: scope.competitionId ?? null,
    arenaId: scope.arenaId ?? null,
  };
}

describe('hasPermission', () => {
  it('donne tout à un administrateur global', () => {
    const grants = [grant('ADMIN')];
    expect(hasPermission(grants, P.USERS_MANAGE)).toBe(true);
    expect(hasPermission(grants, P.MATCHES_TIMER_CONTROL, { competitionId: COMP_A, arenaId: ARENA_A1 })).toBe(true);
    expect(isSystemAdmin(grants)).toBe(true);
  });

  it('refuse tout à un utilisateur sans rôle', () => {
    expect(hasPermission([], P.COMPETITIONS_READ, { competitionId: COMP_A })).toBe(false);
    expect(isSystemAdmin([])).toBe(false);
  });

  it("limite un organisateur de compétition à sa compétition", () => {
    const grants = [grant('ORGANIZER', { competitionId: COMP_A })];
    expect(hasPermission(grants, P.COMPETITIONS_MANAGE, { competitionId: COMP_A })).toBe(true);
    expect(hasPermission(grants, P.COMPETITIONS_MANAGE, { competitionId: COMP_B })).toBe(false);
    // S'applique aussi aux aires de sa compétition
    expect(hasPermission(grants, P.ARENAS_MANAGE, { competitionId: COMP_A, arenaId: ARENA_A1 })).toBe(true);
  });

  it("n'accorde pas d'action globale via un rôle limité à une compétition", () => {
    const grants = [grant('ORGANIZER', { competitionId: COMP_A })];
    // Créer un compte est une action globale
    expect(hasPermission(grants, P.USERS_MANAGE)).toBe(false);
    expect(hasPermissionAnywhere(grants, P.USERS_MANAGE)).toBe(true);
    expect(isSystemAdmin(grants)).toBe(false);
  });

  it("limite un responsable d'aire à son aire pour les actions", () => {
    const grants = [grant('ARENA_MANAGER', { competitionId: COMP_A, arenaId: ARENA_A1 })];
    expect(hasPermission(grants, P.MATCHES_MANAGE, { competitionId: COMP_A, arenaId: ARENA_A1 })).toBe(true);
    expect(hasPermission(grants, P.MATCHES_MANAGE, { competitionId: COMP_A, arenaId: ARENA_A2 })).toBe(false);
    // Pas d'action au niveau de toute la compétition
    expect(hasPermission(grants, P.MATCHES_MANAGE, { competitionId: COMP_A })).toBe(false);
  });

  it("autorise la lecture au niveau de la compétition pour une attribution d'aire", () => {
    const grants = [grant('TAOLU_JUDGE', { competitionId: COMP_A, arenaId: ARENA_A1 })];
    expect(hasPermission(grants, P.COMPETITIONS_READ, { competitionId: COMP_A })).toBe(true);
    expect(hasPermission(grants, P.COMPETITIONS_READ, { competitionId: COMP_B })).toBe(false);
  });

  it('ne donne à un juge Taolu ni la validation ni le Sanda', () => {
    const grants = [grant('TAOLU_JUDGE', { competitionId: COMP_A })];
    expect(hasPermission(grants, P.TAOLU_SCORES_SUBMIT, { competitionId: COMP_A })).toBe(true);
    expect(hasPermission(grants, P.TAOLU_SCORES_VALIDATE, { competitionId: COMP_A })).toBe(false);
    expect(hasPermission(grants, P.MATCHES_EVENTS_RECORD, { competitionId: COMP_A })).toBe(false);
  });

  it('ne donne aucune modification au rôle consultation seule', () => {
    const grants = [grant('VIEWER')];
    const role = getSystemRole('VIEWER');
    expect(role?.permissions.every((p) => p.endsWith('.read'))).toBe(true);
    expect(hasPermission(grants, P.RESULTS_READ, { competitionId: COMP_A })).toBe(true);
    expect(hasPermission(grants, P.RESULTS_PUBLISH, { competitionId: COMP_A })).toBe(false);
  });

  it('cumule plusieurs attributions', () => {
    const grants = [
      grant('WEIGHIN_OFFICER', { competitionId: COMP_A }),
      grant('SANDA_JUDGE', { competitionId: COMP_B }),
    ];
    expect(hasPermission(grants, P.WEIGHINS_RECORD, { competitionId: COMP_A })).toBe(true);
    expect(hasPermission(grants, P.WEIGHINS_RECORD, { competitionId: COMP_B })).toBe(false);
    expect(hasPermission(grants, P.MATCHES_JUDGE_DECISION, { competitionId: COMP_B })).toBe(true);
  });
});

describe('missingPermissionsToGrant (anti-escalade)', () => {
  it("permet à l'administrateur d'attribuer n'importe quel rôle", () => {
    const admin = [grant('ADMIN')];
    const role = getSystemRole('ORGANIZER')!;
    expect(missingPermissionsToGrant(admin, role.permissions, {})).toEqual([]);
  });

  it("empêche un organisateur d'attribuer le rôle administrateur", () => {
    const organizer = [grant('ORGANIZER')];
    const admin = getSystemRole('ADMIN')!;
    expect(missingPermissionsToGrant(organizer, admin.permissions, {})).toContain(P.SYSTEM_ADMIN);
  });

  it("permet à un organisateur de compétition d'attribuer un rôle de juge dans sa compétition seulement", () => {
    const organizer = [grant('ORGANIZER', { competitionId: COMP_A })];
    const judge = getSystemRole('TAOLU_JUDGE')!;
    expect(missingPermissionsToGrant(organizer, judge.permissions, { competitionId: COMP_A })).toEqual([]);
    expect(missingPermissionsToGrant(organizer, judge.permissions, { competitionId: COMP_B })).toEqual([
      P.ROLES_ASSIGN,
    ]);
  });

  it('empêche de déléguer une permission sensible non détenue', () => {
    const director = [grant('COMPETITION_DIRECTOR', { competitionId: COMP_A })];
    // Le directeur n'a pas roles.assign
    const viewer = getSystemRole('VIEWER')!;
    expect(missingPermissionsToGrant(director, viewer.permissions, { competitionId: COMP_A })).toEqual([
      P.ROLES_ASSIGN,
    ]);
    // Un organisateur de compétition ne détient pas backups.restore : il ne peut pas le déléguer
    const organizer = [grant('ORGANIZER', { competitionId: COMP_A })];
    expect(
      missingPermissionsToGrant(organizer, [P.COMPETITIONS_READ, P.BACKUPS_RESTORE], { competitionId: COMP_A }),
    ).toEqual([P.BACKUPS_RESTORE]);
  });
});
