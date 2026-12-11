import type {
  AdministrativeStatus,
  CategorySex,
  CompetitionStatus,
  PaymentStatus,
  RegistrationStatus,
  RuleSetDto,
  RuleVersionStatus,
  Sex,
  WeighInStatus,
} from '@wcp/types';

/** Libellés français des valeurs codées de la phase 2. */

type BadgeVariant = 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'destructive';

export const SEX_LABELS: Record<Sex, string> = { MALE: 'Masculin', FEMALE: 'Féminin' };
export const SEX_SHORT: Record<Sex, string> = { MALE: 'M', FEMALE: 'F' };
export const CATEGORY_SEX_LABELS: Record<CategorySex, string> = { MALE: 'Masculin', FEMALE: 'Féminin', MIXED: 'Mixte' };

export const COMPETITION_STATUS_VARIANTS: Record<CompetitionStatus, BadgeVariant> = {
  PREPARATION: 'secondary',
  REGISTRATION_OPEN: 'success',
  REGISTRATION_CLOSED: 'warning',
  IN_PROGRESS: 'default',
  FINISHED: 'outline',
  ARCHIVED: 'outline',
};

/** Libellé du bouton qui fait passer la compétition à ce statut. */
export const COMPETITION_TRANSITION_LABELS: Record<CompetitionStatus, string> = {
  PREPARATION: 'Revenir en préparation',
  REGISTRATION_OPEN: 'Ouvrir les inscriptions',
  REGISTRATION_CLOSED: 'Clôturer les inscriptions',
  IN_PROGRESS: 'Démarrer la compétition',
  FINISHED: 'Clôturer la compétition',
  ARCHIVED: 'Archiver',
};

export const REGISTRATION_STATUS_LABELS: Record<RegistrationStatus, string> = {
  PENDING: 'À valider',
  VALIDATED: 'Validée',
  REJECTED: 'Refusée',
  CANCELLED: 'Annulée',
};
export const REGISTRATION_STATUS_VARIANTS: Record<RegistrationStatus, BadgeVariant> = {
  PENDING: 'warning',
  VALIDATED: 'success',
  REJECTED: 'destructive',
  CANCELLED: 'secondary',
};

export const WEIGH_IN_STATUS_LABELS: Record<WeighInStatus, string> = {
  NOT_REQUIRED: 'Sans pesée',
  PENDING: 'À peser',
  PASSED: 'Pesée conforme',
  FAILED: 'Pesée non conforme',
};
export const WEIGH_IN_STATUS_VARIANTS: Record<WeighInStatus, BadgeVariant> = {
  NOT_REQUIRED: 'outline',
  PENDING: 'warning',
  PASSED: 'success',
  FAILED: 'destructive',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  NOT_REQUIRED: 'Non demandé',
  DUE: 'À payer',
  PAID: 'Payé',
  WAIVED: 'Exonéré',
  REFUNDED: 'Remboursé',
};

export const ADMIN_STATUS_LABELS: Record<AdministrativeStatus, string> = {
  INCOMPLETE: 'Dossier incomplet',
  COMPLETE: 'Dossier complet',
  VERIFIED: 'Dossier vérifié',
};

export const RULE_SCOPE_LABELS: Record<RuleSetDto['scope'], string> = {
  IWUF: 'IWUF',
  FEDERAL: 'Fédéral',
  NATIONAL: 'National',
  REGIONAL: 'Régional',
  COMPETITION: 'Propre à une compétition',
};

export const RULE_VERSION_STATUS_LABELS: Record<RuleVersionStatus, string> = {
  DRAFT: 'Brouillon',
  VALIDATED: 'Validée',
  RETIRED: 'Retirée',
};
export const RULE_VERSION_STATUS_VARIANTS: Record<RuleVersionStatus, BadgeVariant> = {
  DRAFT: 'warning',
  VALIDATED: 'success',
  RETIRED: 'secondary',
};

export const AGE_MODE_LABELS = {
  EXACT_DATE: 'Âge exact à la date de référence',
  CALENDAR_YEAR: 'Âge atteint dans l’année (année de référence − année de naissance)',
} as const;

export const ARENA_STATUS_LABELS = { ACTIVE: 'Active', PAUSED: 'En pause', CLOSED: 'Fermée' } as const;

export const BRACKET_FORMAT_LABELS = {
  SINGLE_ELIMINATION: 'Élimination directe',
  ROUND_ROBIN: 'Poule (chacun contre chacun)',
  QUALIFICATION: 'Qualifications',
  COMBINED: 'Combiné',
} as const;

/** « 2026-03-14 » → « 14/03/2026 » (date civile, sans fuseau). */
export function formatDay(value: string | null | undefined): string {
  if (!value) return '—';
  const [y, m, d] = value.split('-');
  return `${d}/${m}/${y}`;
}

/** « 60.5 » → « 60,5 kg ». */
export function formatKg(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  return `${value.replace('.', ',')} kg`;
}

/** Fourchette de poids lisible : « 56 à 60 kg », « plus de 90 kg »… */
export function weightRange(min: string | null, max: string | null): string {
  if (min && max) return `${min.replace('.', ',')} à ${max.replace('.', ',')} kg`;
  if (max) return `jusqu’à ${max.replace('.', ',')} kg`;
  if (min) return `plus de ${min.replace('.', ',')} kg`;
  return 'sans limite';
}

export function ageRange(min: number | null, max: number | null): string {
  if (min !== null && max !== null) return min === max ? `${min} ans` : `${min} à ${max} ans`;
  if (min !== null) return `${min} ans et plus`;
  if (max !== null) return `jusqu’à ${max} ans`;
  return 'tous âges';
}
