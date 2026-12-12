/**
 * Chronomètre officiel d'un combat Sanda — machine à états pure.
 *
 * Le serveur est la seule autorité : il applique les actions avec SON heure
 * (`now`, en millisecondes epoch) et enregistre l'état. Les appareils affichent
 * le temps avec `clockElapsedMs` / `restRemainingMs` en corrigeant leur propre
 * heure par le décalage mesuré avec le serveur. Aucun appareil ne compte seul.
 */

export type ClockPhase = 'READY' | 'RUNNING' | 'PAUSED' | 'REST' | 'ENDED';

export interface SandaClockState {
  version: 1;
  phase: ClockPhase;
  /** Round en cours (READY : prochain round à disputer ; REST : round qui vient de finir). */
  round: number;
  roundDurationMs: number;
  restDurationMs: number;
  /** Temps de combat accumulé dans le round, hors segment en cours. */
  elapsedMs: number;
  /** Heure serveur du démarrage du segment en cours (RUNNING uniquement). */
  runningSince: number | null;
  /** Heure serveur du début du repos (REST uniquement). */
  restStartedAt: number | null;
  /** Interruption en cours (PAUSED) : motif et heure serveur. */
  pauseReason: string | null;
  pausedAt: number | null;
  /** Rounds entièrement disputés. */
  completedRounds: number;
  /** Pendant le repos : numéro du round qui suivra. */
  nextRound: number | null;
  /** Repris après un redémarrage du serveur : le temps doit être vérifié par la table. */
  recovered: boolean;
  updatedAt: number;
}

export class ClockError extends Error {}

export function initialClock(roundDurationMs: number, restDurationMs: number, now: number): SandaClockState {
  return {
    version: 1,
    phase: 'READY',
    round: 1,
    roundDurationMs,
    restDurationMs,
    elapsedMs: 0,
    runningSince: null,
    restStartedAt: null,
    pauseReason: null,
    pausedAt: null,
    completedRounds: 0,
    nextRound: null,
    recovered: false,
    updatedAt: now,
  };
}

/** Temps de combat écoulé dans le round, borné à la durée du round. */
export function clockElapsedMs(state: SandaClockState, now: number): number {
  const running = state.phase === 'RUNNING' && state.runningSince !== null ? Math.max(0, now - state.runningSince) : 0;
  return Math.min(state.roundDurationMs, state.elapsedMs + running);
}

export function clockRemainingMs(state: SandaClockState, now: number): number {
  return Math.max(0, state.roundDurationMs - clockElapsedMs(state, now));
}

export function restRemainingMs(state: SandaClockState, now: number): number {
  if (state.phase !== 'REST' || state.restStartedAt === null) return 0;
  return Math.max(0, state.restDurationMs - (now - state.restStartedAt));
}

/** Heure serveur à laquelle le serveur doit agir de lui-même (fin de round ou de repos). */
export function clockDeadline(state: SandaClockState): number | null {
  if (state.phase === 'RUNNING' && state.runningSince !== null) {
    return state.runningSince + (state.roundDurationMs - state.elapsedMs);
  }
  if (state.phase === 'REST' && state.restStartedAt !== null) return state.restStartedAt + state.restDurationMs;
  return null;
}

function expect(state: SandaClockState, phases: ClockPhase[], action: string): void {
  if (!phases.includes(state.phase)) {
    throw new ClockError(`Action « ${action} » impossible : chronomètre ${PHASE_LABELS[state.phase].toLowerCase()}`);
  }
}

export const PHASE_LABELS: Record<ClockPhase, string> = {
  READY: 'Prêt',
  RUNNING: 'En marche',
  PAUSED: 'En pause',
  REST: 'Repos',
  ENDED: 'Terminé',
};

export function startClock(state: SandaClockState, now: number): SandaClockState {
  expect(state, ['READY'], 'démarrer');
  return { ...state, phase: 'RUNNING', runningSince: now, recovered: false, updatedAt: now };
}

export function pauseClock(state: SandaClockState, now: number, reason: string | null): SandaClockState {
  expect(state, ['RUNNING'], 'pause');
  return {
    ...state,
    phase: 'PAUSED',
    elapsedMs: clockElapsedMs(state, now),
    runningSince: null,
    pauseReason: reason,
    pausedAt: now,
    updatedAt: now,
  };
}

