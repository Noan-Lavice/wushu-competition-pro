/**
 * Contrats JSON de la phase 4 : passages Taolu, jury, notes des juges,
 * déductions, calcul, classements et tableaux des médailles.
 */
import type { Medal, TaoluRanking, TaoluRules, TaoluScoreResult } from '@wcp/rules-engine';

export type PerformanceStatus =
  | 'SCHEDULED'
  | 'CALLED'
  | 'IN_PROGRESS'
  | 'SCORING'
  | 'SCORED'
  | 'VALIDATED'
  | 'PUBLISHED'
  | 'DID_NOT_START'
  | 'CANCELLED';
export type StartOrderMethod = 'DRAW' | 'BIB' | 'MANUAL';
export type JudgeScoreStatus = 'DRAFT' | 'SUBMITTED' | 'ACCEPTED' | 'SUPERSEDED' | 'REJECTED';
export type { Medal };

export interface PerformanceAthleteDto {
  registrationId: string;
  athleteName: string;
  clubName: string | null;
  bibNumber: string | null;
}

export interface PerformanceSummaryDto {
  id: string;
  competitionId: string;
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  event: string | null;
  weapon: string | null;
  /** Ordre de passage dans la catégorie. */
  order: number;
  arenaId: string | null;
  arenaName: string | null;
  /** Rang dans le programme de l'aire. */
  sequence: number | null;
  status: PerformanceStatus;
  statusReason: string | null;
  athlete: PerformanceAthleteDto;
  finalScore: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  validatedAt: string | null;
  validatedByName: string | null;
  publishedAt: string | null;
}

export interface PerformanceOfficialsDto {
  headJudge: { userId: string; name: string } | null;
  judges: { panelCode: string; seat: number; userId: string; name: string }[];
  table: { userId: string; name: string }[];
}

export interface JudgeScoreDto {
  id: string;
  panelCode: string;
  seat: number;
  authorUserId: string;
  authorName: string;
  status: JudgeScoreStatus;
  score: string | null;
  components: Record<string, string> | null;
  deductions: string[] | null;
  submittedAt: string | null;
  receivedAt: string;
  reviewReason: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
}

export interface HeadDeductionDto {
  id: string;
  code: string;
  label: string;
  value: string;
  appliedByName: string | null;
  appliedAt: string;
  cancelledAt: string | null;
  cancelledByName: string | null;
}

export interface PerformanceRevisionDto {
  revision: number;
  createdAt: string;
  createdByName: string | null;
  reason: string | null;
  finalScore: string | null;
}

/** État d'un passage, tel que le voit l'utilisateur qui le demande. */
export interface PerformanceStateDto {
  performance: PerformanceSummaryDto;
  serverTime: number;
  officials: PerformanceOfficialsDto | null;
  /** Règles de notation appliquées (version de règlement de la compétition). */
  rules: TaoluRules | null;
  /** Siège de l'utilisateur sur ce passage (pupitre de juge). */
  mySeat: { panelCode: string; seat: number } | null;
  /**
   * Un juge ne voit pas les notes des autres juges tant que toutes les notes ne
   * sont pas arrivées : le serveur ne les lui envoie pas.
   */
  scoresHidden: boolean;
  /** Notes en vigueur et historique (remplacées, refusées). */
  scores: JudgeScoreDto[];
  headDeductions: HeadDeductionDto[];
  /** Calcul du moteur (null si les notes sont masquées pour l'utilisateur). */
  result: TaoluScoreResult | null;
  revisions: PerformanceRevisionDto[];
  /** Raisons qui empêchent de lancer le passage (vide si rien). */
  startBlockers: string[];
}

/** Règles de notation Taolu de la compétition, ou la raison de leur absence. */
export interface TaoluRulesDto {
  ruleVersionId: string | null;
  rules: TaoluRules | null;
  problem: string | null;
}

export interface StartOrderDto {
  method: StartOrderMethod;
  seed: string | null;
  at: string | null;
  byName: string | null;
}

