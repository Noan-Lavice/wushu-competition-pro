import { describe, expect, it } from 'vitest';
import {
  adjustClock,
  ClockError,
  clockDeadline,
  clockElapsedMs,
  clockRemainingMs,
  endClock,
  endRest,
  finishRound,
  initialClock,
  pauseClock,
  recoverClock,
  resetRound,
  restRemainingMs,
  resumeClock,
  startClock,
  startRest,
} from './sanda-clock.js';

const T0 = 1_800_000_000_000;

describe('Chronomètre officiel Sanda', () => {
  it('compte le temps uniquement quand il est en marche', () => {
    let clock = initialClock(60_000, 30_000, T0);
    expect(clockRemainingMs(clock, T0 + 5_000)).toBe(60_000);
    clock = startClock(clock, T0);
    expect(clockElapsedMs(clock, T0 + 12_345)).toBe(12_345);
    clock = pauseClock(clock, T0 + 20_000, 'Arrêt arbitre');
    expect(clock.pauseReason).toBe('Arrêt arbitre');
    // Le temps ne bouge plus pendant la pause.
    expect(clockElapsedMs(clock, T0 + 50_000)).toBe(20_000);
    clock = resumeClock(clock, T0 + 50_000);
    expect(clockElapsedMs(clock, T0 + 55_000)).toBe(25_000);
    expect(clockDeadline(clock)).toBe(T0 + 50_000 + 40_000);
    // Borné à la durée du round.
    expect(clockRemainingMs(clock, T0 + 200_000)).toBe(0);
  });

  it('enchaîne fin de round, repos et round suivant', () => {
    let clock = startClock(initialClock(60_000, 30_000, T0), T0);
    clock = finishRound(clock, T0 + 60_000);
    expect(clock).toMatchObject({ completedRounds: 1, elapsedMs: 60_000, phase: 'PAUSED' });
    clock = startRest(clock, T0 + 60_000, 2);
    expect(clock.phase).toBe('REST');
    expect(restRemainingMs(clock, T0 + 70_000)).toBe(20_000);
    expect(clockDeadline(clock)).toBe(T0 + 90_000);
    clock = endRest(clock, T0 + 90_000);
    expect(clock).toMatchObject({ phase: 'READY', round: 2, elapsedMs: 0, nextRound: null });
    clock = endClock(startClock(clock, T0 + 95_000), T0 + 100_000);
    expect(clock).toMatchObject({ phase: 'ENDED', elapsedMs: 5_000 });
  });

  it('passe directement au round suivant si le repos dure 0', () => {
    let clock = startClock(initialClock(60_000, 0, T0), T0);
    clock = startRest(finishRound(clock, T0 + 60_000), T0 + 60_000, 2);
    expect(clock).toMatchObject({ phase: 'READY', round: 2 });
  });

  it('refuse les actions impossibles', () => {
    const clock = initialClock(60_000, 30_000, T0);
    expect(() => pauseClock(clock, T0, null)).toThrow(ClockError);
    expect(() => resumeClock(clock, T0)).toThrow('Action « reprendre » impossible : chronomètre prêt');
    const running = startClock(clock, T0);
    expect(() => startClock(running, T0)).toThrow(ClockError);
    expect(() => adjustClock(running, T0, 1000)).toThrow(ClockError);
    const finished = finishRound(running, T0 + 60_000);
    expect(() => resetRound(finished, T0 + 60_000)).toThrow('Ce round est terminé : il ne se réinitialise plus');
    const ended = pauseClock(startClock(initialClock(60_000, 30_000, T0), T0), T0 + 60_000, null);
    expect(() => resumeClock(ended, T0 + 61_000)).toThrow('Le temps du round est écoulé : terminez le round');
  });

  it('corrige et réinitialise le temps d’un round arrêté', () => {
    let clock = pauseClock(startClock(initialClock(60_000, 30_000, T0), T0), T0 + 10_000, null);
    clock = adjustClock(clock, T0 + 11_000, 8_000);
    expect(clockElapsedMs(clock, T0 + 99_000)).toBe(8_000);
    expect(() => adjustClock(clock, T0, 61_000)).toThrow('Temps invalide');
    clock = resetRound(clock, T0 + 12_000);
    expect(clock).toMatchObject({ phase: 'READY', elapsedMs: 0 });
  });

  it('après un redémarrage du serveur, un chronomètre en marche est mis en pause et signalé', () => {
    const running = startClock(initialClock(60_000, 30_000, T0), T0);
    const recovered = recoverClock(running, T0 + 15_000);
    expect(recovered).toMatchObject({ phase: 'PAUSED', elapsedMs: 15_000, recovered: true, pauseReason: 'Redémarrage du serveur' });
    expect(resumeClock(recovered, T0 + 20_000).recovered).toBe(false);
    const ready = initialClock(60_000, 30_000, T0);
    expect(recoverClock(ready, T0 + 1)).toBe(ready);
  });
});
