import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { openNodeSqlite } from './node-sqlite.js';
import { Outbox } from './outbox.js';
import { OUTBOX_SCHEMA_VERSION } from './storage.js';
import { COMPETITION, MATCH, SERVER, USER, enqueue, newOutbox, sandaEvent, taoluScore } from './test-support.test-utils.js';

describe('file d’attente locale', () => {
  it('crée ses tables une seule fois et garde les saisies après réouverture', async () => {
    const db = openNodeSqlite();
    const first = new Outbox(db, { newId: randomUUID });
    await first.init();
    await enqueue(first, sandaEvent());
    // Réouverture (redémarrage de l'application) : rien n'est perdu.
    const second = new Outbox(db, { newId: randomUUID });
    await second.init();
    expect(await second.pending()).toHaveLength(1);
    expect(await db.all<{ user_version: number }>('PRAGMA user_version')).toEqual([{ user_version: OUTBOX_SCHEMA_VERSION }]);
  });

  it('attribue un identifiant et une heure, et valide la saisie avec le schéma du serveur', async () => {
    const now = new Date('2026-12-13T10:00:00.000Z');
    const { outbox } = await newOutbox(() => now);
    const entry = await enqueue(outbox, sandaEvent('P2', 'BLUE', 2), USER, 'Coup de pied — bleu');
    expect(entry.status).toBe('PENDING');
    expect(entry.clientEventId).toMatch(/^[0-9a-f-]{36}$/);
    expect(entry.event).toMatchObject({
      kind: 'sanda.event',
      clientEventId: entry.clientEventId,
      clientCreatedAt: now.toISOString(),
      competitionId: COMPETITION,
      matchId: MATCH,
      payload: { type: 'P2', corner: 'BLUE', roundNumber: 2 },
    });
    expect(entry.targetId).toBe(MATCH);
    expect(entry.summary).toBe('Coup de pied — bleu');

    await expect(
      outbox.enqueue({
        event: { kind: 'sanda.event', competitionId: COMPETITION, matchId: 'pas-un-id', payload: { type: 'P1', corner: 'RED' } },
        serverId: SERVER,
        userId: USER,
        userName: 'Juge',
        summary: 'x',
      }),
    ).rejects.toThrow(/Saisie invalide/);
    expect(await outbox.pending()).toHaveLength(1);
  });

  it('ignore une saisie ajoutée deux fois avec le même identifiant', async () => {
    const { outbox } = await newOutbox();
    const id = randomUUID();
    await enqueue(outbox, { ...sandaEvent(), clientEventId: id });
    await enqueue(outbox, { ...sandaEvent(), clientEventId: id });
    expect(await outbox.pending()).toHaveLength(1);
    expect((await outbox.logEntries())[0]?.message).toMatch(/doublon/);
  });

  it('ne donne à envoyer que les saisies de l’officiel connecté, dans l’ordre', async () => {
    const { outbox } = await newOutbox();
    const other = randomUUID();
    const a = await enqueue(outbox, sandaEvent('P1'));
    await enqueue(outbox, taoluScore(), other);
    const c = await enqueue(outbox, sandaEvent('P2'));
    expect((await outbox.due(USER, SERVER)).map((e) => e.clientEventId)).toEqual([a.clientEventId, c.clientEventId]);
    expect(await outbox.due(USER, 'autre-serveur')).toEqual([]);
    expect(await outbox.counts(USER)).toEqual({ pending: 2, pendingOtherUsers: 1, confirmed: 0, needsAttention: 0 });
  });

  it('sort une saisie de la file seulement sur une réponse définitive', async () => {
    let now = new Date('2026-12-13T10:00:00.000Z');
    const { outbox } = await newOutbox(() => now);
    const a = await enqueue(outbox, sandaEvent());
    const b = await enqueue(outbox, sandaEvent());
    const c = await enqueue(outbox, sandaEvent());
    await outbox.settle(a.clientEventId, 'APPLIED', null);
    await outbox.settle(b.clientEventId, 'CONFLICT', 'Saisie arrivée après la fin du round 1');
    await outbox.deferRetry(c.clientEventId, 'Réessayez', new Date(now.getTime() + 5_000));
    expect(await outbox.due(USER, SERVER)).toEqual([]);
    now = new Date(now.getTime() + 5_000);
    expect((await outbox.due(USER, SERVER)).map((e) => e.clientEventId)).toEqual([c.clientEventId]);

    // Une réponse arrivée en retard ne change pas une saisie déjà réglée.
    await outbox.settle(a.clientEventId, 'REJECTED', 'tardif');
    expect((await outbox.get(a.clientEventId))?.status).toBe('APPLIED');

    expect(await outbox.counts(USER)).toEqual({ pending: 1, pendingOtherUsers: 0, confirmed: 1, needsAttention: 1 });
    await outbox.acknowledge();
    expect((await outbox.counts(USER)).needsAttention).toBe(0);
    expect((await outbox.logEntries()).some((l) => l.message.includes('Conflit') && l.clientEventId === b.clientEventId)).toBe(true);
  });

  it('n’efface jamais une saisie en attente ni un conflit non vu', async () => {
    let now = new Date('2026-12-01T10:00:00.000Z');
    const { outbox } = await newOutbox(() => now);
    const pending = await enqueue(outbox, sandaEvent());
    const applied = await enqueue(outbox, sandaEvent());
    const conflict = await enqueue(outbox, sandaEvent());
    await outbox.settle(applied.clientEventId, 'APPLIED', null);
    await outbox.settle(conflict.clientEventId, 'CONFLICT', 'round terminé');
    now = new Date('2026-12-13T10:00:00.000Z');
    expect(await outbox.prune(new Date('2026-12-10T00:00:00.000Z'))).toBe(1);
    const left = (await outbox.history()).map((e) => e.clientEventId).sort();
    expect(left).toEqual([pending.clientEventId, conflict.clientEventId].sort());
  });

  it('filtre l’historique par combat ou passage', async () => {
    const { outbox } = await newOutbox();
    await enqueue(outbox, sandaEvent());
    await enqueue(outbox, taoluScore());
    expect((await outbox.history({ targetId: MATCH })).map((e) => e.kind)).toEqual(['sanda.event']);
    expect(await outbox.history()).toHaveLength(2);
  });
});
