/**
 * Contrats JSON de la phase 2 : compétitions, règlements, référentiels,
 * athlètes, catégories, inscriptions, pesées, import.
 * Les dates civiles sont au format AAAA-MM-JJ, les horodatages en ISO 8601,
 * les poids en chaînes décimales (« 60.5 ») pour rester exacts.
 */

export type Discipline = 'TAOLU' | 'SANDA';
export type Sex = 'MALE' | 'FEMALE';
export type CategorySex = 'MALE' | 'FEMALE' | 'MIXED';
export type CompetitionStatus =
  | 'PREPARATION'
  | 'REGISTRATION_OPEN'
  | 'REGISTRATION_CLOSED'
  | 'IN_PROGRESS'
  | 'FINISHED'
  | 'ARCHIVED';
export type RuleVersionStatus = 'DRAFT' | 'VALIDATED' | 'RETIRED';
export type RegistrationStatus = 'PENDING' | 'VALIDATED' | 'REJECTED' | 'CANCELLED';
export type AdministrativeStatus = 'INCOMPLETE' | 'COMPLETE' | 'VERIFIED';
export type PaymentStatus = 'NOT_REQUIRED' | 'DUE' | 'PAID' | 'WAIVED' | 'REFUNDED';
export type WeighInStatus = 'NOT_REQUIRED' | 'PENDING' | 'PASSED' | 'FAILED';

export interface RuleVersionRefDto {
  id: string;
  ruleSetName: string;
  version: string;
}

export interface CompetitionDto {
  id: string;
  name: string;
  organizerName: string;
  federationId: string | null;
  federationName: string | null;
  country: string;
  city: string;
  address: string | null;
  startDate: string;
  endDate: string;
  ageReferenceDate: string | null;
  disciplines: Discipline[];
  status: CompetitionStatus;
  taoluRuleVersion: RuleVersionRefDto | null;
  sandaRuleVersion: RuleVersionRefDto | null;
  duplicatedFromId: string | null;
  closedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  counts: { arenas: number; categories: number; registrations: number };
  /** Statuts vers lesquels la compétition peut passer maintenant. */
  allowedTransitions: CompetitionStatus[];
  /** Ce qui empêche d'ouvrir les inscriptions (vide si rien). */
  openingBlockers: string[];
}

export interface ArenaDto {
  id: string;
  competitionId: string;
  number: number;
  name: string;
  status: 'ACTIVE' | 'PAUSED' | 'CLOSED';
  color: string | null;
  /** Heure de début prévue (phase 6), pour le calcul des horaires et des retards. */
  plannedStartAt: string | null;
}

export interface RuleSetDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  discipline: Discipline;
  scope: 'IWUF' | 'FEDERAL' | 'NATIONAL' | 'REGIONAL' | 'COMPETITION';
  federationId: string | null;
  versions: RuleVersionSummaryDto[];
}

export interface RuleVersionSummaryDto {
  id: string;
  version: string;
  status: RuleVersionStatus;
  sourceTitle: string;
  validatedAt: string | null;
  pendingCount: number;
}

export interface RuleVersionDto extends RuleVersionSummaryDto {
  ruleSetId: string;
  ruleSetName: string;
  discipline: Discipline;
  sourceEdition: string | null;
  sourceReference: string | null;
  effectiveFrom: string | null;
  notes: string | null;
  /** Configuration validée par le schéma du moteur de règles. */
  config: unknown;
  checksum: string | null;
  createdByName: string | null;
  createdAt: string;
  validatedByName: string | null;
  /** Raisons qui empêchent la validation (vide si validable). */
  validationBlockers: string[];
  usedByCompetitions: number;
}

export interface FederationDto {
  id: string;
  name: string;
  shortName: string | null;
  code: string | null;
  country: string | null;
}

export interface ClubDto {
  id: string;
  name: string;
  shortName: string | null;
  federationId: string | null;
  federationName: string | null;
  country: string | null;
  city: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  athleteCount: number;
}

/**
 * Athlète. Sans la permission `athletes.personal_data`, la date de naissance
 * est réduite à l'année, la licence et les notes sont masquées.
 */
export interface AthleteDto {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string | null;
  birthYear: number;
  sex: Sex;
  nationality: string | null;
  country: string | null;
  clubId: string | null;
  clubName: string | null;
  federationId: string | null;
  licenseNumber: string | null;
  level: string | null;
  administrativeStatus: AdministrativeStatus;
  notes: string | null;
  anonymized: boolean;
  personalDataVisible: boolean;
  registrationCount: number;
}

export interface AgeCategoryDto {
  id: string;
  code: string;
  name: string;
  discipline: Discipline | null;
  sex: CategorySex | null;
  minAge: number | null;
  maxAge: number | null;
  sortOrder: number;
  fromRuleVersion: boolean;
}

export interface WeightCategoryDto {
  id: string;
  code: string;
  name: string;
  sex: Sex;
  ageCategoryId: string | null;
  ageCategoryName: string | null;
  minWeightKg: string | null;
  maxWeightKg: string | null;
  isFederalException: boolean;
  notes: string | null;
  sortOrder: number;
  fromRuleVersion: boolean;
}

export interface CategoryDto {
  id: string;
  discipline: Discipline;
  code: string;
  name: string;
  sex: CategorySex;
  ageCategoryId: string | null;
  ageCategoryName: string | null;
  weightCategoryId: string | null;
  weightCategoryName: string | null;
  taoluEvent: string | null;
  weapon: string | null;
  level: string | null;
  technicalCategory: string | null;
  bracketFormat: string | null;
  sortOrder: number;
  registrationCount: number;
}

export interface RegistrationDto {
  id: string;
  competitionId: string;
  athleteId: string;
  athleteName: string;
  athleteSex: Sex;
  birthYear: number;
  clubId: string | null;
  clubName: string | null;
  categoryId: string | null;
  categoryCode: string | null;
  categoryName: string | null;
  discipline: Discipline;
  status: RegistrationStatus;
  administrativeStatus: AdministrativeStatus;
  weighInStatus: WeighInStatus;
  paymentStatus: PaymentStatus;
  feeAmountCents: number | null;
  bibNumber: string | null;
  ageAtReference: number | null;
  declaredWeightKg: string | null;
  notes: string | null;
  validatedAt: string | null;
  validatedByName: string | null;
  cancelledAt: string | null;
  createdAt: string;
  lastWeighIn: WeighInDto | null;
  /** Avertissements non bloquants du dernier contrôle (poids déclaré, etc.). */
  warnings?: string[];
}

export interface WeighInDto {
  id: string;
  registrationId: string;
  athleteName: string;
  measuredWeightKg: string;
  measuredAt: string;
  officerName: string;
  attemptNumber: number;
  result: 'COMPLIANT' | 'NON_COMPLIANT';
  /** Explication lisible du résultat (limite dépassée, etc.). */
  detail: string | null;
  plannedWeightCategoryName: string | null;
  validatedWeightCategoryName: string | null;
  reweighAuthorizedByName: string | null;
  notes: string | null;
}

export interface ImportRowReportDto {
  /** Numéro de ligne dans le fichier (1 = première ligne de données). */
  row: number;
  status: 'OK' | 'ERROR';
  errors: string[];
  warnings: string[];
  athlete: 'EXISTING' | 'NEW' | null;
  club: 'EXISTING' | 'NEW' | 'NONE' | null;
  summary: string | null;
}

export interface ImportReportDto {
  dryRun: boolean;
  committed: boolean;
  totals: { rows: number; ok: number; errors: number; newAthletes: number; newClubs: number; registrations: number };
  rows: ImportRowReportDto[];
}
