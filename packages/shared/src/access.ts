import { PERMISSION_DEFINITIONS, PERMISSIONS, type PermissionCode } from './permissions.js';
import type { RoleScope } from './roles.js';

/**
 * Une attribution de rôle résolue : les permissions du rôle et le périmètre
 * dans lequel elles s'appliquent.
 *
 * Convention :
 *  - competitionId = null et arenaId = null : périmètre GLOBAL ;
 *  - competitionId renseigné, arenaId = null : périmètre COMPETITION ;
 *  - arenaId renseigné (competitionId = compétition de l'aire) : périmètre ARENA.
 */
export interface PermissionGrant {
  roleCode: string;
  permissions: readonly string[];
  competitionId: string | null;
  arenaId: string | null;
}

/** Contexte de la ressource à laquelle on veut accéder. */
export interface AccessContext {
  competitionId?: string | null;
  arenaId?: string | null;
}

export function scopeOfGrant(grant: Pick<PermissionGrant, 'competitionId' | 'arenaId'>): RoleScope {
  if (grant.arenaId) return 'ARENA';
  if (grant.competitionId) return 'COMPETITION';
  return 'GLOBAL';
}

const SENSITIVE_PERMISSIONS: ReadonlySet<string> = new Set(
  PERMISSION_DEFINITIONS.filter((d) => d.sensitive).map((d) => d.code),
);

function isReadPermission(permission: string): boolean {
  return permission.endsWith('.read');
}

/**
 * Indique si une attribution s'applique au contexte demandé.
 *
 * Règles :
 *  1. Une attribution GLOBALE s'applique partout.
 *  2. Une attribution COMPETITION s'applique à cette compétition et à toutes ses aires.
 *  3. Une attribution ARENA s'applique à cette aire uniquement ; par exception,
 *     les permissions de lecture (`*.read`) s'appliquent aussi au niveau de la
 *     compétition de l'aire (un juge doit pouvoir lire le programme général).
 *  4. Aucune attribution limitée ne s'applique à un contexte global
 *     (ex. : créer un compte utilisateur).
 */
export function grantAppliesTo(
  grant: PermissionGrant,
  permission: string,
  context: AccessContext,
): boolean {
  const scope = scopeOfGrant(grant);
  if (scope === 'GLOBAL') return true;

  if (scope === 'COMPETITION') {
    return !!context.competitionId && context.competitionId === grant.competitionId;
  }

  // ARENA
  if (context.arenaId) return context.arenaId === grant.arenaId;
  return (
    isReadPermission(permission) &&
    !!context.competitionId &&
    context.competitionId === grant.competitionId
  );
}

function grantHasPermission(grant: PermissionGrant, permission: string): boolean {
  return (
    grant.permissions.includes(permission) || grant.permissions.includes(PERMISSIONS.SYSTEM_ADMIN)
  );
}

/** Vérifie qu'un ensemble d'attributions donne une permission dans un contexte. */
export function hasPermission(
  grants: readonly PermissionGrant[],
  permission: PermissionCode,
  context: AccessContext = {},
): boolean {
  return grants.some(
    (grant) => grantHasPermission(grant, permission) && grantAppliesTo(grant, permission, context),
  );
}

/** Vérifie que toutes les permissions demandées sont accordées dans le contexte. */
export function hasAllPermissions(
  grants: readonly PermissionGrant[],
  permissions: readonly PermissionCode[],
  context: AccessContext = {},
): boolean {
  return permissions.every((permission) => hasPermission(grants, permission, context));
}

/** Indique si l'utilisateur détient la permission dans au moins un périmètre. */
export function hasPermissionAnywhere(
  grants: readonly PermissionGrant[],
  permission: PermissionCode,
): boolean {
  return grants.some((grant) => grantHasPermission(grant, permission));
}

export function isSystemAdmin(grants: readonly PermissionGrant[]): boolean {
  return grants.some(
    (grant) =>
      scopeOfGrant(grant) === 'GLOBAL' && grant.permissions.includes(PERMISSIONS.SYSTEM_ADMIN),
  );
}

/**
 * Anti-escalade : un utilisateur ne peut attribuer un rôle que s'il possède,
 * dans le périmètre visé, la permission d'attribuer des rôles ET chacune des
 * permissions *sensibles* du rôle attribué (données personnelles, validation
 * de résultats, administration...). Les permissions opérationnelles non
 * sensibles (ex. saisir une note de juge) peuvent être déléguées par un
 * organisateur qui ne les exerce pas lui-même.
 *
 * Retourne la liste des permissions manquantes (vide = attribution autorisée).
 */
export function missingPermissionsToGrant(
  granterGrants: readonly PermissionGrant[],
  rolePermissions: readonly string[],
  target: AccessContext,
): string[] {
  const missing: string[] = [];
  if (!hasPermission(granterGrants, PERMISSIONS.ROLES_ASSIGN, target)) {
    missing.push(PERMISSIONS.ROLES_ASSIGN);
  }
  for (const permission of rolePermissions) {
    if (!SENSITIVE_PERMISSIONS.has(permission)) continue;
    const held = granterGrants.some(
      (grant) => grantHasPermission(grant, permission) && grantAppliesTo(grant, permission, target),
    );
    if (!held) missing.push(permission);
  }
  return missing;
}
