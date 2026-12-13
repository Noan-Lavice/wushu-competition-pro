/**
 * Contrats JSON de la phase 3 : tableaux, combats Sanda, jury, chronomètre
 * officiel, événements et résultats.
 */
import type { SandaClockState, SandaEvaluation, SandaEventType, SandaOutcome, SandaRules } from '@wcp/rules-engine';

export type Corner = 'RED' | 'BLUE';
export type MatchStatus = 'SCHEDULED' | 'READY' | 'IN_PROGRESS' | 'PAUSED' | 'FINISHED' | 'VALIDATED' | 'PUBLISHED' | 'CANCELLED';
export type WinMethod = 'POINTS' | 'DECISION' | 'TECHNICAL' | 'ABANDON' | 'DISQUALIFICATION' | 'FORFEIT' | 'WALKOVER' | 'OTHER';
export type BracketFormat = 'SINGLE_ELIMINATION' | 'ROUND_ROBIN' | 'QUALIFICATION' | 'COMBINED';
export type BracketStatus = 'DRAFT' | 'DRAWN' | 'LOCKED' | 'IN_PROGRESS' | 'COMPLETED';
export type OfficialFunction =
  | 'ARENA_MANAGER'
  | 'CENTRAL_REFEREE'
  | 'SANDA_JUDGE'
  | 'TAOLU_JUDGE'
  | 'TAOLU_HEAD_JUDGE'
  | 'TABLE_SECRETARY'
  | 'TIMEKEEPER'
  | 'OTHER';
export type ScoreEventStatus = 'RECORDED' | 'VALIDATED' | 'REJECTED' | 'CANCELLED';

export interface MatchAthleteDto {
  registrationId: string;
  athleteName: string;
  clubName: string | null;
  bibNumber: string | null;
  /** Poids de la dernière pesée conforme, s'il y en a une. */
  weightKg: string | null;
}

export interface MatchSummaryDto {
  id: string;
  competitionId: string;
  number: number;
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  bracketId: string | null;
  arenaId: string | null;
  arenaName: string | null;
  sequence: number | null;
  roundLabel: string | null;
  bracketRound: number | null;
  bracketPosition: number | null;
  isThirdPlace: boolean;
  red: MatchAthleteDto | null;
  blue: MatchAthleteDto | null;
  /** Origine d'un coin encore vide (« Vainqueur du combat 12 »). */
  redPending: string | null;
  bluePending: string | null;
  status: MatchStatus;
  winnerCorner: Corner | null;
  winMethod: WinMethod | null;
  winMethodDetail: string | null;
  decisionReason: string | null;
  roundsCount: number;
  roundDurationSec: number;
  restDurationSec: number;
  startedAt: string | null;
  endedAt: string | null;
  resultValidatedAt: string | null;
  resultValidatedByName: string | null;
  publishedAt: string | null;
}

export interface MatchOfficialsDto {
  referee: { userId: string; name: string } | null;
  judges: { seat: number; userId: string; name: string }[];
  table: { userId: string; name: string }[];
}

export interface ScoreEventDto {
  id: string;
  clientEventId: string;
  type: string;
  typeLabel: string;
  corner: Corner | null;
  roundNumber: number | null;
  judgeSeat: number | null;
  authorUserId: string | null;
  authorName: string | null;
  status: ScoreEventStatus;
  occurredAt: string;
  receivedAt: string;
  clockMs: number | null;
  validatedByName: string | null;
  validatedAt: string | null;
  reason: string | null;
}

export interface ClockEventDto {
  id: string;
  action: string;
  roundNumber: number;
  elapsedMs: number;
  reason: string | null;
  userName: string | null;
  createdAt: string;
}

export interface ResultRevisionDto {
  revision: number;
  createdAt: string;
  createdByName: string | null;
  reason: string | null;
  winnerCorner: Corner | null;
  winMethod: WinMethod | null;
  detail: string | null;
}

