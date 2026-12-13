// -----------------------------------------------------------------------------
// Phase 6 : suivi de plusieurs aires et écrans publics
// -----------------------------------------------------------------------------

import type { SandaClockState } from '@wcp/rules-engine';
import type { PlanningSettings } from '@wcp/shared';
import type { Corner, MatchStatus, OfficialFunction, WinMethod } from './phase3.js';
import type { PerformanceStatus } from './phase4.js';

export type ArenaStatus = 'ACTIVE' | 'PAUSED' | 'CLOSED';
export type DisplayMode = 'SANDA' | 'TAOLU' | 'GENERAL';

/** Paramètres de planning de la compétition (estimations de l'organisation). */
export type PlanningSettingsDto = PlanningSettings;

/** Un combat ou un passage dans le programme d'une aire, avec son horaire. */
export interface ProgrammeItemDto {
  kind: 'MATCH' | 'PERFORMANCE';
  id: string;
  /** « Combat 12 » ou « Passage 3 ». */
  label: string;
  categoryCode: string;
  categoryName: string;
  status: MatchStatus | PerformanceStatus;
  /** Athlètes : « DUPONT Jean – MARTIN Paul » (combat) ou nom de l'athlète (passage). */
  athletes: string;
  /** Horaire prévu (ISO), s'il a été calculé. */
  scheduledAt: string | null;
  /** Horaire estimé d'après l'avancement réel (ISO). */
  projectedStartAt: string | null;
  /** Écart avec l'horaire prévu, en minutes (positif = en retard). */
  delayMin: number | null;
}

/** Avancement d'une discipline sur une aire. */
export interface ArenaProgrammeDto {
  discipline: 'SANDA' | 'TAOLU';
  total: number;
  done: number;
  remaining: number;
  /** Élément en cours, sinon le prochain à commencer. */
  current: ProgrammeItemDto | null;
  running: boolean;
  /** Éléments suivants (3 au plus). */
  next: ProgrammeItemDto[];
  /** Ce qui empêche de commencer le prochain élément (jury incomplet…). */
  startBlockers: string[];
  /** Chronomètre du combat en cours (Sanda). */
  clock: SandaClockState | null;
  /** Fin estimée du programme (ISO). */
  projectedEndAt: string | null;
  /** Retard de l'aire en minutes ; null si les horaires ne sont pas calculés. */
  delayMin: number | null;
  /** Retard au-delà du seuil de la compétition. */
  late: boolean;
}

export interface ArenaOverviewDto {
  arenaId: string;
  number: number;
  name: string;
  color: string | null;
  status: ArenaStatus;
  plannedStartAt: string | null;
  sanda: ArenaProgrammeDto | null;
  taolu: ArenaProgrammeDto | null;
  officials: { function: OfficialFunction; label: string; names: string[] }[];
  /** Appareils autorisés rattachés à l'aire. */
  devices: { authorized: number; lastSeenAt: string | null };
  /** Écrans publics de l'aire et écrans connectés en ce moment. */
  displays: { total: number; connected: number };
  warnings: string[];
}

/** Un officiel et ses aires (affectation des juges sur toutes les aires). */
export interface OfficialAcrossArenasDto {
  userId: string;
  name: string;
  assignments: { arenaId: string; arenaName: string; function: OfficialFunction; label: string; seatNumber: number | null; panelGroup: string | null }[];
  /** Affecté à plusieurs aires : il ne peut pas tenir deux postes en même temps. */
  severalArenas: boolean;
}

export interface ArenasOverviewDto {
  competitionId: string;
  competitionName: string;
  serverTime: number;
  planning: PlanningSettingsDto | null;
  arenas: ArenaOverviewDto[];
  officials: OfficialAcrossArenasDto[];
}

export interface PlanScheduleResultDto {
  /** Éléments dont l'horaire prévu a été mis à jour. */
  updated: number;
  /** Aires ignorées et pourquoi (pas d'heure de début, aucun élément…). */
  skipped: { arenaName: string; reason: string }[];
}

// --- Écrans publics -----------------------------------------------------------

export type DisplayGeneralPage = 'ARENAS' | 'RESULTS' | 'PODIUMS' | 'MEDALS';

/** Réglages d'affichage d'un écran (présentation, pas des règles sportives). */
export interface DisplayConfig {
  showClubs: boolean;
  showCountry: boolean;
  /** Sanda : points de chaque feuille de juge pendant le combat. */
  showLiveSheets: boolean;
  /** Taolu : notes et note finale dès le calcul, avant la validation. */
  showScoresBeforeValidation: boolean;
  /** Taolu : classement de la catégorie (provisoire, ou publié seulement si publishedOnly). */
  showRanking: boolean;
  /**
   * N'afficher que les résultats publiés (sinon : dès leur validation).
   * S'applique au résultat d'un combat, à la note finale d'un passage, aux
   * classements et aux derniers résultats de l'écran général.
   */
  publishedOnly: boolean;
  /** Écran général : pages affichées tour à tour. */
  generalPages: DisplayGeneralPage[];
  /** Écran général : durée de chaque page (secondes). */
  rotateSeconds: number;
  theme: 'DARK' | 'LIGHT';
}