export interface TaoluCategoryOverviewDto {
  categoryId: string;
  code: string;
  name: string;
  event: string | null;
  weapon: string | null;
  /** Inscriptions validées de la catégorie. */
  validatedCount: number;
  performances: number;
  /** Passages dont la note est validée ou publiée. */
  done: number;
  absent: number;
  startOrder: StartOrderDto | null;
  /** Dernière version publiée du classement. */
  rankingVersion: number | null;
  /** Nouvel ordre de passage possible (aucun passage commencé). */
  editable: boolean;
}

export interface TaoluCategoryDto extends TaoluCategoryOverviewDto {
  performancesList: PerformanceSummaryDto[];
}

export interface TaoluArenaScheduleDto {
  arenaId: string;
  arenaName: string;
  arenaNumber: number;
  /** Passage en cours (ou en notation) sur l'aire. */
  current: PerformanceSummaryDto | null;
  /** Prochain passage à appeler. */
  next: PerformanceSummaryDto | null;
  performances: PerformanceSummaryDto[];
}

/** Passage courant d'une aire, pour les pupitres. */
export interface TaoluArenaCurrentDto {
  /** Passage en cours ou en notation. */
  currentPerformanceId: string | null;
  /** Prochain passage (appelé, sinon programmé). */
  nextPerformanceId: string | null;
  /** « CALLED » quand la table a appelé le prochain passage. */
  nextPerformanceStatus: 'SCHEDULED' | 'CALLED' | null;
}

export interface CategoryRankingRowDto {
  registrationId: string;
  athleteName: string;
  clubName: string | null;
  bibNumber: string | null;
  rank: number | null;
  medal: Medal | null;
  /** Note finale (Taolu) ; null en Sanda. */
  score: string | null;
  tied: boolean;
  decidedBy: string | null;
  /** Égalité qui attend une décision (numéro du groupe). */
  unresolvedGroup: number | null;
  /** Mention à la place du rang (ex. « Non partant »). */
  note: string | null;
}

export interface PublishedRankingDto {
  version: number;
  publishedAt: string;
  publishedByName: string | null;
  rows: CategoryRankingRowDto[];
}

export interface CategoryRankingDto {
  categoryId: string;
  code: string;
  name: string;
  discipline: 'TAOLU' | 'SANDA';
  sex: 'MALE' | 'FEMALE' | 'MIXED';
  /** Classement calculé à partir des résultats validés. */
  rows: CategoryRankingRowDto[];
  /** Raisons qui empêchent de publier (vide : publiable). */
  blockers: string[];
  /** Égalités à trancher par la direction de compétition. */
  unresolved: { registrationId: string; athleteName: string }[][];
  /** Taolu : nombre de décimales de la note finale (affichage) ; null en Sanda. */
  scoreDecimals: number | null;
  published: PublishedRankingDto | null;
  /** Le classement calculé a changé depuis la dernière publication. */
  outdated: boolean;
}

export interface MedalTableRowDto {
  key: string;
  label: string;
  rank: number;
  gold: number;
  silver: number;
  bronze: number;
  total: number;
}

export interface AthleteResultDto {
  athleteId: string;
  athleteName: string;
  clubName: string | null;
  results: { categoryId: string; categoryCode: string; categoryName: string; discipline: 'TAOLU' | 'SANDA'; rank: number | null; medal: Medal | null; score: string | null }[];
}

/** Classements publiés de la compétition (seules les versions publiées comptent). */
export interface CompetitionRankingsDto {
  competitionId: string;
  categories: {
    categoryId: string;
    code: string;
    name: string;
    discipline: 'TAOLU' | 'SANDA';
    sex: 'MALE' | 'FEMALE' | 'MIXED';
    published: { version: number; publishedAt: string } | null;
    podium: { rank: number; medal: Medal; athleteName: string; clubName: string | null }[];
  }[];
  /** Tableau des médailles par club (filtré par discipline et sexe si demandé). */
  clubs: MedalTableRowDto[];
  athletes: AthleteResultDto[];
}

export type { TaoluRanking };
