import { PERMISSIONS, type PermissionCode } from '@wcp/shared';

export type NavIcon =
  | 'dashboard'
  | 'competitions'
  | 'athletes'
  | 'rules'
  | 'sanda'
  | 'taolu'
  | 'arenas'
  | 'results'
  | 'display'
  | 'users'
  | 'roles'
  | 'audit'
  | 'devices'
  | 'system'
  | 'backups';

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  /** Permission nécessaire (dans au moins un périmètre). */
  permission?: PermissionCode;
  /** Module pas encore développé : affiché grisé avec sa phase. */
  plannedPhase?: number;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

export const NAVIGATION: NavSection[] = [
  {
    title: 'Compétition',
    items: [
      { href: '/', label: 'Tableau de bord', icon: 'dashboard' },
      { href: '/competitions', label: 'Compétitions', icon: 'competitions', permission: PERMISSIONS.COMPETITIONS_READ },
      { href: '/athletes', label: 'Athlètes et clubs', icon: 'athletes', permission: PERMISSIONS.ATHLETES_READ },
      { href: '/reglements', label: 'Règlements', icon: 'rules', permission: PERMISSIONS.RULES_READ },
      { href: '/sanda', label: 'Sanda', icon: 'sanda', permission: PERMISSIONS.MATCHES_READ, plannedPhase: 3 },
      { href: '/taolu', label: 'Taolu', icon: 'taolu', permission: PERMISSIONS.TAOLU_READ, plannedPhase: 4 },
      { href: '/aires', label: 'Aires', icon: 'arenas', permission: PERMISSIONS.ARENAS_READ, plannedPhase: 6 },
      { href: '/resultats', label: 'Résultats', icon: 'results', permission: PERMISSIONS.RESULTS_READ, plannedPhase: 4 },
      { href: '/affichage', label: 'Écrans publics', icon: 'display', permission: PERMISSIONS.DISPLAY_READ, plannedPhase: 6 },
    ],
  },
  {
    title: 'Administration',
    items: [
      { href: '/utilisateurs', label: 'Utilisateurs', icon: 'users', permission: PERMISSIONS.USERS_READ },
      { href: '/roles', label: 'Rôles et permissions', icon: 'roles', permission: PERMISSIONS.ROLES_READ },
      { href: '/journal', label: 'Journaux', icon: 'audit', permission: PERMISSIONS.AUDIT_READ },
      { href: '/appareils', label: 'Appareils', icon: 'devices', permission: PERMISSIONS.DEVICES_READ },
      { href: '/systeme', label: 'Serveur et réseau', icon: 'system', permission: PERMISSIONS.SYSTEM_SETTINGS },
      { href: '/sauvegardes', label: 'Sauvegardes', icon: 'backups', permission: PERMISSIONS.BACKUPS_MANAGE, plannedPhase: 7 },
    ],
  },
];

/** Filtre la navigation selon une fonction de contrôle des permissions. */
export function visibleNavigation(canAnywhere: (permission: PermissionCode) => boolean): NavSection[] {
  return NAVIGATION.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.permission || canAnywhere(item.permission)),
  })).filter((section) => section.items.length > 0);
}