export interface DisplayDto {
  id: string;
  competitionId: string;
  name: string;
  mode: DisplayMode;
  arenaId: string | null;
  arenaName: string | null;
  config: DisplayConfig;
  isActive: boolean;
  /** Un lien d'accès a été créé (le jeton lui-même n'est jamais renvoyé). */
  hasToken: boolean;
  tokenCreatedAt: string | null;
  lastSeenAt: string | null;
  lastIp: string | null;
  /** Écrans ouverts en ce moment avec ce lien. */
  connected: number;
  createdAt: string;
  createdByName: string | null;
}

/** Lien d'accès d'un écran, montré une seule fois. */
export interface DisplayAccessDto {
  display: DisplayDto;
  token: string;
  /** Adresses à ouvrir sur le téléviseur (une par adresse réseau du serveur). */
  urls: string[];
}

export interface DisplayAthleteDto {
  name: string;
  club: string | null;
  country: string | null;
  bib: string | null;
}

export interface SandaDisplayMatchDto {
  id: string;
  number: number;
  categoryCode: string;
  categoryName: string;
  roundLabel: string | null;
  status: MatchStatus;
  roundsCount: number;
  clock: SandaClockState | null;
  red: DisplayAthleteDto | null;
  blue: DisplayAthleteDto | null;
  redPending: string | null;
  bluePending: string | null;
  /** Vainqueur de chaque round terminé (unité ROUND du règlement). */
  rounds: { round: number; winner: Corner | 'DRAW' | null }[];
  roundsWon: Record<Corner, number>;
  /** Avertissements, pénalités, comptages : nombre par athlète. */
  penalties: { code: string; label: string; RED: number; BLUE: number }[];
  /** Points de chaque feuille (si l'écran les montre) : round en cours et total. */
  sheets: { seat: number | null; round: Record<Corner, number>; total: Record<Corner, number> }[] | null;
  /** Résultat, une fois le combat terminé. */
  result: { winnerCorner: Corner | null; winMethod: WinMethod | null; validated: boolean } | null;
}

export interface SandaDisplayDto {
  match: SandaDisplayMatchDto | null;
  next: { number: number; categoryCode: string; red: string; blue: string }[];
}

export interface TaoluDisplayPerformanceDto {
  id: string;
  categoryCode: string;
  categoryName: string;
  event: string | null;
  weapon: string | null;
  order: number;
  totalInCategory: number;
  status: PerformanceStatus;
  athlete: DisplayAthleteDto;
  /** Les notes sont montrées (calcul terminé, validé selon le réglage de l'écran). */
  scoresVisible: boolean;
  panels: { code: string; label: string; score: string | null; judges: { seat: number; score: string | null; excluded: boolean }[] }[];
  deductions: { label: string; value: string }[];
  finalScore: string | null;
  /** Décimales de la note finale selon le règlement (affichage « 9,00 ») ; null si inconnu. */
  finalDecimals: number | null;
  validated: boolean;
}

export interface TaoluDisplayDto {
  performance: TaoluDisplayPerformanceDto | null;
  next: { order: number; categoryCode: string; athlete: string }[];
  ranking: {
    categoryCode: string;
    categoryName: string;
    /** Classement publié, sinon provisoire (notes validées). */
    published: boolean;
    /** Décimales des notes selon le règlement ; null si inconnu. */
    scoreDecimals: number | null;
    rows: { rank: number | null; name: string; club: string | null; score: string | null }[];
  } | null;
}

export interface GeneralDisplayArenaDto {
  id: string;
  number: number;
  name: string;
  status: ArenaStatus;
  current: { kind: 'MATCH' | 'PERFORMANCE'; label: string; categoryCode: string; athletes: string; status: string; clock: SandaClockState | null } | null;
  next: { kind: 'MATCH' | 'PERFORMANCE'; label: string; categoryCode: string; athletes: string }[];
}

export interface GeneralDisplayDto {
  arenas: GeneralDisplayArenaDto[];
  /** Derniers résultats validés. */
  results: { kind: 'MATCH' | 'PERFORMANCE'; label: string; categoryCode: string; text: string; at: string }[];
  /** Podiums des catégories dont le classement est publié. */
  podiums: { categoryCode: string; categoryName: string; rows: { rank: number; name: string; club: string | null }[] }[];
  /** Tableau des médailles par club (classements publiés). */
  medals: { rank: number; label: string; gold: number; silver: number; bronze: number; total: number }[];
}

/** Motif de coupure d'un écran public (événement `display:revoked`). */
export type DisplayRevokedCode = 'DEACTIVATED' | 'TOKEN_REPLACED' | 'DELETED';

export interface DisplayRevokedPayload {
  reason: string;
  /** DEACTIVATED : l'écran garde son lien et attend sa réactivation ; sinon le lien ne vaut plus rien. */
  code: DisplayRevokedCode;
}

export interface DisplayViewDto {
  display: { id: string; name: string; mode: DisplayMode; config: DisplayConfig };
  competition: { id: string; name: string; city: string | null };
  arena: { id: string; number: number; name: string; status: ArenaStatus; color: string | null } | null;
  serverTime: number;
  sanda: SandaDisplayDto | null;
  taolu: TaoluDisplayDto | null;
  general: GeneralDisplayDto | null;
}
