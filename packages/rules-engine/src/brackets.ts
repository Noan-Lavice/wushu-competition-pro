/**
 * Tableaux de compétition : tirage au sort rejouable, élimination directe et
 * poule unique. Fonctions pures : même graine + mêmes participants → même
 * tableau, ce qui permet d'auditer et de rejouer un tirage.
 */

import type { Corner } from './sanda.js';

// -----------------------------------------------------------------------------
// Générateur pseudo-aléatoire déterministe
// -----------------------------------------------------------------------------

/** Hachage cyrb128 : chaîne → 4 entiers 32 bits (domaine public). */
function cyrb128(text: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < text.length; i += 1) {
    const k = text.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** Générateur sfc32 initialisé par la graine du tirage. Retourne un réel dans [0, 1[. */
export function createRandom(seed: string): () => number {
  let [a, b, c, d] = cyrb128(seed);
  const next = () => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  // Quelques tirages à vide pour bien mélanger l'état initial.
  for (let i = 0; i < 15; i += 1) next();
  return next;
}

/** Mélange de Fisher-Yates avec le générateur fourni (ne modifie pas l'entrée). */
export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

// -----------------------------------------------------------------------------
// Élimination directe
// -----------------------------------------------------------------------------

export interface DrawParticipant {
  id: string;
  clubId: string | null;
  /** Tête de série (1 = la meilleure), si le règlement en prévoit. */
  seed: number | null;
}

export function bracketSize(count: number): number {
  let size = 2;
  while (size < count) size *= 2;
  return size;
}

/**
 * Ordre standard des têtes de série dans un tableau : position i (de haut en
 * bas) → numéro de tête de série. Taille 8 : [1, 8, 4, 5, 2, 7, 3, 6].
 * Les numéros supérieurs au nombre de participants sont des exemptions, qui
 * tombent ainsi face aux meilleures têtes de série.
 */
export function seedOrder(size: number): number[] {
  if (size < 2 || (size & (size - 1)) !== 0) throw new RangeError('Taille de tableau invalide');
  let order = [1, 2];
  while (order.length < size) {
    const next = order.length * 2 + 1;
    order = order.flatMap((s) => [s, next - s]);
  }
  return order;
}

export interface EliminationDraw {
  size: number;
  /** Participant à chaque position (null = exemption). */
  slots: (string | null)[];
  warnings: string[];
}

export function drawSingleElimination(
  participants: readonly DrawParticipant[],
  seed: string,
  options: { separateClubs: boolean },
): EliminationDraw {
  if (participants.length < 2) throw new RangeError('Il faut au moins deux participants');
  const n = participants.length;
  const size = bracketSize(n);
  const sorted = [...participants].sort((a, b) => a.id.localeCompare(b.id));
  const seeded = sorted.filter((p) => p.seed !== null).sort((a, b) => a.seed! - b.seed!);
  seeded.forEach((p, index) => {
    if (p.seed !== index + 1) throw new RangeError('Têtes de série : numérotez-les 1, 2, 3… sans trou ni doublon');
  });
  if (seeded.length > n) throw new RangeError('Trop de têtes de série');

  const random = createRandom(seed);
  const unseeded = shuffle(
    sorted.filter((p) => p.seed === null),
    random,
  );
  const byNumber = new Map<number, DrawParticipant>();
  seeded.forEach((p) => byNumber.set(p.seed!, p));
  unseeded.forEach((p, index) => byNumber.set(seeded.length + index + 1, p));

  const order = seedOrder(size);
  const slots = order.map((num) => byNumber.get(num)?.id ?? null);
  const warnings: string[] = [];

  if (options.separateClubs) {
    const clubOf = new Map(participants.map((p) => [p.id, p.clubId]));
    const isSeeded = new Set(seeded.map((p) => p.id));
    const conflict = (pair: number) => {
      const a = slots[pair * 2];
      const b = slots[pair * 2 + 1];
      if (!a || !b) return false;
      const ca = clubOf.get(a);
      return !!ca && ca === clubOf.get(b);
    };
    const pairs = size / 2;
    for (let pair = 0; pair < pairs; pair += 1) {
      if (!conflict(pair)) continue;
      // On déplace l'athlète non tête de série de la paire en conflit.
      const movable = [pair * 2 + 1, pair * 2].find((i) => slots[i] && !isSeeded.has(slots[i]!));
      if (movable === undefined) continue;
      let fixed = false;
      for (let other = 0; other < size && !fixed; other += 1) {
        if (Math.floor(other / 2) === pair || !slots[other] || isSeeded.has(slots[other]!)) continue;
        [slots[movable], slots[other]] = [slots[other]!, slots[movable]!];
        if (!conflict(pair) && !conflict(Math.floor(other / 2))) fixed = true;
        else [slots[movable], slots[other]] = [slots[other]!, slots[movable]!];
      }
    }
    for (let pair = 0; pair < pairs; pair += 1) {
      if (conflict(pair)) warnings.push(`Premier tour : deux athlètes du même club se rencontrent (combat ${pair + 1})`);
    }
  }
  return { size, slots, warnings };
}

export type MatchSource =
  | { type: 'ENTRY'; participantId: string }
  | { type: 'WINNER'; key: string }
  | { type: 'LOSER'; key: string };

export interface MatchTemplate {
  key: string;
  /** Tour du tableau (1 = premier tour) ; le combat pour la 3e place porte le numéro du tour de la finale. */
  round: number;
  position: number;
  label: string;
  red: MatchSource | null;
  blue: MatchSource | null;
  next: { key: string; corner: Corner } | null;
  loserNext: { key: string; corner: Corner } | null;
  isThirdPlace: boolean;
}

export function roundLabel(round: number, totalRounds: number): string {
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return 'Finale';
  if (fromEnd === 1) return 'Demi-finales';
  if (fromEnd === 2) return 'Quarts de finale';
  if (fromEnd === 3) return 'Huitièmes de finale';
  if (fromEnd === 4) return 'Seizièmes de finale';
  return `Tour ${round}`;
}

/**
 * Combats d'un tableau à élimination directe. Les paires avec exemption ne
 * créent pas de combat : l'athlète est placé directement au tour suivant.
 * Coin rouge = position haute, coin bleu = position basse.
 */
export function eliminationMatches(slots: readonly (string | null)[], thirdPlace: 'MATCH' | 'SHARED' | 'NONE'): MatchTemplate[] {
  const size = slots.length;
  const totalRounds = Math.log2(size);
  if (!Number.isInteger(totalRounds) || size < 2) throw new RangeError('Taille de tableau invalide');

  // Source de chaque position au fil des tours : une entrée directe ou le vainqueur d'un combat.
  let sources: (MatchSource | null)[] = slots.map((id) => (id ? { type: 'ENTRY', participantId: id } : null));
  const templates: MatchTemplate[] = [];
  const byKey = new Map<string, MatchTemplate>();

  for (let round = 1; round <= totalRounds; round += 1) {
    const next: (MatchSource | null)[] = [];
    for (let pos = 0; pos < sources.length / 2; pos += 1) {
      const red = sources[pos * 2] ?? null;
      const blue = sources[pos * 2 + 1] ?? null;
      if (red && blue) {
        const key = `R${round}-${pos + 1}`;
        const template: MatchTemplate = {
          key,
          round,
          position: pos + 1,
          label: roundLabel(round, totalRounds),
          red,
          blue,
          next: null,
          loserNext: null,
          isThirdPlace: false,
        };
        templates.push(template);
        byKey.set(key, template);
        for (const [source, corner] of [
          [red, 'RED'],
          [blue, 'BLUE'],
        ] as const) {
          if (source.type === 'WINNER') byKey.get(source.key)!.next = { key, corner };
        }
        next.push({ type: 'WINNER', key });
      } else {
        // Exemption : l'athlète présent passe directement (ou personne).
        next.push(red ?? blue);
      }
    }
    sources = next;
  }

  if (thirdPlace === 'MATCH' && totalRounds >= 2) {
    const semis = templates.filter((t) => t.round === totalRounds - 1);
    if (semis.length === 2) {
      const key = 'P3';
      const template: MatchTemplate = {
        key,
        round: totalRounds,
        position: 2,
        label: 'Combat pour la 3e place',
        red: { type: 'LOSER', key: semis[0]!.key },
        blue: { type: 'LOSER', key: semis[1]!.key },
        next: null,
        loserNext: null,
        isThirdPlace: true,
      };
      semis[0]!.loserNext = { key, corner: 'RED' };
      semis[1]!.loserNext = { key, corner: 'BLUE' };
      templates.push(template);
    }
  }
  return templates;
}

// -----------------------------------------------------------------------------
// Poule unique (chacun contre chacun)
// -----------------------------------------------------------------------------

export interface PoolMatchTemplate {
  key: string;
  round: number;
  position: number;
  redId: string;
  blueId: string;
}

/**
 * Programme d'une poule par la méthode du cercle : chaque tour, chacun combat
 * au plus une fois ; avec un nombre impair, un athlète est exempt à chaque tour.
 */
export function roundRobinMatches(participantIds: readonly string[]): PoolMatchTemplate[] {
  if (participantIds.length < 2) throw new RangeError('Il faut au moins deux participants');
  const list: (string | null)[] = [...participantIds];
  if (list.length % 2 === 1) list.push(null);
  const n = list.length;
  const result: PoolMatchTemplate[] = [];
  let rotation = [...list];
  for (let round = 1; round < n; round += 1) {
    let position = 0;
    for (let i = 0; i < n / 2; i += 1) {
      const a = rotation[i]!;
      const b = rotation[n - 1 - i]!;
      if (a && b) {
        position += 1;
        // Alternance des coins pour équilibrer rouge et bleu.
        const swap = (round + i) % 2 === 0;
        result.push({ key: `P${round}-${position}`, round, position, redId: swap ? b : a, blueId: swap ? a : b });
      }
    }
    rotation = [rotation[0]!, rotation[n - 1]!, ...rotation.slice(1, n - 1)];
  }
  return result;
}

export interface PoolResult {
  redId: string;
  blueId: string;
  winner: Corner | null;
}

export interface PoolStanding {
  participantId: string;
  played: number;
  wins: number;
  losses: number;
  rank: number;
  /** Égalité que les critères automatiques ne départagent pas : décision de l'organisation. */
  unresolvedTie: boolean;
}

/**
 * Classement d'une poule : victoires, puis confrontation directe entre deux
 * athlètes à égalité. Au-delà (égalité à trois ou plus, ou confrontation non
 * disputée), l'égalité est signalée et laissée à l'organisation : aucun
 * critère réglementaire n'est inventé.
 */
export function poolStandings(participantIds: readonly string[], results: readonly PoolResult[]): PoolStanding[] {
  const stats = new Map(participantIds.map((id) => [id, { participantId: id, played: 0, wins: 0, losses: 0 }]));
  for (const r of results) {
    if (!r.winner) continue;
    const winnerId = r.winner === 'RED' ? r.redId : r.blueId;
    const loserId = r.winner === 'RED' ? r.blueId : r.redId;
    const w = stats.get(winnerId);
    const l = stats.get(loserId);
    if (!w || !l) continue;
    w.played += 1;
    w.wins += 1;
    l.played += 1;
    l.losses += 1;
  }
  const groups = new Map<number, string[]>();
  for (const s of stats.values()) groups.set(s.wins, [...(groups.get(s.wins) ?? []), s.participantId]);
  const orderedWins = [...groups.keys()].sort((a, b) => b - a);

  const standings: PoolStanding[] = [];
  let rank = 1;
  for (const wins of orderedWins) {
    const ids = groups.get(wins)!.sort();
    if (ids.length === 2) {
      const [a, b] = ids as [string, string];
      const direct = results.find((r) => r.winner && ((r.redId === a && r.blueId === b) || (r.redId === b && r.blueId === a)));
      if (direct) {
        const first = (direct.winner === 'RED' ? direct.redId : direct.blueId) === a ? a : b;
        const second = first === a ? b : a;
        standings.push({ ...stats.get(first)!, rank, unresolvedTie: false });
        standings.push({ ...stats.get(second)!, rank: rank + 1, unresolvedTie: false });
        rank += 2;
        continue;
      }
    }
    const tied = ids.length > 1;
    for (const id of ids) standings.push({ ...stats.get(id)!, rank, unresolvedTie: tied });
    rank += ids.length;
  }
  return standings;
}