export function resumeClock(state: SandaClockState, now: number): SandaClockState {
  expect(state, ['PAUSED'], 'reprendre');
  if (state.elapsedMs >= state.roundDurationMs) throw new ClockError('Le temps du round est écoulé : terminez le round');
  return { ...state, phase: 'RUNNING', runningSince: now, pauseReason: null, pausedAt: null, recovered: false, updatedAt: now };
}

/**
 * Termine le round en cours (temps écoulé ou fin anticipée par la table).
 * L'appelant décide ensuite : repos puis round suivant, ou fin du combat.
 */
export function finishRound(state: SandaClockState, now: number): SandaClockState {
  expect(state, ['RUNNING', 'PAUSED'], 'terminer le round');
  return {
    ...state,
    phase: 'PAUSED',
    elapsedMs: clockElapsedMs(state, now),
    runningSince: null,
    pauseReason: null,
    pausedAt: null,
    completedRounds: state.round,
    updatedAt: now,
  };
}

/** Après un round terminé : repos (ou round suivant directement si le repos dure 0). */
export function startRest(state: SandaClockState, now: number, nextRound: number): SandaClockState {
  if (state.phase !== 'PAUSED' || state.completedRounds !== state.round) throw new ClockError('Le round n’est pas terminé');
  if (state.restDurationMs === 0) return nextRoundReady(state, now, nextRound);
  return { ...state, phase: 'REST', restStartedAt: now, nextRound, updatedAt: now };
}

function nextRoundReady(state: SandaClockState, now: number, nextRound: number): SandaClockState {
  return {
    ...state,
    phase: 'READY',
    round: nextRound,
    elapsedMs: 0,
    runningSince: null,
    restStartedAt: null,
    nextRound: null,
    pauseReason: null,
    pausedAt: null,
    updatedAt: now,
  };
}

/** Fin du repos (heure atteinte, ou abrégé par la table) : le round suivant est prêt. */
export function endRest(state: SandaClockState, now: number): SandaClockState {
  expect(state, ['REST'], 'terminer le repos');
  return nextRoundReady(state, now, state.nextRound ?? state.round + 1);
}

export function endClock(state: SandaClockState, now: number): SandaClockState {
  return {
    ...state,
    phase: 'ENDED',
    elapsedMs: clockElapsedMs(state, now),
    runningSince: null,
    restStartedAt: null,
    nextRound: null,
    pauseReason: null,
    pausedAt: null,
    updatedAt: now,
  };
}

/** Correction manuelle du temps écoulé (chronomètre arrêté). */
export function adjustClock(state: SandaClockState, now: number, elapsedMs: number): SandaClockState {
  expect(state, ['PAUSED', 'READY'], 'corriger le temps');
  if (state.completedRounds === state.round) throw new ClockError('Ce round est terminé : son temps ne se corrige plus');
  if (!Number.isInteger(elapsedMs) || elapsedMs < 0 || elapsedMs > state.roundDurationMs) {
    throw new ClockError('Temps invalide');
  }
  const phase = state.phase === 'READY' && elapsedMs > 0 ? 'PAUSED' : state.phase;
  return { ...state, phase, elapsedMs, recovered: false, updatedAt: now };
}

/** Remet le round en cours à zéro (chronomètre arrêté). */
export function resetRound(state: SandaClockState, now: number): SandaClockState {
  expect(state, ['PAUSED', 'READY'], 'réinitialiser le round');
  if (state.completedRounds === state.round) throw new ClockError('Ce round est terminé : il ne se réinitialise plus');
  return { ...state, phase: 'READY', elapsedMs: 0, runningSince: null, pauseReason: null, pausedAt: null, recovered: false, updatedAt: now };
}

/**
 * Reprise après un redémarrage du serveur : un chronomètre qui tournait est
 * mis en pause avec le temps estimé, et signalé « à vérifier ». Un repos
 * en cours reprend tel quel (sa fin sera traitée par le serveur).
 */
export function recoverClock(state: SandaClockState, now: number): SandaClockState {
  if (state.phase !== 'RUNNING') return state;
  return {
    ...state,
    phase: 'PAUSED',
    elapsedMs: clockElapsedMs(state, now),
    runningSince: null,
    pauseReason: 'Redémarrage du serveur',
    pausedAt: now,
    recovered: true,
    updatedAt: now,
  };
}