/** État complet d'un combat, diffusé en temps réel à chaque changement. */
export interface MatchStateDto {
  match: MatchSummaryDto;
  /** Heure du serveur au moment de la réponse (ms epoch). */
  serverTime: number;
  clock: SandaClockState | null;
  officials: MatchOfficialsDto | null;
  /** Règles appliquées au combat (version de règlement de la compétition). */
  rules: Pick<SandaRules, 'judging' | 'decision'> | null;
  eventTypes: SandaEventType[];
  evaluation: SandaEvaluation | null;
  /** Résultat proposé par le moteur à la fin du combat (null tant qu'il continue). */
  proposal: SandaOutcome | null;
  events: ScoreEventDto[];
  clockEvents: ClockEventDto[];
  revisions: ResultRevisionDto[];
  /** Raisons qui empêchent de démarrer le combat (vide si rien). */
  startBlockers: string[];
}

export interface BracketEntryDto {
  id: string;
  registrationId: string | null;
  athleteName: string | null;
  clubName: string | null;
  bibNumber: string | null;
  seed: number | null;
  position: number;
  isBye: boolean;
  withdrawnAt: string | null;
}

export interface PodiumEntryDto {
  rank: number;
  registrationId: string;
  athleteName: string;
  clubName: string | null;
}

export interface PoolStandingDto {
  registrationId: string;
  athleteName: string;
  clubName: string | null;
  played: number;
  wins: number;
  losses: number;
  rank: number;
  unresolvedTie: boolean;
}

export interface BracketConfigDto {
  thirdPlace: 'MATCH' | 'SHARED' | 'NONE';
  separateClubs: boolean;
  requireWeighIn: boolean;
  warnings: string[];
}

export interface BracketDto {
  id: string;
  competitionId: string;
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  format: BracketFormat;
  status: BracketStatus;
  drawSeed: string | null;
  drawnAt: string | null;
  drawnByName: string | null;
  version: number;
  config: BracketConfigDto;
  entries: BracketEntryDto[];
  matches: MatchSummaryDto[];
  standings: PoolStandingDto[] | null;
  /** Classement final, calculé à partir des combats validés (vide tant que le tableau n'est pas fini). */
  podium: PodiumEntryDto[];
  /** Nouveau tirage ou échange de positions possibles (aucun combat commencé). */
  editable: boolean;
}

export interface SandaCategoryOverviewDto {
  categoryId: string;
  code: string;
  name: string;
  /** Inscriptions validées de la catégorie. */
  validatedCount: number;
  /** Dont pesée conforme. */
  weighedCount: number;
  bracket: {
    id: string;
    format: BracketFormat;
    status: BracketStatus;
    matches: number;
    finished: number;
  } | null;
}

export interface ArenaOfficialDto {
  id: string;
  arenaId: string;
  userId: string;
  userName: string;
  function: OfficialFunction;
  seatNumber: number | null;
  /** Groupe de juges Taolu (ex. A, B, C), null hors Taolu. */
  panelGroup: string | null;
  /** Le compte détient bien la permission nécessaire sur cette aire. */
  hasRequiredRole: boolean;
}

export interface ArenaScheduleDto {
  arenaId: string;
  arenaName: string;
  arenaNumber: number;
  /** Combat en cours (ou prêt à démarrer) sur l'aire. */
  current: MatchSummaryDto | null;
  matches: MatchSummaryDto[];
}

/** Ce que voit un officiel sur son écran d'arbitrage d'une aire. */
export interface MyArenaDto {
  arenaId: string;
  arenaName: string;
  competitionId: string;
  competitionName: string;
  functions: { function: OfficialFunction; seatNumber: number | null; panelGroup: string | null }[];
  currentMatchId: string | null;
  /** Passage Taolu en cours sur l'aire (ou le prochain à passer). */
  currentPerformanceId: string | null;
}
