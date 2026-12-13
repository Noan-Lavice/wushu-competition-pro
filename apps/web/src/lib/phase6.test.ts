import { describe, expect, it } from 'vitest';
import { delayLabel, formatTime, fromLocalInput, secondsFrom, toLocalInput } from './board-format';

describe('suivi des aires : mise en forme', () => {
  it('décrit le retard, l’avance ou l’absence d’horaires', () => {
    expect(delayLabel(null)).toBe('horaires non calculés');
    expect(delayLabel(0)).toBe('à l’heure');
    expect(delayLabel(12)).toBe('12 min de retard');
    expect(delayLabel(-3)).toBe('3 min d’avance');
  });

  it('affiche une heure « HH:MM » ou un tiret', () => {
    expect(formatTime(null)).toBe('—');
    expect(formatTime(undefined)).toBe('—');
    expect(formatTime('2026-12-13T09:05:00.000Z')).toMatch(/^\d{2}:05$/);
  });

  it('fait l’aller-retour entre champ datetime-local et date ISO', () => {
    expect(toLocalInput(null)).toBe('');
    expect(fromLocalInput('')).toBeNull();
    expect(fromLocalInput('pas une date')).toBeNull();
    const iso = fromLocalInput('2026-12-13T14:30');
    expect(iso).not.toBeNull();
    expect(toLocalInput(iso)).toBe('2026-12-13T14:30');
  });

  it('convertit minutes et secondes saisies en secondes', () => {
    expect(secondsFrom('4', '0')).toBe(240);
    expect(secondsFrom('', '45')).toBe(45);
    expect(secondsFrom('1', '')).toBe(60);
    expect(secondsFrom('abc', '10')).toBe(0);
  });
});
