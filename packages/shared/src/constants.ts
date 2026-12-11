export const APP_NAME = 'Wushu Competition Pro';
export const APP_VERSION = '0.2.0';

/** Nom du cookie de session pour l'interface web. */
export const SESSION_COOKIE_NAME = 'wcp_session';

/**
 * En-tête exigé sur toute requête modifiante authentifiée par cookie.
 * Un site tiers ne peut pas l'ajouter sans autorisation CORS : cela protège
 * contre les requêtes forgées (CSRF).
 */
export const CSRF_HEADER_NAME = 'x-wcp-request';

/** Espace de noms Socket.IO pour le temps réel. */
export const REALTIME_NAMESPACE = '/realtime';

export const REALTIME_EVENTS = {
  /** Client → serveur : demande de synchronisation d'horloge (aller-retour). */
  TIME_SYNC: 'time:sync',
  /** Serveur → client : la session a été révoquée, se déconnecter. */
  SESSION_REVOKED: 'session:revoked',
  /** Serveur → client : informations de connexion acceptée. */
  WELCOME: 'welcome',
} as const;

export const PASSWORD_MIN_LENGTH = 10;

export const COMPETITION_STATUS_LABELS = {
  PREPARATION: 'Préparation',
  REGISTRATION_OPEN: 'Inscriptions ouvertes',
  REGISTRATION_CLOSED: 'Inscriptions clôturées',
  IN_PROGRESS: 'En cours',
  FINISHED: 'Terminée',
  ARCHIVED: 'Archivée',
} as const;

export const DISCIPLINE_LABELS = {
  TAOLU: 'Taolu',
  SANDA: 'Sanda',
} as const;

export const ROLE_SCOPE_LABELS = {
  GLOBAL: 'Global',
  COMPETITION: 'Compétition',
  ARENA: 'Aire',
} as const;
