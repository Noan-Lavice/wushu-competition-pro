/**
 * Calcul de l'âge sportif.
 *
 * Les règlements n'utilisent pas tous la même définition :
 *  - EXACT_DATE    : âge révolu à la date de référence de la compétition ;
 *  - CALENDAR_YEAR : année de la date de référence moins année de naissance
 *                    (l'âge « atteint dans l'année »).
 *
 * Le mode est un paramètre de la version de règlement : il n'est jamais
 * supposé par le logiciel.
 */
export type AgeCalculationMode = 'EXACT_DATE' | 'CALENDAR_YEAR';

function assertValidDate(value: Date, label: string): void {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new RangeError(`${label} invalide`);
  }
}

/**
 * Les dates de naissance et de référence sont des dates civiles : on compare
 * les composantes UTC (les dates sont stockées en `DATE` PostgreSQL, sans heure).
 */
export function computeAge(
  birthDate: Date,
  referenceDate: Date,
  mode: AgeCalculationMode = 'EXACT_DATE',
): number {
  assertValidDate(birthDate, 'Date de naissance');
  assertValidDate(referenceDate, 'Date de référence');
  if (birthDate.getTime() > referenceDate.getTime()) {
    throw new RangeError('La date de naissance est postérieure à la date de référence');
  }

  const years = referenceDate.getUTCFullYear() - birthDate.getUTCFullYear();
  if (mode === 'CALENDAR_YEAR') return years;

  const beforeBirthday =
    referenceDate.getUTCMonth() < birthDate.getUTCMonth() ||
    (referenceDate.getUTCMonth() === birthDate.getUTCMonth() &&
      referenceDate.getUTCDate() < birthDate.getUTCDate());
  return beforeBirthday ? years - 1 : years;
}
