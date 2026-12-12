import { describe, expect, it } from 'vitest';
import {
  bracketSize,
  createRandom,
  drawSingleElimination,
  eliminationMatches,
  poolStandings,
  roundRobinMatches,
  seedOrder,
  type DrawParticipant,
} from './brackets.js';

const people = (n: number, club: (i: number) => string | null = () => null): DrawParticipant[] =>
  Array.from({ length: n }, (_, i) => ({ id: `a${String(i + 1).padStart(2, '0')}`, clubId: club(i), seed: null }));

describe('Tirage au sort', () => {
  it('est rejouable : même graine et mêmes participants → même tableau, quel que soit l’ordre fourni', () => {
    const list = people(7);
    const a = drawSingleElimination(list, 'graine-test', { separateClubs: false });
    const b = drawSingleElimination([...list].reverse(), 'graine-test', { separateClubs: false });
    expect(a.slots).toEqual(b.slots);
    const c = drawSingleElimination(list, 'autre-graine', { separateClubs: false });
    expect(c.slots).not.toEqual(a.slots);
  });

  it('le générateur produit une suite stable pour une graine', () => {
    const r1 = createRandom('x');
    const r2 = createRandom('x');
    const s1 = [r1(), r1(), r1()];
    expect([r2(), r2(), r2()]).toEqual(s1);
    expect(s1.every((v) => v >= 0 && v < 1)).toBe(true);
  });

  it('place les têtes de série aux positions standard et leur donne les exemptions', () => {
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    expect(bracketSize(5)).toBe(8);
    const list = people(5);
    list[3]!.seed = 1;
    list[0]!.seed = 2;
    const draw = drawSingleElimination(list, 's', { separateClubs: false });
    expect(draw.size).toBe(8);
    expect(draw.slots[0]).toBe('a04');
    expect(draw.slots[4]).toBe('a01');
    // Exemptions face aux têtes de série 1, 2 et 3.
    expect(draw.slots[1]).toBeNull();
    expect(draw.slots[5]).toBeNull();
    expect(draw.slots[7]).toBeNull();
    expect(draw.slots.filter(Boolean)).toHaveLength(5);
  });

  it('refuse des têtes de série mal numérotées', () => {
    const list = people(4);
    list[0]!.seed = 2;
    expect(() => drawSingleElimination(list, 's', { separateClubs: false })).toThrow('Têtes de série');
  });

  it('sépare les athlètes d’un même club au premier tour quand c’est possible', () => {
    // 8 athlètes, 4 clubs de 2 : toujours séparables.
    const list = people(8, (i) => `club${i % 4}`);
    for (const seed of ['a', 'b', 'c', 'd', 'e']) {
      const draw = drawSingleElimination(list, seed, { separateClubs: true });
      expect(draw.warnings).toEqual([]);
      for (let pair = 0; pair < 4; pair += 1) {
        const [x, y] = [draw.slots[pair * 2]!, draw.slots[pair * 2 + 1]!];
        expect(list.find((p) => p.id === x)!.clubId).not.toBe(list.find((p) => p.id === y)!.clubId);
      }
    }
    // 4 athlètes du même club : impossible, signalé.
    const same = drawSingleElimination(people(4, () => 'club'), 'a', { separateClubs: true });
    expect(same.warnings.length).toBe(2);
  });
});

describe('Élimination directe', () => {
  it('crée les combats sans combat pour les exemptions', () => {
    const draw = drawSingleElimination(people(5), 'g', { separateClubs: false });
    const matches = eliminationMatches(draw.slots, 'SHARED');
    // 5 athlètes → 1 combat au 1er tour, 2 demi-finales, 1 finale.
    // Exemptions pour les têtes de série 1, 2 et 3 : seul le combat 4 contre 5 a lieu.
    expect(matches.map((m) => m.key)).toEqual(['R1-2', 'R2-1', 'R2-2', 'R3-1']);
    expect(matches.find((m) => m.key === 'R1-2')!.next).toEqual({ key: 'R2-1', corner: 'BLUE' });
    const final = matches.find((m) => m.key === 'R3-1')!;
    expect(final.label).toBe('Finale');
    expect(final.red).toEqual({ type: 'WINNER', key: 'R2-1' });
    // Les exemptés entrent directement en demi-finale.
    expect(matches.find((m) => m.key === 'R2-1')!.red!.type).toBe('ENTRY');
    expect(matches.find((m) => m.key === 'R2-2')).toMatchObject({ red: { type: 'ENTRY' }, blue: { type: 'ENTRY' } });
  });

  it('ajoute le combat pour la 3e place avec les perdants des demi-finales', () => {
    const matches = eliminationMatches(['a', 'b', 'c', 'd'], 'MATCH');
    const third = matches.find((m) => m.isThirdPlace)!;
    expect(third).toMatchObject({ key: 'P3', red: { type: 'LOSER', key: 'R1-1' }, blue: { type: 'LOSER', key: 'R1-2' } });
    expect(matches.find((m) => m.key === 'R1-1')!.loserNext).toEqual({ key: 'P3', corner: 'RED' });
    expect(eliminationMatches(['a', 'b', 'c', 'd'], 'SHARED').some((m) => m.isThirdPlace)).toBe(false);
  });

  it('deux athlètes : une seule finale', () => {
    const matches = eliminationMatches(['a', 'b'], 'MATCH');
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ label: 'Finale', red: { type: 'ENTRY', participantId: 'a' } });
  });
});

describe('Poule unique', () => {
  it('chacun rencontre chacun une seule fois, au plus un combat par tour', () => {
    for (const n of [2, 3, 4, 5, 6]) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`);
      const matches = roundRobinMatches(ids);
      expect(matches).toHaveLength((n * (n - 1)) / 2);
      const pairs = new Set(matches.map((m) => [m.redId, m.blueId].sort().join('-')));
      expect(pairs.size).toBe(matches.length);
      const byRound = new Map<number, string[]>();
      for (const m of matches) byRound.set(m.round, [...(byRound.get(m.round) ?? []), m.redId, m.blueId]);
      for (const list of byRound.values()) expect(new Set(list).size).toBe(list.length);
    }
  });

  it('classe aux victoires, départage deux athlètes par la confrontation directe, signale le reste', () => {
    const results = [
      { redId: 'a', blueId: 'b', winner: 'BLUE' as const },
      { redId: 'a', blueId: 'c', winner: 'RED' as const },
      { redId: 'b', blueId: 'c', winner: 'RED' as const },
      { redId: 'd', blueId: 'a', winner: 'BLUE' as const },
      { redId: 'd', blueId: 'b', winner: 'RED' as const },
      { redId: 'd', blueId: 'c', winner: 'BLUE' as const },
    ];
    // a : 2 V, b : 2 V (b a battu a), c : 1 V, d : 1 V (c a battu d).
    const standings = poolStandings(['a', 'b', 'c', 'd'], results);
    expect(standings.map((s) => [s.participantId, s.rank, s.unresolvedTie])).toEqual([
      ['b', 1, false],
      ['a', 2, false],
      ['c', 3, false],
      ['d', 4, false],
    ]);

    const triangle = poolStandings(
      ['x', 'y', 'z'],
      [
        { redId: 'x', blueId: 'y', winner: 'RED' },
        { redId: 'y', blueId: 'z', winner: 'RED' },
        { redId: 'z', blueId: 'x', winner: 'RED' },
      ],
    );
    expect(triangle.every((s) => s.rank === 1 && s.unresolvedTie)).toBe(true);
  });
});
