import { REALTIME_EVENTS, REALTIME_NAMESPACE } from '@wcp/shared';
import type { TimeSyncResponse } from '@wcp/types';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, CSRF, login, loginAdmin, startTestApp, type TestContext, uniqueName } from './helpers.js';

function connect(ctx: TestContext, token?: string): Socket {
  return io(`${ctx.baseUrl}${REALTIME_NAMESPACE}`, {
    transports: ['websocket'],
    auth: token ? { token } : {},
    reconnection: false,
    forceNew: true,
  });
}

function waitFor<T>(socket: Socket, event: string, timeoutMs = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Délai dépassé en attendant ${event}`)), timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

async function deviceToken(ctx: TestContext, username: string): Promise<{ token: string; sessionId: string }> {
  const res = await request(ctx.app.getHttpServer())
    .post('/api/auth/login')
    .set(CSRF)
    .send({ username, password: 'Officiel2026Wushu', client: 'device' });
  return { token: res.body.token, sessionId: res.body.session.id };
}

describe('Temps réel (Socket.IO)', () => {
  let ctx: TestContext;
  let username: string;

  beforeAll(async () => {
    ctx = await startTestApp();
    const admin = await loginAdmin(ctx);
    username = uniqueName('temps');
    await createUser(admin, username);
  });
  afterAll(async () => {
    await ctx.close();
  });

  it('refuse une connexion sans session valide', async () => {
    const socket = connect(ctx, 'jeton-invalide');
    const error = await waitFor<Error>(socket, 'connect_error');
    expect(error.message).toBe('UNAUTHORIZED');
    socket.close();
  });

  it("synchronise l'horloge avec le serveur", async () => {
    const { token } = await deviceToken(ctx, username);
    const socket = connect(ctx, token);
    const welcome = await waitFor<{ serverTime: number }>(socket, REALTIME_EVENTS.WELCOME);
    expect(Math.abs(welcome.serverTime - Date.now())).toBeLessThan(5000);

    const clientSentAt = Date.now();
    const response = (await socket.emitWithAck(REALTIME_EVENTS.TIME_SYNC, { clientSentAt })) as TimeSyncResponse;
    const clientReceivedAt = Date.now();
    expect(response.clientSentAt).toBe(clientSentAt);
    expect(response.serverReceivedAt).toBeGreaterThanOrEqual(clientSentAt - 1000);
    expect(response.serverSentAt).toBeLessThanOrEqual(clientReceivedAt + 1000);
    socket.close();
  });

  it('déconnecte immédiatement le socket quand la session est révoquée', async () => {
    const { token } = await deviceToken(ctx, username);
    const socket = connect(ctx, token);
    await waitFor(socket, 'connect');
    const revoked = waitFor<{ reason: string }>(socket, REALTIME_EVENTS.SESSION_REVOKED);
    const disconnected = waitFor<string>(socket, 'disconnect');

    const logout = await request(ctx.app.getHttpServer())
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logout.status).toBe(204);
    expect((await revoked).reason).toBe('LOGOUT');
    expect(await disconnected).toBe('io server disconnect');
  });
});

describe('Appareils', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await startTestApp();
  });
  afterAll(async () => {
    await ctx.close();
  });

  it('révoque un appareil et coupe ses sessions', async () => {
    const admin = await loginAdmin(ctx);
    const username = uniqueName('tablette');
    await createUser(admin, username);
    const { res } = await login(ctx, username, 'Officiel2026Wushu');
    const sessionId = res.body.session.id as string;

    // L'enregistrement par QR code arrive en phase 5 : l'appareil est créé directement ici.
    const device = await ctx.prisma.device.create({
      data: { name: 'Tablette aire 1', platform: 'ANDROID', kind: 'TABLET', status: 'AUTHORIZED' },
    });
    await ctx.prisma.session.update({ where: { id: sessionId }, data: { deviceId: device.id } });

    const list = await admin.get('/api/devices');
    expect(list.body.some((d: { id: string }) => d.id === device.id)).toBe(true);

    const revoke = await admin.post(`/api/devices/${device.id}/revoke`).set(CSRF).send({ reason: 'Tablette perdue' });
    expect(revoke.status).toBe(201);
    expect(revoke.body.status).toBe('REVOKED');

    const session = await ctx.prisma.session.findUniqueOrThrow({ where: { id: sessionId } });
    expect(session.revokedReason).toBe('DEVICE_REVOKED');

    const reauthorize = await admin.post(`/api/devices/${device.id}/authorize`).set(CSRF);
    expect(reauthorize.status).toBe(400);

    const audit = await admin.get('/api/audit-logs').query({ action: 'device.revoke' });
    expect(audit.body.items[0].metadata).toMatchObject({ reason: 'Tablette perdue', sessionsRevoked: 1 });
  });

  it('réserve la gestion des appareils aux rôles autorisés', async () => {
    const admin = await loginAdmin(ctx);
    const username = uniqueName('lecteur');
    const id = await createUser(admin, username);
    await admin.post(`/api/users/${id}/roles`).set(CSRF).send({ roleCode: 'VIEWER' });
    const { agent: viewer } = await login(ctx, username, 'Officiel2026Wushu');
    expect((await viewer.get('/api/devices')).status).toBe(403);
  });
});
