/**
 * Arrondis décimaux exacts.
 *
 * Les notes Taolu sont des décimaux (ex. 8,675). Les flottants binaires
 * produisent des erreurs (0,1 + 0,2 ≠ 0,3) qui peuvent changer un classement.
 * Le moteur travaille donc en entiers à l'échelle de 10^-6 puis arrondit selon
 * la règle choisie par la version de règlement.
 */
export type RoundingMode = 'HALF_UP' | 'HALF_EVEN' | 'TRUNCATE';

const INTERNAL_DECIMALS = 6;
const INTERNAL_SCALE = 10n ** BigInt(INTERNAL_DECIMALS);

/** Convertit un nombre ou une chaîne décimale en entier à l'échelle interne. */
export function toScaled(value: number | string): bigint {
  const text = typeof value === 'number' ? numberToPlainString(value) : value.trim();
  const match = /^(-)?(\d+)(?:[.,](\d+))?$/.exec(text);
  if (!match) throw new RangeError(`Valeur décimale invalide : ${String(value)}`);
  const [, sign, intPart, fracPart = ''] = match;
  if (fracPart.length > INTERNAL_DECIMALS) {
    throw new RangeError(`Précision supérieure à ${INTERNAL_DECIMALS} décimales : ${text}`);
  }
  const scaled = BigInt(intPart!) * INTERNAL_SCALE + BigInt(fracPart.padEnd(INTERNAL_DECIMALS, '0'));
  return sign ? -scaled : scaled;
}

export function fromScaled(value: bigint): number {
  return Number(value) / Number(INTERNAL_SCALE);
}

function numberToPlainString(value: number): string {
  if (!Number.isFinite(value)) throw new RangeError('Valeur non finie');
  // toFixed(6) suffit : les notes n'ont jamais plus de 6 décimales.
  return value.toFixed(INTERNAL_DECIMALS);
}

/** Arrondit un entier à l'échelle interne à `decimals` décimales. */
export function roundScaled(value: bigint, decimals: number, mode: RoundingMode): bigint {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > INTERNAL_DECIMALS) {
    throw new RangeError(`Nombre de décimales invalide : ${decimals}`);
  }
  const step = 10n ** BigInt(INTERNAL_DECIMALS - decimals);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const quotient = abs / step;
  const remainder = abs % step;

  let rounded = quotient;
  if (mode === 'HALF_UP') {
    if (remainder * 2n >= step) rounded += 1n;
  } else if (mode === 'HALF_EVEN') {
    const twice = remainder * 2n;
    if (twice > step || (twice === step && quotient % 2n === 1n)) rounded += 1n;
  }
  const result = rounded * step;
  return negative ? -result : result;
}

export function round(value: number | string, decimals: number, mode: RoundingMode): number {
  return fromScaled(roundScaled(toScaled(value), decimals, mode));
}

/**
 * Arrondit exactement le quotient `numerator / denominator` (numérateur à
 * l'échelle interne, dénominateur entier) à `decimals` décimales. Sert aux
 * moyennes : 25,55 / 3 n'a pas d'écriture décimale finie, on garde donc le
 * reste de la division pour décider de l'arrondi sans approximation.
 */
export function roundRatio(numerator: bigint, denominator: bigint, decimals: number, mode: RoundingMode): bigint {
  if (denominator <= 0n) throw new RangeError('Dénominateur invalide');
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > INTERNAL_DECIMALS) {
    throw new RangeError(`Nombre de décimales invalide : ${decimals}`);
  }
  if (numerator < 0n) return -roundRatio(-numerator, denominator, decimals, mode);
  const step = 10n ** BigInt(INTERNAL_DECIMALS - decimals);
  const divisor = denominator * step;
  const quotient = numerator / divisor;
  const twiceRemainder = (numerator % divisor) * 2n;
  let rounded = quotient;
  if (mode === 'HALF_UP') {
    if (twiceRemainder >= divisor) rounded += 1n;
  } else if (mode === 'HALF_EVEN') {
    if (twiceRemainder > divisor || (twiceRemainder === divisor && quotient % 2n === 1n)) rounded += 1n;
  }
  return rounded * step;
}

/** Valeur interne écrite en décimal : `decimals` chiffres après la virgule, ou sans zéros inutiles. */
export function formatScaled(value: bigint, decimals?: number): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const intPart = abs / INTERNAL_SCALE;
  let frac = (abs % INTERNAL_SCALE).toString().padStart(INTERNAL_DECIMALS, '0');
  if (decimals === undefined) frac = frac.replace(/0+$/, '');
  else frac = frac.slice(0, decimals).padEnd(decimals, '0');
  const text = frac.length > 0 ? `${intPart}.${frac}` : `${intPart}`;
  return negative && abs !== 0n ? `-${text}` : text;
}
