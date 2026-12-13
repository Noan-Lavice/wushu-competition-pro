import { describe, expect, it } from 'vitest';
import { baselineSchedule, matchPlanState, performancePlanState, type PlanItem, projectProgramme, sandaMatchDurationSec } from './planning.js';

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 13, 9, 0); // 9 h 00

function item(id: string, state: PlanItem['state'], scheduledMin: number | null, startedMin: number | null = null, durationMin = 10): PlanItem {
  return {
    id,
    state,
    durationSec: durationMin * 60,
    scheduledAt: scheduledMin === null ? null : T0 + scheduledMin * MIN,
    startedAt: startedMin === null ? null : T0 + startedMin * MIN,
  };
}

describe('horaires des aires', () => {
  it('estime la durée d’un combat : rounds, repos entre les rounds, changement', () => {
    expect(sandaMatchDurationSec({ roundsCount: 3, roundDurationSec: 120, restDurationSec: 60 }, 180)).toBe(3 * 120 + 2 * 60 + 180);
    expect(sandaMatchDurationSec({ roundsCount: 1, roundDurationSec: 90, restDurationSec: 60 }, 0)).toBe(90);
  });

  it('classe les combats et passages : terminé, en cours, en attente', () => {
    expect(matchPlanState('VALIDATED')).toBe('DONE');
    expect(matchPlanState('IN_PROGRESS')).toBe('RUNNING');
    expect(matchPlanState('READY')).toBe('WAITING');
    expect(performancePlanState('SCORED')).toBe('DONE');
    expect(performancePlanState('DID_NOT_START')).toBe('DONE');
    expect(performancePlanState('SCORING')).toBe('RUNNING');
    expect(performancePlanState('CALLED')).toBe('WAITING');
  });

  it('enchaîne les horaires prévus depuis l’heure de début de l’aire', () => {
    const plan = baselineSchedule([item('a', 'WAITING', null), item('b', 'WAITING', null, null, 5), item('c', 'WAITING', null)], T0);
    expect(plan.map((p) => (p.scheduledAt - T0) / MIN)).toEqual([0, 10, 15]);
  });

  it('ne signale aucun retard quand le programme est à l’heure', () => {
    const items = [item('a', 'DONE', 0), item('b', 'RUNNING', 10, 10), item('c', 'WAITING', 20)];
    const projection = projectProgramme(items, { now: T0 + 15 * MIN, plannedStartAt: T0 });
    expect(projection.delayMin).toBe(0);
    expect((projection.endsAt! - T0) / MIN).toBe(30);
  });

  it('reporte le retard de l’élément en cours sur les suivants', () => {
    // Le combat b a commencé à 9 h 18 au lieu de 9 h 10 : le suivant partira 8 minutes en retard.
    const items = [item('a', 'DONE', 0), item('b', 'RUNNING', 10, 18), item('c', 'WAITING', 20), item('d', 'WAITING', 30)];
    const projection = projectProgramme(items, { now: T0 + 20 * MIN, plannedStartAt: T0 });
    expect(projection.delayMin).toBe(8);
    expect(projection.items.find((p) => p.id === 'd')?.delayMin).toBe(8);
  });

  it('un élément qui dure plus que prévu se termine au plus tôt maintenant', () => {
    const items = [item('b', 'RUNNING', 0, 0), item('c', 'WAITING', 10)];
    const projection = projectProgramme(items, { now: T0 + 25 * MIN, plannedStartAt: T0 });
    expect(projection.items[0]?.projectedEndAt).toBe(T0 + 25 * MIN);
    expect(projection.delayMin).toBe(15);
  });

  it('une aire à l’arrêt prend du retard à mesure que le temps passe', () => {
    const items = [item('a', 'WAITING', 0), item('b', 'WAITING', 10)];
    expect(projectProgramme(items, { now: T0 - 30 * MIN, plannedStartAt: T0 }).delayMin).toBe(0);
    expect(projectProgramme(items, { now: T0 + 12 * MIN, plannedStartAt: T0 }).delayMin).toBe(12);
  });

  it('sans horaire prévu, le programme est projeté sans retard calculé', () => {
    const projection = projectProgramme([item('a', 'WAITING', null)], { now: T0, plannedStartAt: null });
    expect(projection.delayMin).toBeNull();
    expect(projection.endsAt).toBe(T0 + 10 * MIN);
  });

  it('un programme terminé n’a ni fin estimée ni retard', () => {
    const projection = projectProgramme([item('a', 'DONE', 0)], { now: T0, plannedStartAt: T0 });
    expect(projection).toEqual({ items: [], endsAt: null, delayMin: null });
  });
});
