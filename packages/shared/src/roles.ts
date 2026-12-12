import { PERMISSIONS as P, type PermissionCode } from './permissions.js';

/**
 * Périmètre d'une attribution de rôle.
 *  - GLOBAL      : s'applique à tout le serveur (toutes compétitions).
 *  - COMPETITION : limité à une compétition.
 *  - ARENA       : limité à une aire d'une compétition.
 */
export type RoleScope = 'GLOBAL' | 'COMPETITION' | 'ARENA';

export const SYSTEM_ROLE_CODES = {
  ADMIN: 'ADMIN',
  ORGANIZER: 'ORGANIZER',
  COMPETITION_DIRECTOR: 'COMPETITION_DIRECTOR',
  ARENA_MANAGER: 'ARENA_MANAGER',
  WEIGHIN_OFFICER: 'WEIGHIN_OFFICER',
  CENTRAL_REFEREE: 'CENTRAL_REFEREE',
  TAOLU_JUDGE: 'TAOLU_JUDGE',
  SANDA_JUDGE: 'SANDA_JUDGE',
  TABLE_SECRETARY: 'TABLE_SECRETARY',
  RESULTS_MANAGER: 'RESULTS_MANAGER',
  DISPLAY_MANAGER: 'DISPLAY_MANAGER',
  VIEWER: 'VIEWER',
} as const;

export type SystemRoleCode = (typeof SYSTEM_ROLE_CODES)[keyof typeof SYSTEM_ROLE_CODES];

export interface RoleDefinition {
  code: SystemRoleCode;
  label: string;
  description: string;
  /** Périmètres dans lesquels ce rôle peut être attribué. */
  allowedScopes: readonly RoleScope[];
  permissions: readonly PermissionCode[];
}

const READ_COMPETITION: PermissionCode[] = [
  P.COMPETITIONS_READ,
  P.ARENAS_READ,
  P.BRACKETS_READ,
  P.MATCHES_READ,
  P.TAOLU_READ,
  P.RESULTS_READ,
  P.RULES_READ,
  P.DISPLAY_READ,
];

/**
 * Rôles système. Ils sont créés par le seed et ne peuvent pas être supprimés.
 * Leurs permissions sont resynchronisées à chaque seed pour rester cohérentes
 * avec le code. Les besoins spécifiques passent par des rôles personnalisés.
 */
