/**
 * Médailles et tableau des médailles, communs au Taolu et au Sanda.
 *
 * Le rang vient du classement de la catégorie (ex aequo : même rang). La
 * médaille suit le rang : 1 or, 2 argent, 3 bronze. Le tableau des médailles
 * classe par nombre de médailles d'or, puis d'argent, puis de bronze (à
 * confirmer par l'organisation : certains règlements comptent des points).
 */
export type Medal = 'GOLD' | 'SILVER' | 'BRONZE';

export function medalForRank(rank: number | null): Medal | null {
  if (rank === 1) return 'GOLD';
  if (rank === 2) return 'SILVER';
  if (rank === 3) return 'BRONZE';
  return null;
}

export interface MedalResult {
  /** Clé de regroupement (club, pays...). */
  key: string;
  label: string;
  medal: Medal | null;
}

export interface MedalTableRow {
  key: string;
  label: string;
  rank: number;
  gold: number;
  silver: number;
  bronze: number;
  total: number;
}

export function medalTable(results: readonly MedalResult[]): MedalTableRow[] {
  const rows = new Map<string, MedalTableRow>();
  for (const result of results) {
    if (!result.medal) continue;
    const row = rows.get(result.key) ?? { key: result.key, label: result.label, rank: 0, gold: 0, silver: 0, bronze: 0, total: 0 };
    if (result.medal === 'GOLD') row.gold += 1;
    if (result.medal === 'SILVER') row.silver += 1;
    if (result.medal === 'BRONZE') row.bronze += 1;
    row.total += 1;
    rows.set(result.key, row);
  }
  const sorted = [...rows.values()].sort(
    (a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || a.label.localeCompare(b.label, 'fr'),
  );
  sorted.forEach((row, index) => {
    const previous = sorted[index - 1];
    row.rank =
      previous && previous.gold === row.gold && previous.silver === row.silver && previous.bronze === row.bronze ? previous.rank : index + 1;
  });
  return sorted;
}
