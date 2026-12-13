/**
 * Catalogue des permissions de Wushu Competition Pro.
 *
 * Chaque permission est un code stable (`module.action`) utilisé :
 *  - par le serveur (garde d'accès sur chaque route et chaque événement temps réel) ;
 *  - par l'interface (affichage conditionnel des menus et boutons) ;
 *  - par la base de données (table `permissions`, alimentée par le seed).
 *
 * Ne jamais renommer un code existant : il est référencé en base. Pour retirer
 * une permission, la marquer obsolète puis migrer les rôles.
 */

export const PERMISSIONS = {
  // Système
  SYSTEM_ADMIN: 'system.admin',
  SYSTEM_SETTINGS: 'system.settings',

  // Comptes, rôles et sessions
  USERS_READ: 'users.read',
  USERS_MANAGE: 'users.manage',
  ROLES_READ: 'roles.read',
  ROLES_MANAGE: 'roles.manage',
  ROLES_ASSIGN: 'roles.assign',
  SESSIONS_MANAGE: 'sessions.manage',
  AUDIT_READ: 'audit.read',

  // Appareils
  DEVICES_READ: 'devices.read',
  DEVICES_MANAGE: 'devices.manage',

  // Compétitions
  COMPETITIONS_READ: 'competitions.read',
  COMPETITIONS_CREATE: 'competitions.create',
  COMPETITIONS_MANAGE: 'competitions.manage',
  COMPETITIONS_ARCHIVE: 'competitions.archive',

  // Clubs, fédérations, athlètes
  CLUBS_READ: 'clubs.read',
  CLUBS_MANAGE: 'clubs.manage',
  ATHLETES_READ: 'athletes.read',
  ATHLETES_MANAGE: 'athletes.manage',
  ATHLETES_IMPORT: 'athletes.import',
  ATHLETES_PERSONAL_DATA: 'athletes.personal_data',
  ATHLETES_ANONYMIZE: 'athletes.anonymize',

  // Inscriptions, catégories, pesées
  REGISTRATIONS_READ: 'registrations.read',
  REGISTRATIONS_MANAGE: 'registrations.manage',
  REGISTRATIONS_VALIDATE: 'registrations.validate',
  CATEGORIES_MANAGE: 'categories.manage',
  WEIGHINS_READ: 'weighins.read',
  WEIGHINS_RECORD: 'weighins.record',
  WEIGHINS_AUTHORIZE_REWEIGH: 'weighins.authorize_reweigh',

  // Aires et tableaux
  ARENAS_READ: 'arenas.read',
  ARENAS_MANAGE: 'arenas.manage',
  BRACKETS_READ: 'brackets.read',
  BRACKETS_MANAGE: 'brackets.manage',
  BRACKETS_DRAW: 'brackets.draw',

  // Sanda
  MATCHES_READ: 'matches.read',
  MATCHES_MANAGE: 'matches.manage',
  MATCHES_TIMER_CONTROL: 'matches.timer.control',
  MATCHES_EVENTS_RECORD: 'matches.events.record',
  MATCHES_EVENTS_VALIDATE: 'matches.events.validate',
  MATCHES_JUDGE_DECISION: 'matches.judge.decision',
  MATCHES_RESULT_VALIDATE: 'matches.result.validate',

  // Taolu
  TAOLU_READ: 'taolu.read',
  TAOLU_MANAGE: 'taolu.manage',
  TAOLU_SCORES_SUBMIT: 'taolu.scores.submit',
  TAOLU_SCORES_VALIDATE: 'taolu.scores.validate',
  TAOLU_PERFORMANCE_CONTROL: 'taolu.performance.control',
  TAOLU_DEDUCTIONS_RECORD: 'taolu.deductions.record',
  TAOLU_SCORES_REVIEW: 'taolu.scores.review',

  // Résultats et classements
  RESULTS_READ: 'results.read',
  RESULTS_PUBLISH: 'results.publish',
  RANKINGS_COMPUTE: 'rankings.compute',

  // Règlements
  RULES_READ: 'rules.read',
  RULES_MANAGE: 'rules.manage',
  RULES_VALIDATE: 'rules.validate',

  // Affichage public
  DISPLAY_READ: 'display.read',
  DISPLAY_MANAGE: 'display.manage',

  // Sauvegardes et données
  BACKUPS_MANAGE: 'backups.manage',
  BACKUPS_RESTORE: 'backups.restore',
  DATA_EXPORT: 'data.export',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSION_CODES: readonly PermissionCode[] = Object.freeze(
  Object.values(PERMISSIONS),
);

export type PermissionModule =
  | 'system'
  | 'users'
  | 'devices'
  | 'competitions'
  | 'athletes'
  | 'registrations'
  | 'arenas'
  | 'sanda'
  | 'taolu'
  | 'results'
  | 'rules'
  | 'display'
  | 'data';

export interface PermissionDefinition {
  code: PermissionCode;
  module: PermissionModule;
  label: string;
  description: string;
  /** Donne accès à des données personnelles ou à une action irréversible. */
  sensitive: boolean;
}

const P = PERMISSIONS;

export const PERMISSION_DEFINITIONS: readonly PermissionDefinition[] = Object.freeze([
  { code: P.SYSTEM_ADMIN, module: 'system', label: 'Administration générale', description: 'Accès complet à toutes les fonctions du logiciel.', sensitive: true },
  { code: P.SYSTEM_SETTINGS, module: 'system', label: 'Paramètres du serveur', description: 'Consulter et modifier la configuration du serveur et du réseau.', sensitive: true },

  { code: P.USERS_READ, module: 'users', label: 'Consulter les comptes', description: 'Voir la liste des comptes utilisateurs.', sensitive: false },
  { code: P.USERS_MANAGE, module: 'users', label: 'Gérer les comptes', description: 'Créer, modifier, désactiver des comptes et réinitialiser les mots de passe.', sensitive: true },
  { code: P.ROLES_READ, module: 'users', label: 'Consulter les rôles', description: 'Voir les rôles et leurs permissions.', sensitive: false },
  { code: P.ROLES_MANAGE, module: 'users', label: 'Gérer les rôles personnalisés', description: 'Créer et modifier les rôles personnalisés.', sensitive: true },
  { code: P.ROLES_ASSIGN, module: 'users', label: 'Attribuer des rôles', description: 'Attribuer ou retirer des rôles dans son périmètre.', sensitive: true },
  { code: P.SESSIONS_MANAGE, module: 'users', label: 'Gérer les sessions', description: 'Voir et révoquer les sessions des autres utilisateurs.', sensitive: true },
  { code: P.AUDIT_READ, module: 'users', label: 'Consulter les journaux', description: 'Consulter le journal des actions et des connexions.', sensitive: true },

  { code: P.DEVICES_READ, module: 'devices', label: 'Consulter les appareils', description: 'Voir les appareils connectés et leur état.', sensitive: false },
  { code: P.DEVICES_MANAGE, module: 'devices', label: 'Gérer les appareils', description: 'Autoriser, révoquer et appairer des appareils.', sensitive: true },

  { code: P.COMPETITIONS_READ, module: 'competitions', label: 'Consulter les compétitions', description: 'Voir les informations des compétitions.', sensitive: false },
  { code: P.COMPETITIONS_CREATE, module: 'competitions', label: 'Créer des compétitions', description: 'Créer ou dupliquer une compétition.', sensitive: false },
  { code: P.COMPETITIONS_MANAGE, module: 'competitions', label: 'Administrer une compétition', description: 'Modifier la compétition, ses paramètres et son état.', sensitive: false },
  { code: P.COMPETITIONS_ARCHIVE, module: 'competitions', label: 'Clôturer et archiver', description: 'Clôturer ou archiver une compétition.', sensitive: true },

  { code: P.CLUBS_READ, module: 'athletes', label: 'Consulter clubs et fédérations', description: 'Voir les clubs et fédérations.', sensitive: false },
  { code: P.CLUBS_MANAGE, module: 'athletes', label: 'Gérer clubs et fédérations', description: 'Créer et modifier clubs et fédérations.', sensitive: false },
  { code: P.ATHLETES_READ, module: 'athletes', label: 'Consulter les athlètes', description: 'Voir les fiches athlètes (hors données sensibles).', sensitive: false },
  { code: P.ATHLETES_MANAGE, module: 'athletes', label: 'Gérer les athlètes', description: 'Créer et modifier les fiches athlètes.', sensitive: true },
  { code: P.ATHLETES_IMPORT, module: 'athletes', label: 'Importer des athlètes', description: 'Importer des listes CSV ou Excel.', sensitive: true },
  { code: P.ATHLETES_PERSONAL_DATA, module: 'athletes', label: 'Données personnelles', description: 'Voir les données personnelles complètes (date de naissance, licence, documents).', sensitive: true },
  { code: P.ATHLETES_ANONYMIZE, module: 'athletes', label: 'Anonymiser', description: 'Anonymiser ou supprimer les données d’un athlète (RGPD).', sensitive: true },

  { code: P.REGISTRATIONS_READ, module: 'registrations', label: 'Consulter les inscriptions', description: 'Voir les inscriptions.', sensitive: false },
  { code: P.REGISTRATIONS_MANAGE, module: 'registrations', label: 'Gérer les inscriptions', description: 'Inscrire, modifier et annuler des inscriptions.', sensitive: false },
  { code: P.REGISTRATIONS_VALIDATE, module: 'registrations', label: 'Valider les inscriptions', description: 'Valider administrativement les inscriptions.', sensitive: false },
  { code: P.CATEGORIES_MANAGE, module: 'registrations', label: 'Gérer les catégories', description: 'Configurer les catégories d’âge, de poids et Taolu.', sensitive: false },
  { code: P.WEIGHINS_READ, module: 'registrations', label: 'Consulter les pesées', description: 'Voir les pesées.', sensitive: false },
  { code: P.WEIGHINS_RECORD, module: 'registrations', label: 'Enregistrer les pesées', description: 'Saisir les pesées officielles.', sensitive: false },
  { code: P.WEIGHINS_AUTHORIZE_REWEIGH, module: 'registrations', label: 'Autoriser une nouvelle pesée', description: 'Autoriser une nouvelle pesée selon le règlement.', sensitive: false },

  { code: P.ARENAS_READ, module: 'arenas', label: 'Consulter les aires', description: 'Voir les aires et leur activité.', sensitive: false },
  { code: P.ARENAS_MANAGE, module: 'arenas', label: 'Gérer les aires', description: 'Configurer les aires et y affecter combats, passages et officiels.', sensitive: false },
  { code: P.BRACKETS_READ, module: 'arenas', label: 'Consulter les tableaux', description: 'Voir les tableaux de compétition.', sensitive: false },
  { code: P.BRACKETS_MANAGE, module: 'arenas', label: 'Gérer les tableaux', description: 'Générer et modifier manuellement les tableaux.', sensitive: false },
  { code: P.BRACKETS_DRAW, module: 'arenas', label: 'Effectuer les tirages', description: 'Lancer les tirages au sort.', sensitive: false },

  { code: P.MATCHES_READ, module: 'sanda', label: 'Consulter les combats', description: 'Voir les combats Sanda.', sensitive: false },
  { code: P.MATCHES_MANAGE, module: 'sanda', label: 'Gérer les combats', description: 'Créer, déplacer et préparer les combats.', sensitive: false },
  { code: P.MATCHES_TIMER_CONTROL, module: 'sanda', label: 'Piloter le chronomètre', description: 'Démarrer, arrêter et réinitialiser le chronomètre officiel.', sensitive: false },
  { code: P.MATCHES_EVENTS_RECORD, module: 'sanda', label: 'Saisir les événements', description: 'Saisir points, chutes, avertissements et pénalités.', sensitive: false },
  { code: P.MATCHES_EVENTS_VALIDATE, module: 'sanda', label: 'Valider les événements', description: 'Valider ou annuler les événements saisis.', sensitive: false },
  { code: P.MATCHES_JUDGE_DECISION, module: 'sanda', label: 'Décision de juge', description: 'Saisir la décision d’un juge de combat.', sensitive: false },
  { code: P.MATCHES_RESULT_VALIDATE, module: 'sanda', label: 'Valider un résultat', description: 'Valider le résultat d’un combat avant publication.', sensitive: true },

  { code: P.TAOLU_READ, module: 'taolu', label: 'Consulter les passages', description: 'Voir les passages Taolu.', sensitive: false },
  { code: P.TAOLU_MANAGE, module: 'taolu', label: 'Gérer les passages', description: 'Organiser les passages et les jurys.', sensitive: false },
  { code: P.TAOLU_SCORES_SUBMIT, module: 'taolu', label: 'Saisir une note', description: 'Saisir sa note de juge (selon son affectation).', sensitive: false },
  { code: P.TAOLU_SCORES_VALIDATE, module: 'taolu', label: 'Valider les notes', description: 'Valider la note finale d’un passage.', sensitive: true },
  { code: P.TAOLU_PERFORMANCE_CONTROL, module: 'taolu', label: 'Conduire les passages', description: 'Appeler l’athlète, lancer et terminer un passage, déclarer un absent.', sensitive: false },
  { code: P.TAOLU_DEDUCTIONS_RECORD, module: 'taolu', label: 'Saisir les déductions du juge-arbitre', description: 'Appliquer ou annuler une déduction du juge-arbitre.', sensitive: false },
  { code: P.TAOLU_SCORES_REVIEW, module: 'taolu', label: 'Contrôler les notes des juges', description: 'Refuser la note d’un juge et lui demander une nouvelle saisie.', sensitive: true },

  { code: P.RESULTS_READ, module: 'results', label: 'Consulter les résultats', description: 'Voir résultats et classements.', sensitive: false },
  { code: P.RESULTS_PUBLISH, module: 'results', label: 'Publier les résultats', description: 'Publier les résultats validés.', sensitive: true },
  { code: P.RANKINGS_COMPUTE, module: 'results', label: 'Calculer les classements', description: 'Lancer le calcul des classements.', sensitive: false },

  { code: P.RULES_READ, module: 'rules', label: 'Consulter les règlements', description: 'Voir les règlements et leurs versions.', sensitive: false },
  { code: P.RULES_MANAGE, module: 'rules', label: 'Gérer les règlements', description: 'Créer et modifier des versions de règlement en brouillon.', sensitive: true },
  { code: P.RULES_VALIDATE, module: 'rules', label: 'Valider un règlement', description: 'Valider une version de règlement (elle devient non modifiable).', sensitive: true },

  { code: P.DISPLAY_READ, module: 'display', label: 'Consulter l’affichage', description: 'Voir les écrans publics.', sensitive: false },
  { code: P.DISPLAY_MANAGE, module: 'display', label: 'Gérer l’affichage', description: 'Configurer les écrans publics.', sensitive: false },

  { code: P.BACKUPS_MANAGE, module: 'data', label: 'Gérer les sauvegardes', description: 'Lancer et consulter les sauvegardes.', sensitive: true },
  { code: P.BACKUPS_RESTORE, module: 'data', label: 'Restaurer une sauvegarde', description: 'Restaurer une sauvegarde (remplace les données).', sensitive: true },
  { code: P.DATA_EXPORT, module: 'data', label: 'Exporter les données', description: 'Exporter les données (listes, résultats, export complet).', sensitive: true },
] satisfies PermissionDefinition[]);

export function isPermissionCode(value: string): value is PermissionCode {
  return (ALL_PERMISSION_CODES as readonly string[]).includes(value);
}
