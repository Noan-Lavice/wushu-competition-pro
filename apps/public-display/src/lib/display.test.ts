import type { SandaClockState } from '@wcp/rules-engine';
import { REALTIME_EVENTS } from '@wcp/shared';
import { describe, expect, it } from 'vitest';
import { clockText, formatClock } from './clock';
import { eventsFor, frenchNumber, refreshDelay } from './display';

function clock(patch: Partial<SandaClockState>): SandaClockState {
  return {
    version: 1,
    phase: 'READY',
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
    ...patch,
  };
}

describe('chronomètre public', () => {
  it('formate le temps restant (dixièmes sous 10 s)', () => {
    expect(formatClock(125_400)).toBe('2:06');
    expect(formatClock(60_000)).toBe('1:00');
    expect(formatClock(9_870)).toBe('9,8');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-500)).toBe('0:00');
  });

  it('décrit chaque étape du combat', () => {
    expect(clockText(null, 0)).toBeNull();
    expect(clockText(clock({}), 0)).toEqual({ time: '2:00', label: 'Round 1', running: false, rest: false });
    const running = clockText(clock({ phase: 'RUNNING', runningSince: 1_000, elapsedMs: 0 }), 31_000);
    expect(running).toEqual({ time: '1:30', label: 'Round 1', running: true, rest: false });
    expect(clockText(clock({ phase: 'PAUSED', elapsedMs: 50_000, pausedAt: 1 }), 0)?.label).toBe('Round 1 · arrêt');
    expect(clockText(clock({ phase: 'PAUSED', elapsedMs: 120_000, completedRounds: 1 }), 0)?.label).toBe('Fin du round 1');
    const rest = clockText(clock({ phase: 'REST', restStartedAt: 0, completedRounds: 1, nextRound: 2 }), 15_000);
    expect(rest).toEqual({ time: '0:45', label: 'Repos · round 2 ensuite', running: true, rest: true });
    expect(clockText(clock({ phase: 'ENDED' }), 0)?.label).toBe('Combat terminé');
  });
});

describe('écran : relectures', () => {
  it('écoute les événements utiles selon le contenu', () => {
    expect(eventsFor('SANDA')).toContain(REALTIME_EVENTS.ARENA_CHANGED);
    expect(eventsFor('TAOLU')).toContain(REALTIME_EVENTS.PERFORMANCES_CHANGED);
    expect(eventsFor('GENERAL')).toContain(REALTIME_EVENTS.MATCHES_CHANGED);
    for (const mode of ['SANDA', 'TAOLU', 'GENERAL', null] as const) {
      expect(eventsFor(mode)).toContain(REALTIME_EVENTS.DISPLAY_CHANGED);
    }
    expect(refreshDelay('GENERAL')).toBeGreaterThan(refreshDelay('SANDA'));
  });

  it('écrit les notes avec une virgule décimale', () => {
    expect(frenchNumber('9.15')).toBe('9,15');
    expect(frenchNumber(null)).toBe('—');
    expect(frenchNumber('9', 2)).toBe('9,00');
    expect(frenchNumber('8.45', 2)).toBe('8,45');
    expect(frenchNumber('-0.1', 2)).toBe('-0,10');
    expect(frenchNumber('7.5', null)).toBe('7,5');
  });
});