export const SYSTEM_ROLES: readonly RoleDefinition[] = Object.freeze([
  {
    code: 'ADMIN',
    label: 'Administrateur général',
    description: 'Accès complet au serveur, aux comptes, aux appareils et aux sauvegardes.',
    allowedScopes: ['GLOBAL'],
    permissions: [P.SYSTEM_ADMIN],
  },
  {
    code: 'ORGANIZER',
    label: 'Organisateur',
    description: 'Administre une ou plusieurs compétitions de bout en bout.',
    allowedScopes: ['GLOBAL', 'COMPETITION'],
    permissions: [
      ...READ_COMPETITION,
      P.USERS_READ,
      P.USERS_MANAGE,
      P.ROLES_READ,
      P.ROLES_ASSIGN,
      P.AUDIT_READ,
      P.DEVICES_READ,
      P.DEVICES_MANAGE,
      P.COMPETITIONS_CREATE,
      P.COMPETITIONS_MANAGE,
      P.COMPETITIONS_ARCHIVE,
      P.CLUBS_READ,
      P.CLUBS_MANAGE,
      P.ATHLETES_READ,
      P.ATHLETES_MANAGE,
      P.ATHLETES_IMPORT,
      P.ATHLETES_PERSONAL_DATA,
      P.REGISTRATIONS_READ,
      P.REGISTRATIONS_MANAGE,
      P.REGISTRATIONS_VALIDATE,
      P.CATEGORIES_MANAGE,
      P.WEIGHINS_READ,
      P.WEIGHINS_RECORD,
      P.WEIGHINS_AUTHORIZE_REWEIGH,
      P.ARENAS_MANAGE,
      P.BRACKETS_MANAGE,
      P.BRACKETS_DRAW,
      P.MATCHES_MANAGE,
      P.MATCHES_RESULT_VALIDATE,
      P.TAOLU_MANAGE,
      P.TAOLU_SCORES_VALIDATE,
      P.RESULTS_PUBLISH,
      P.RANKINGS_COMPUTE,
      P.DISPLAY_MANAGE,
      P.DATA_EXPORT,
    ],
  },
  {
    code: 'COMPETITION_DIRECTOR',
    label: 'Directeur de compétition',
    description: 'Pilote le déroulement sportif : aires, tableaux, combats, passages et résultats.',
    allowedScopes: ['COMPETITION'],
    permissions: [
      ...READ_COMPETITION,
      P.USERS_READ,
      P.ROLES_READ,
      P.AUDIT_READ,
      P.DEVICES_READ,
      P.COMPETITIONS_MANAGE,
      P.CLUBS_READ,
      P.ATHLETES_READ,
      P.REGISTRATIONS_READ,
      P.WEIGHINS_READ,
      P.WEIGHINS_AUTHORIZE_REWEIGH,
      P.ARENAS_MANAGE,
      P.BRACKETS_MANAGE,
      P.BRACKETS_DRAW,
      P.MATCHES_MANAGE,
      P.MATCHES_RESULT_VALIDATE,
      P.TAOLU_MANAGE,
      P.TAOLU_SCORES_VALIDATE,
      P.RESULTS_PUBLISH,
      P.RANKINGS_COMPUTE,
    ],
  },
  {
    code: 'ARENA_MANAGER',
    label: 'Responsable d’aire',
    description: 'Gère les rencontres et les passages de son aire.',
    allowedScopes: ['ARENA', 'COMPETITION'],
    permissions: [...READ_COMPETITION, P.MATCHES_MANAGE, P.MATCHES_TIMER_CONTROL, P.TAOLU_MANAGE, P.TAOLU_PERFORMANCE_CONTROL],
  },
  {
    code: 'WEIGHIN_OFFICER',
    label: 'Responsable de pesée',
    description: 'Enregistre les pesées officielles Sanda.',
    allowedScopes: ['COMPETITION'],
    permissions: [
      P.COMPETITIONS_READ,
      P.ATHLETES_READ,
      P.CLUBS_READ,
      P.REGISTRATIONS_READ,
      P.WEIGHINS_READ,
      P.WEIGHINS_RECORD,
    ],
  },
  {
    code: 'CENTRAL_REFEREE',
    label: 'Arbitre central',
    description: 'Valide les événements des combats Sanda ; juge-arbitre en Taolu (déductions, contrôle des notes).',
    allowedScopes: ['ARENA', 'COMPETITION'],
    permissions: [
      ...READ_COMPETITION,
      P.MATCHES_EVENTS_RECORD,
      P.MATCHES_EVENTS_VALIDATE,
      P.TAOLU_DEDUCTIONS_RECORD,
      P.TAOLU_SCORES_REVIEW,
    ],
  },
  {
    code: 'TAOLU_JUDGE',
    label: 'Juge Taolu',
    description: 'Saisit ses notes, uniquement sur les passages de son affectation.',
    allowedScopes: ['ARENA', 'COMPETITION'],
    permissions: [P.COMPETITIONS_READ, P.ARENAS_READ, P.TAOLU_READ, P.TAOLU_SCORES_SUBMIT],
  },
  {
    code: 'SANDA_JUDGE',
    label: 'Juge Sanda',
    description: 'Saisit ses décisions, uniquement sur les combats de son affectation.',
    allowedScopes: ['ARENA', 'COMPETITION'],
    permissions: [P.COMPETITIONS_READ, P.ARENAS_READ, P.MATCHES_READ, P.MATCHES_JUDGE_DECISION],
  },
  {
    code: 'TABLE_SECRETARY',
    label: 'Secrétaire de table',
    description: 'Tient le chronomètre et la feuille de match, ou conduit les passages Taolu, sur son aire.',
    allowedScopes: ['ARENA', 'COMPETITION'],
    permissions: [
      ...READ_COMPETITION,
      P.MATCHES_TIMER_CONTROL,
      P.MATCHES_EVENTS_RECORD,
      P.TAOLU_PERFORMANCE_CONTROL,
      P.TAOLU_DEDUCTIONS_RECORD,
    ],
  },
  {
    code: 'RESULTS_MANAGER',
    label: 'Responsable des résultats',
    description: 'Contrôle, publie et exporte les résultats et classements.',
    allowedScopes: ['GLOBAL', 'COMPETITION'],
    permissions: [
      ...READ_COMPETITION,
      P.CLUBS_READ,
      P.ATHLETES_READ,
      P.REGISTRATIONS_READ,
      P.RESULTS_PUBLISH,
      P.RANKINGS_COMPUTE,
      P.DATA_EXPORT,
    ],
  },
  {
    code: 'DISPLAY_MANAGER',
    label: 'Responsable du tableau public',
    description: 'Configure les écrans publics.',
    allowedScopes: ['GLOBAL', 'COMPETITION'],
    permissions: [P.COMPETITIONS_READ, P.ARENAS_READ, P.RESULTS_READ, P.DISPLAY_READ, P.DISPLAY_MANAGE],
  },
  {
    code: 'VIEWER',
    label: 'Consultation seule',
    description: 'Consulte les informations sans rien modifier.',
    allowedScopes: ['GLOBAL', 'COMPETITION', 'ARENA'],
    permissions: [...READ_COMPETITION],
  },
] satisfies RoleDefinition[]);

export function getSystemRole(code: string): RoleDefinition | undefined {
  return SYSTEM_ROLES.find((role) => role.code === code);
}
