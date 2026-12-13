import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SyncEngine, backoffDelay, type SyncEngineState } from './engine.js';
import { FakeServer, SERVER, USER, enqueue, newOutbox, sandaEvent } from './test-support.test-utils.js';

describe('délai entre deux essais', () => {
  it('double à chaque échec jusqu’au maximum', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 50].map((n) => backoffDelay(n, 1_000, 30_000))).toEqual([
      1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000,
    ]);
  });
});

describe('envoi automatique', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('réessaie tant que le serveur est injoignable, puis vide la file', async () => {
    const { outbox } = await newOutbox();
    const server = new FakeServer();
    server.faults = ['network', 'network', 'timeout'];
    const states: SyncEngineState[] = [];
    const engine = new SyncEngine({
      outbox,
      getContext: () => ({ userId: USER, serverId: SERVER, transport: server }),
      minDelayMs: 1_000,
      maxDelayMs: 30_000,
      onChange: (s) => states.push(s),
    });
    await enqueue(outbox, sandaEvent());
    engine.start();
    await engine.idle();
    expect(engine.getState()).toMatchObject({ status: 'offline', consecutiveFailures: 1 });
    await vi.advanceTimersByTimeAsync(1_000);
    await engine.idle();
    expect(engine.getState()).toMatchObject({ status: 'offline', consecutiveFailures: 2 });
    await vi.advanceTimersByTimeAsync(2_000);
    await engine.idle();
    expect(engine.getState()).toMatchObject({ status: 'offline', consecutiveFailures: 3 });
    await vi.advanceTimersByTimeAsync(4_000);
    await engine.idle();
    expect(engine.getState()).toMatchObject({ status: 'done', consecutiveFailures: 0, lastError: null });
    expect(engine.getState().lastSuccessAt).not.toBeNull();
    expect(server.applied).toHaveLength(1);
    expect(states.some((s) => s.status === 'syncing')).toBe(true);
    engine.stop();
  });

  it('n’envoie qu’une fois à la fois et repasse pour les saisies arrivées pendant l’envoi', async () => {
    const { outbox } = await newOutbox();
    const server = new FakeServer();
    let concurrent = 0;
    let maxConcurrent = 0;
    const transport = {
      send: async (events: Parameters<FakeServer['send']>[0]) => {
        concurrent += 1;
        maxConcurrent = Math.max(maxConcurrent, concurrent);
        await Promise.resolve();
        const result = await server.send(events);
        concurrent -= 1;
        return result;
      },
    };
    const engine = new SyncEngine({ outbox, getContext: () => ({ userId: USER, serverId: SERVER, transport }) });
    engine.start();
    await engine.idle();
    for (let i = 0; i < 5; i++) {
      await enqueue(outbox, sandaEvent());
      engine.trigger();
    }
    await engine.idle();
    expect(maxConcurrent).toBe(1);
    expect(server.applied).toHaveLength(5);
    expect((await outbox.counts(USER)).pending).toBe(0);
    engine.stop();
  });

  it('attend une reconnexion quand la session a expiré, sans relance automatique', async () => {
    const { outbox } = await newOutbox();
    const server = new FakeServer();
    server.faults = ['http-401'];
    let loggedIn = true;
    const engine = new SyncEngine({ outbox, getContext: () => (loggedIn ? { userId: USER, serverId: SERVER, transport: server } : null) });
    await enqueue(outbox, sandaEvent());
    engine.start();
    await engine.idle();
    expect(engine.getState()).toMatchObject({ status: 'unauthenticated', nextAttemptAt: null });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(server.batches).toEqual([1]);
    loggedIn = false;
    engine.trigger();
    await engine.idle();
    expect(engine.getState().status).toBe('no-session');
    loggedIn = true;
    engine.trigger();
    await engine.idle();
    expect(engine.getState().status).toBe('done');
    engine.stop();
  });

  it('ne fait plus rien une fois arrêté', async () => {
    const { outbox } = await newOutbox();
    const server = new FakeServer();
    server.faults = ['network'];
    const engine = new SyncEngine({ outbox, getContext: () => ({ userId: USER, serverId: SERVER, transport: server }) });
    await enqueue(outbox, sandaEvent());
    engine.start();
    await engine.idle();
    engine.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(server.batches).toEqual([1]);
    expect(engine.getState().status).toBe('stopped');
    expect(await outbox.pending()).toHaveLength(1);
  });
});
