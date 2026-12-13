import type { SandaClockState } from '@wcp/rules-engine';
import { describe, expect, it } from 'vitest';
import { clockView, decimalsOf, formatClock, formatScore, isInRound, keypadInput } from './format';

function clock(partial: Partial<SandaClockState>): SandaClockState {
  return {
    version: 1,
    phase: 'RUNNING',
    round: 1,
    roundDurationMs: 120_000,
    restDurationMs: 60_000,
    elapsedMs: 0,
    runningSince: null,
    restStartedAt: null,
    pauseReason: null,
    pausedAt: null,
    completedRounds: 0,
    nextRound: null,
    recovered: false,
    updatedAt: 0,
    ...partial,
  } as SandaClockState;
}

describe('pavé numérique des notes', () => {
  const type = (keys: string[]) => keys.reduce((value, key) => keypadInput(value, key), '');

  it('saisit une note décimale avec la virgule', () => {
    expect(type(['8', ',', '5', '5'])).toBe('8,55');
  });

  it('commence par « 0, » quand on tape la virgule en premier', () => {
    expect(type([',', '3'])).toBe('0,3');
  });

  it('refuse une deuxième virgule et plus de trois décimales', () => {
    expect(type(['9', ',', '1', ',', '2', '3', '4'])).toBe('9,123');
  });

  it('remplace le zéro initial et limite la partie entière à trois chiffres', () => {
    expect(type(['0', '7'])).toBe('7');
    expect(type(['1', '2', '3', '4'])).toBe('123');
  });

  it('efface le dernier caractère ou toute la saisie', () => {
    expect(keypadInput('8,5', '←')).toBe('8,');
    expect(keypadInput('8,5', 'C')).toBe('');
    expect(keypadInput('8', 'x')).toBe('8');
  });
});

describe('affichage des notes', () => {
  it('affiche la virgule décimale française et complète les décimales', () => {
    expect(formatScore('8.5', 2)).toBe('8,50');
    expect(formatScore('-0.1')).toBe('-0,1');
    expect(formatScore('9', 0)).toBe('9');
    expect(formatScore(null)).toBe('—');
  });

  it('déduit le nombre de décimales du pas de notation', () => {
    expect(decimalsOf('0.01')).toBe(2);
    expect(decimalsOf('0.10')).toBe(1);
    expect(decimalsOf('1')).toBe(0);
    expect(decimalsOf(null)).toBe(0);
  });
});

describe('chronomètre', () => {
  it('affiche les minutes, puis les dixièmes sous 10 secondes', () => {
    expect(formatClock(120_000)).toBe('2:00');
    expect(formatClock(61_200)).toBe('1:02');
    expect(formatClock(9_450)).toBe('9,4');
    expect(formatClock(9_450, false)).toBe('0:10');
    expect(formatClock(-5)).toBe('0:00');
  });

  it('n’accepte des saisies que pendant un round en cours', () => {
    expect(isInRound('IN_PROGRESS', clock({ phase: 'RUNNING' }))).toBe(true);
    expect(isInRound('IN_PROGRESS', clock({ phase: 'PAUSED' }))).toBe(true);
    expect(isInRound('IN_PROGRESS', clock({ phase: 'PAUSED', completedRounds: 1 }))).toBe(false);
    expect(isInRound('IN_PROGRESS', clock({ phase: 'REST', completedRounds: 1 }))).toBe(false);
    expect(isInRound('READY', clock({ phase: 'READY' }))).toBe(false);
    expect(isInRound('IN_PROGRESS', null)).toBe(false);
  });

  it('décrit l’état du chronomètre', () => {
    expect(clockView(null, 0)).toBeNull();
    expect(clockView(clock({ phase: 'READY', round: 2 }), 0)).toMatchObject({ mainMs: 120_000, label: 'Round 2 — prêt', ticking: false });
    expect(clockView(clock({ phase: 'ENDED', elapsedMs: 240_000 }), 0)).toMatchObject({ mainMs: 0, label: 'Combat terminé' });
  });
});
