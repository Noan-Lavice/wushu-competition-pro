import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { computeTaoluScore, rankTaolu, taoluRulesIssues, taoluRulesSchema, type TaoluJudgeEntry } from './taolu.js';

/**
 * Jeux de données de référence (dossier fixtures/taolu, voir son README) :
 * le moteur doit retrouver exactement les notes et le classement attendus.
 */
interface Fixture {
  titre: string;
  source: string;
  officiel: boolean;
  regles: unknown;
  passages: {
    athlete: string;
    notes: { groupe: string; siege: number; note?: string; composantes?: Record<string, string>; deductions?: string[] }[];
    deductionsJugeArbitre: string[];
    attendu: { groupes: Record<string, string>; finale: string | null };
  }[];
  decisions: string[][];
  classementAttendu: { athlete: string; rang: number | null }[];
}

const directory = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'taolu');
const files = readdirSync(directory).filter((name) => name.endsWith('.json')).sort();

describe('jeux de données de référence Taolu', () => {
  it('le dossier contient au moins un jeu', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    const fixture = JSON.parse(readFileSync(join(directory, file), 'utf8')) as Fixture;
    describe(`${file} — ${fixture.titre}${fixture.officiel ? ' (officiel)' : ' (non officiel)'}`, () => {
      const rules = taoluRulesSchema.parse(fixture.regles);

      it('règles cohérentes', () => {
        expect(taoluRulesIssues(rules)).toEqual([]);
      });

      const results = fixture.passages.map((passage) => {
        const entries: TaoluJudgeEntry[] = passage.notes.map((n) => ({
          panelCode: n.groupe,
          seat: n.siege,
          score: n.note ?? null,
          components: n.composantes ?? null,
          deductions: n.deductions ?? null,
        }));
        return { passage, result: computeTaoluScore(rules, entries, passage.deductionsJugeArbitre) };
      });

      for (const { passage, result } of results) {
        it(`notes de ${passage.athlete}`, () => {
          const panels = Object.fromEntries(result.panels.map((p) => [p.code, p.score]));
          expect(panels).toEqual(passage.attendu.groupes);
          expect(result.final).toBe(passage.attendu.finale);
        });
      }

      it('classement', () => {
        const ranking = rankTaolu(
          rules,
          results.map(({ passage, result }) => ({ id: passage.athlete, final: result.final, metrics: result.metrics })),
          fixture.decisions,
        );
        expect(ranking.rows.map((r) => ({ athlete: r.id, rang: r.rank }))).toEqual(fixture.classementAttendu);
      });
    });
  }
});
