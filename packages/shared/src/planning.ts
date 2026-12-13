/**
 * Horaires prévus et retards des aires (phase 6).
 *
 * Ce ne sont pas des règles sportives : les durées utilisées sont des
 * estimations saisies par l'organisation (temps entre deux combats, durée
 * moyenne d'un passage Taolu). Sans ces valeurs, aucun retard n'est calculé.
 */

export interface PlanningSettings {
  /** Temps moyen entre la fin d'un combat Sanda et le début du suivant (secondes). */
  sandaChangeoverSec: number;
  /** Durée moyenne d'un passage Taolu, appel et notation compris (secondes). */
  taoluPerformanceSec: number;
  /** Retard à partir duquel une aire est signalée (minutes). */
  delayThresholdMin: number;
}

/** État d'un élément du programme d'une aire (combat ou passage). */
export type PlanItemState = 'DONE' | 'RUNNING' | 'WAITING';

export interface PlanItem {
  id: string;
  /** Durée estimée de l'élément (secondes). */
  durationSec: number;
  state: PlanItemState;
  /** Début réel (ms), pour l'élément en cours. */
  startedAt: number | null;
  /** Horaire prévu (ms), s'il a été calculé. */
  scheduledAt: number | null;
}

export interface PlanProjection {
  id: string;
  projectedStartAt: number;
  projectedEndAt: number;
  /** Écart avec l'horaire prévu, en minutes (positif = en retard) ; null sans horaire prévu. */
  delayMin: number | null;
}

export interface ProgrammeProjection {
  items: PlanProjection[];
  /** Fin estimée du programme (ms) ; null s'il ne reste rien. */
  endsAt: number | null;
  /** Retard de l'aire : celui du prochain élément à commencer (ou de la fin de l'élément en cours). */
  delayMin: number | null;
}

const MATCH_DONE = ['FINISHED', 'VALIDATED', 'PUBLISHED', 'CANCELLED'];
const MATCH_RUNNING = ['IN_PROGRESS', 'PAUSED'];
const PERFORMANCE_DONE = ['SCORED', 'VALIDATED', 'PUBLISHED', 'DID_NOT_START', 'CANCELLED'];
const PERFORMANCE_RUNNING = ['IN_PROGRESS', 'SCORING'];

export function matchPlanState(status: string): PlanItemState {
  if (MATCH_DONE.includes(status)) return 'DONE';
  if (MATCH_RUNNING.includes(status)) return 'RUNNING';
  return 'WAITING';
}

export function performancePlanState(status: string): PlanItemState {
  if (PERFORMANCE_DONE.includes(status)) return 'DONE';
  if (PERFORMANCE_RUNNING.includes(status)) return 'RUNNING';
  return 'WAITING';
}

/**
 * Durée estimée d'un combat : tous les rounds prévus, les repos entre eux, plus
 * le temps de changement. Un combat qui se termine avant la limite est plus court :
 * l'estimation est volontairement prudente.
 */
export function sandaMatchDurationSec(
  match: { roundsCount: number; roundDurationSec: number; restDurationSec: number },
  changeoverSec: number,
): number {
  const rounds = Math.max(1, match.roundsCount);
  return rounds * match.roundDurationSec + (rounds - 1) * match.restDurationSec + changeoverSec;
}

const minutes = (ms: number) => Math.round(ms / 60_000);

/**
 * Projette le programme d'une aire à partir de l'heure actuelle : l'élément en
 * cours se termine au plus tôt maintenant, puis les éléments en attente
 * s'enchaînent dans l'ordre du programme.
 */
export function projectProgramme(items: readonly PlanItem[], options: { now: number; plannedStartAt: number | null }): ProgrammeProjection {
  const { now } = options;
  let cursor = Math.max(now, options.plannedStartAt ?? now);
  const projections: PlanProjection[] = [];
  let delayMin: number | null = null;
  let delayFound = false;

  const running = items.find((item) => item.state === 'RUNNING');
  if (running) {
    const startedAt = running.startedAt ?? now;
    const end = Math.max(now, startedAt + running.durationSec * 1000);
    projections.push({
      id: running.id,
      projectedStartAt: startedAt,
      projectedEndAt: end,
      delayMin: running.scheduledAt === null ? null : minutes(end - (running.scheduledAt + running.durationSec * 1000)),
    });
    cursor = end;
  }

  for (const item of items) {
    if (item.state !== 'WAITING') continue;
    const start = cursor;
    const end = start + item.durationSec * 1000;
    const delay = item.scheduledAt === null ? null : minutes(start - item.scheduledAt);
    projections.push({ id: item.id, projectedStartAt: start, projectedEndAt: end, delayMin: delay });
    if (!delayFound) {
      delayMin = delay;
      delayFound = true;
    }
    cursor = end;
  }

  if (!delayFound && running) delayMin = projections[0]?.delayMin ?? null;
  return { items: projections, endsAt: projections.length > 0 ? cursor : null, delayMin };
}

/**
 * Horaires prévus de chaque élément, enchaînés depuis l'heure de début de
 * l'aire (y compris les éléments déjà passés, pour garder le plan d'origine).
 */
export function baselineSchedule(items: readonly Pick<PlanItem, 'id' | 'durationSec'>[], startAt: number): { id: string; scheduledAt: number }[] {
  let cursor = startAt;
  return items.map((item) => {
    const scheduledAt = cursor;
    cursor += item.durationSec * 1000;
    return { id: item.id, scheduledAt };
  });
}
