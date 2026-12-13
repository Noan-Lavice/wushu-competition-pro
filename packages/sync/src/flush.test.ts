import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { flushOutbox } from './flush.js';
import { FakeServer, SERVER, USER, enqueue, newOutbox, sandaEvent, taoluScore } from './test-support.test-utils.js';

function context(server: FakeServer, userId = USER) {
  return { userId, serverId: SERVER, transport: server };
}

describe('envoi de la file', () => {
  it('envoie tout, puis ne renvoie plus rien', async () => {
    const { outbox } = await newOutbox();
    const server = new FakeServer();
    for (let i = 0; i < 5; i++) await enqueue(outbox, sandaEvent());
    const report = await flushOutbox(outbox, context(server));
    expect(report).toMatchObject({ state: 'done', sent: 5, applied: 5, duplicates: 0, serverTime: 1_700_000_000_000 });
    expect(server.applied).toHaveLength(5);
    expect(await flushOutbox(outbox, context(server))).toMatchObject({ state: 'idle', sent: 0 });
    expect(await outbox.counts(USER)).toMatchObject({ pending: 0, confirmed: 5 });
  });

  it('découpe en lots', async () => {
    const { outbox } = await newOutbox();
    const server = new FakeServer();
    for (let i = 0; i < 7; i++) await enqueue(outbox, sandaEvent());
    await flushOutbox(outbox, context(server), { batchSize: 3 });
    expect(server.batches).toEqual([3, 3, 1]);
  });

  it('garde tout en file quand le serveur est injoignable', async () => {
    const { outbox } = await newOutbox();
    const server = new FakeServer();
    server.faults = ['network'];
    await enqueue(outbox, sandaEvent());
    await enqueue(outbox, taoluScore());
    const report = await flushOutbox(outbox, context(server));
    expect(report).toMatchObject({ state: 'offline', sent: 0 });
    expect(report.error).toMatch(/injoignable/);
    const pending = await outbox.pending();
    expect(pending.map((e) => [e.status, e.attempts])).toEqual([
      ['PENDING', 1],
      ['PENDING', 1],
    ]);
    expect(server.applied).toHaveLength(0);
    // Retour du réseau : tout part.
    expect(await flushOutbox(outbox, context(server))).toMatchObject({ state: 'done', applied: 2 });
  });

  it('ne compte pas deux fois une saisie dont la réponse s’est perdue', async () => {
    const { outbox } = await newOutbox();
    const server = new FakeServer();
    const a = await enqueue(outbox, sandaEvent());
    server.faults = ['lose-response'];
    expect(await flushOutbox(outbox, context(server))).toMatchObject({ state: 'offline' });
    // Le serveur l'a pourtant enregistrée.
    expect(server.applied).toHaveLength(1);
    expect((await outbox.get(a.clientEventId))?.status).toBe('PENDING');
    // Renvoi : le serveur répond « déjà reçue », la file est vidée, rien n'est compté deux fois.
    expect(await flushOutbox(outbox, context(server))).toMatchObject({ state: 'done', duplicates: 1, applied: 0 });
    expect(server.applied).toHaveLength(1);
    expect((await outbox.get(a.clientEventId))?.status).toBe('DUPLICATE');
  });

  it('enregistre conflits et refus avec leur motif, sans bloquer les autres', async () => {
    const { outbox } = await newOutbox();
    const server = new FakeServer();
    const a = await enqueue(outbox, sandaEvent());
    const b = await enqueue(outbox, sandaEvent());
    const c = await enqueue(outbox, sandaEvent());
    server.forced.set(a.clientEventId, { status: 'CONFLICT', message: 'Saisie arrivée après la fin du round 1 : elle n’est pas comptée.' });
    server.forced.set(b.clientEventId, { status: 'REJECTED', message: 'Vous n’êtes pas juge de ce combat.' });
    const report = await flushOutbox(outbox, context(server));
    expect(report).toMatchObject({ state: 'done', conflicts: 1, rejected: 1, applied: 1 });
    expect(await outbox.get(a.clientEventId)).toMatchObject({ status: 'CONFLICT', lastError: expect.stringContaining('round 1') });
    expect(await outbox.get(b.clientEventId)).toMatchObject({ status: 'REJECTED', lastError: expect.stringContaining('juge') });
    expect((await outbox.get(c.clientEventId))?.status).toBe('APPLIED');
    expect((await outbox.counts(USER)).needsAttention).toBe(2);
  });

  it('renvoie plus tard une saisie pour laquelle le serveur demande un nouvel essai', async () => {
    let now = new Date('2026-12-13T10:00:00.000Z');
    const { outbox } = await newOutbox(() => now);
    const server = new FakeServer();
    const a = await enqueue(outbox, sandaEvent());
    server.forced.set(a.clientEventId, { status: 'RETRY', message: 'Base occupée' });
    expect(await flushOutbox(outbox, context(server), { retryDelayMs: 5_000, now: () => now })).toMatchObject({ retried: 1 });
    // Pas de nouvel essai avant le délai.
    expect(await flushOutbox(outbox, context(server), { now: () => now })).toMatchObject({ state: 'idle' });
    now = new Date(now.getTime() + 5_000);
    server.forced.clear();
    expect(await flushOutbox(outbox, context(server), { now: () => now })).toMatchObject({ applied: 1 });
  });

  it('garde en file une saisie sans réponse dans le lot', async () => {
    let now = new Date('2026-12-13T10:00:00.000Z');
    const { outbox } = await newOutbox(() => now);
    const server = new FakeServer();
    const a = await enqueue(outbox, sandaEvent());
    server.omitted.add(a.clientEventId);
    expect(await flushOutbox(outbox, context(server), { now: () => now })).toMatchObject({ retried: 1 });
    expect((await outbox.get(a.clientEventId))?.status).toBe('PENDING');
    now = new Date(now.getTime() + 10_000);
    server.omitted.clear();
    expect(await flushOutbox(outbox, context(server), { now: () => now })).toMatchObject({ duplicates: 1 });
    expect(server.applied).toHaveLength(1);
  });

  it('isole une saisie refusée en bloc et envoie les autres', async () => {
    const { outbox } = await newOutbox();
    const server = new FakeServer();
    const a = await enqueue(outbox, sandaEvent());
    const bad = await enqueue(outbox, sandaEvent());
    const c = await enqueue(outbox, sandaEvent());
    server.poisoned.add(bad.clientEventId);
    const report = await flushOutbox(outbox, context(server));
    expect(report).toMatchObject({ state: 'done', applied: 2, rejected: 1 });
    expect(server.batches).toEqual([3, 1, 1, 1]);
    expect((await outbox.get(a.clientEventId))?.status).toBe('APPLIED');
    expect(await outbox.get(bad.clientEventId)).toMatchObject({ status: 'REJECTED', lastError: 'Données invalides' });
    expect((await outbox.get(c.clientEventId))?.status).toBe('APPLIED');
  });

  it('s’arrête sans rien perdre si la session a expiré ou si l’appareil est révoqué', async () => {
    const { outbox } = await newOutbox();
    const server = new FakeServer();
    await enqueue(outbox, sandaEvent());
    server.faults = ['http-401'];
    expect(await flushOutbox(outbox, context(server))).toMatchObject({ state: 'unauthenticated' });
    server.faults = ['http-403'];
    expect(await flushOutbox(outbox, context(server))).toMatchObject({ state: 'forbidden' });
    server.faults = ['http-500'];
    expect(await flushOutbox(outbox, context(server))).toMatchObject({ state: 'server-error' });
    expect(await outbox.pending()).toHaveLength(1);
    expect(server.applied).toHaveLength(0);
  });

  it('n’envoie pas les saisies d’un autre officiel avec la session en cours', async () => {
    const { outbox } = await newOutbox();
    const server = new FakeServer();
    const other = randomUUID();
    await enqueue(outbox, sandaEvent(), other);
    expect(await flushOutbox(outbox, context(server))).toMatchObject({ state: 'idle' });
    expect(await flushOutbox(outbox, context(server, other))).toMatchObject({ state: 'done', applied: 1 });
  });

  it('survit à une suite de pannes au hasard sans perte ni doublon', async () => {
    const { outbox } = await newOutbox();
    const server = new FakeServer();
    const ids: string[] = [];
    const faults = ['network', 'timeout', 'lose-response', 'http-500'] as const;
    let seed = 7;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    for (let step = 0; step < 60; step++) {
      for (let i = 0; i < 1 + Math.floor(random() * 3); i++) ids.push((await enqueue(outbox, sandaEvent())).clientEventId);
      if (random() < 0.6) server.faults.push(faults[Math.floor(random() * faults.length)]!);
      await flushOutbox(outbox, context(server), { batchSize: 1 + Math.floor(random() * 5) });
    }
    server.faults = [];
    await flushOutbox(outbox, context(server));
    expect(await outbox.pending()).toEqual([]);
    const appliedIds = server.applied.map((e) => e.clientEventId);
    expect(new Set(appliedIds).size).toBe(appliedIds.length);
    expect(appliedIds.sort()).toEqual([...ids].sort());
  });
});
