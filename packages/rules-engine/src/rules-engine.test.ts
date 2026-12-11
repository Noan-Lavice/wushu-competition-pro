import { describe, expect, it } from 'vitest';
import { canBeValidated, computeAge, round, ruleVersionHeaderSchema, toScaled } from './index.js';

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe('computeAge', () => {
  it("calcule l'âge révolu à la date de référence", () => {
    expect(computeAge(d('2010-06-15'), d('2026-06-14'))).toBe(15);
    expect(computeAge(d('2010-06-15'), d('2026-06-15'))).toBe(16);
    expect(computeAge(d('2010-06-15'), d('2026-12-31'))).toBe(16);
  });

  it("calcule l'âge atteint dans l'année en mode CALENDAR_YEAR", () => {
    expect(computeAge(d('2010-12-31'), d('2026-01-01'), 'CALENDAR_YEAR')).toBe(16);
    expect(computeAge(d('2010-12-31'), d('2026-01-01'), 'EXACT_DATE')).toBe(15);
  });

  it('gère les naissances un 29 février', () => {
    expect(computeAge(d('2008-02-29'), d('2026-02-28'))).toBe(17);
    expect(computeAge(d('2008-02-29'), d('2026-03-01'))).toBe(18);
  });

  it('refuse une date de naissance future ou invalide', () => {
    expect(() => computeAge(d('2030-01-01'), d('2026-01-01'))).toThrow(RangeError);
    expect(() => computeAge(new Date('invalid'), d('2026-01-01'))).toThrow(RangeError);
  });
});

describe('round', () => {
  it('évite les erreurs des flottants binaires', () => {
    expect(round(0.1 + 0.2, 2, 'HALF_UP')).toBe(0.3);
    expect(toScaled('8.675')).toBe(8_675_000n);
  });

  it('applique HALF_UP, HALF_EVEN et TRUNCATE', () => {
    expect(round('8.675', 2, 'HALF_UP')).toBe(8.68);
    expect(round('8.665', 2, 'HALF_EVEN')).toBe(8.66);
    expect(round('8.675', 2, 'HALF_EVEN')).toBe(8.68);
    expect(round('8.679', 2, 'TRUNCATE')).toBe(8.67);
    expect(round('-1.235', 2, 'HALF_UP')).toBe(-1.24);
  });

  it('refuse une précision non supportée', () => {
    expect(() => round('1.1234567', 2, 'HALF_UP')).toThrow(RangeError);
    expect(() => round('1.5', 7, 'HALF_UP')).toThrow(RangeError);
  });
});

describe('ruleVersionHeader', () => {
  it('bloque la validation tant que des points restent à confirmer', () => {
    const header = ruleVersionHeaderSchema.parse({
      discipline: 'SANDA',
      source: { title: 'Règlement fourni par l’organisateur', edition: 'à préciser' },
      ageCalculationMode: 'EXACT_DATE',
      pendingValidation: [{ key: 'round.duration', question: 'Durée officielle d’un round ?' }],
    });
    expect(canBeValidated(header)).toEqual({ ok: false, blocking: ['round.duration'] });
  });
});
