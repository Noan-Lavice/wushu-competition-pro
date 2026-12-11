import { describe, expect, it } from 'vitest';
import {
  arenaOfficialSchema,
  clockActionSchema,
  correctMatchResultSchema,
  generateBracketSchema,
  matchDecisionSchema,
  recordScoreEventSchema,
  swapBracketEntriesSchema,
} from './index.js';

const id = (n: number) => `01a2658a-fb01-75fc-8545-${String(n).padStart(12, '0')}`;

describe('requêtes du module Sanda', () => {
  it('tirage : têtes de série sans doublon, options par défaut prudentes', () => {
    const ok = generateBracketSchema.parse({ categoryId: id(1), format: 'SINGLE_ELIMINATION' });
    expect(ok).toMatchObject({ separateClubs: true, requireWeighIn: true, seeds: [] });
    const twice = generateBracketSchema.safeParse({
      categoryId: id(1),
      format: 'SINGLE_ELIMINATION',
      seeds: [
        { registrationId: id(2), seed: 1 },
        { registrationId: id(3), seed: 1 },
      ],
    });
    expect(twice.success).toBe(false);
    expect(twice.error!.issues[0]!.message).toBe('Tête de série n° 1 en double');
    expect(swapBracketEntriesSchema.safeParse({ positionA: 2, positionB: 2 }).success).toBe(false);
  });

  it('jury : un siège pour les juges de côté, aucun pour les autres fonctions', () => {
    expect(arenaOfficialSchema.safeParse({ userId: id(1), function: 'SANDA_JUDGE' }).success).toBe(false);
    expect(arenaOfficialSchema.safeParse({ userId: id(1), function: 'SANDA_JUDGE', seatNumber: 2 }).success).toBe(true);
    expect(arenaOfficialSchema.safeParse({ userId: id(1), function: 'CENTRAL_REFEREE', seatNumber: 1 }).success).toBe(false);
    expect(arenaOfficialSchema.parse({ userId: id(1), function: 'TABLE_SECRETARY' }).seatNumber).toBeNull();
  });

  it('chronomètre et saisie : actions connues, identifiant d’événement obligatoire', () => {
    expect(clockActionSchema.safeParse({ action: 'ADJUST', elapsedMs: 30_000 }).success).toBe(true);
    expect(clockActionSchema.safeParse({ action: 'ADJUST' }).success).toBe(false);
    expect(clockActionSchema.safeParse({ action: 'STOP_ALL' }).success).toBe(false);
    expect(recordScoreEventSchema.safeParse({ type: 'P1', corner: 'RED' }).success).toBe(false);
    expect(recordScoreEventSchema.safeParse({ clientEventId: id(9), type: 'P1', corner: 'GREEN' }).success).toBe(false);
  });

  it('décisions et corrections : motif obligatoire', () => {
    expect(matchDecisionSchema.safeParse({ winner: 'RED', method: 'FORFEIT', reason: '' }).success).toBe(false);
    expect(matchDecisionSchema.safeParse({ winner: 'RED', method: 'FORFEIT', reason: 'Absent' }).success).toBe(true);
    const short = correctMatchResultSchema.safeParse({ winner: 'BLUE', method: 'DECISION', reason: 'abc' });
    expect(short.success).toBe(false);
    expect(short.error!.issues[0]!.message).toBe('Motif obligatoire (5 caractères au moins)');
  });
});
