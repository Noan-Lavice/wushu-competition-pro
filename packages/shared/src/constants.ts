export const APP_NAME = 'Wushu Competition Pro';
export const APP_VERSION = '0.7.0';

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
  /** Client → serveur : suivre un combat (droits vérifiés), puis en quitter le suivi. */
  MATCH_JOIN: 'match:join',
  MATCH_LEAVE: 'match:leave',
  /** Serveur → client : état complet d'un combat (chronomètre, événements, résultat). */
  MATCH_STATE: 'match:state',
  /** Client → serveur : suivre une aire ou une compétition. */
  ARENA_JOIN: 'arena:join',
  ARENA_LEAVE: 'arena:leave',
  COMPETITION_JOIN: 'competition:join',
  COMPETITION_LEAVE: 'competition:leave',
  /** Serveur → client : le programme ou l'état d'un combat de l'aire a changé. */
  ARENA_CHANGED: 'arena:changed',
  /** Serveur → client : des combats ou tableaux de la compétition ont changé. */
  MATCHES_CHANGED: 'matches:changed',
  /** Client → serveur : suivre un passage Taolu (droits vérifiés), puis en quitter le suivi. */
  PERFORMANCE_JOIN: 'performance:join',
  PERFORMANCE_LEAVE: 'performance:leave',
  /**
   * Serveur → client : un passage a changé. Le message ne contient pas les notes :
   * chaque appareil relit le passage, et le serveur ne lui renvoie que ce qu'il a
   * le droit de voir (un juge ne voit pas les notes des autres juges avant la fin).
   */
  PERFORMANCE_CHANGED: 'performance:changed',
  /** Serveur → client : des passages, ordres de passage ou classements de la compétition ont changé. */
  PERFORMANCES_CHANGED: 'performances:changed',
  /** Serveur → client : les aires de la compétition (état, heure de début, horaires) ont changé. */
  ARENAS_CHANGED: 'arenas:changed',
  /** Serveur → écran public : les réglages de l'écran ont changé, relire la vue. */
  DISPLAY_CHANGED: 'display:changed',
  /** Serveur → écran public : le lien de l'écran n'est plus valable (désactivé, régénéré, supprimé). */
  DISPLAY_REVOKED: 'display:revoked',
} as const;

/** En-tête portant le jeton d'un écran public (lecture seule). */
export const DISPLAY_TOKEN_HEADER = 'x-wcp-display';

/** Chemin où le serveur sert l'application des écrans publics. */
export const DISPLAY_APP_PATH = '/ecran';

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

export const WIN_METHOD_LABELS = {
  POINTS: 'Victoire aux points',
  DECISION: 'Victoire par décision',
  TECHNICAL: 'Victoire technique',
  ABANDON: 'Abandon',
  DISQUALIFICATION: 'Disqualification',
  FORFEIT: 'Forfait',
  WALKOVER: 'Qualifié d’office',
  OTHER: 'Autre décision',
} as const;

export const MATCH_STATUS_LABELS = {
  SCHEDULED: 'En attente des athlètes',
  READY: 'Prêt',
  IN_PROGRESS: 'En cours',
  PAUSED: 'En pause',
  FINISHED: 'Terminé, à valider',
  VALIDATED: 'Validé',
  PUBLISHED: 'Publié',
  CANCELLED: 'Annulé',
} as const;

export const OFFICIAL_FUNCTION_LABELS = {
  ARENA_MANAGER: 'Responsable d’aire',
  CENTRAL_REFEREE: 'Arbitre central',
  SANDA_JUDGE: 'Juge de côté',
  TAOLU_JUDGE: 'Juge Taolu',
  TAOLU_HEAD_JUDGE: 'Juge-arbitre Taolu',
  TABLE_SECRETARY: 'Secrétaire de table',
  TIMEKEEPER: 'Chronométreur',
  OTHER: 'Autre',
} as const;
