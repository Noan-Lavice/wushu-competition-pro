import { PAIRING_QR_PREFIX, type PairingQrPayload } from '@wcp/types';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type agent, createUser, CSRF, createCompetition, login, loginAdmin, startTestApp, type TestContext, uniqueName } from './helpers.js';

type Agent = ReturnType<typeof agent>;
const PASSWORD = 'Officiel2026Wushu';

/**
 * Appairage des appareils mobiles (phase 5) : QR code temporaire, appareil
 * autorisé ou en attente, secret d'appareil, connexion d'un officiel sur
 * l'appareil, révocation.
 */
describe('Appairage des appareils', () => {
  let ctx: TestContext;
  let admin: Agent;
  const http = () => request(ctx.app.getHttpServer());
  const identity = { name: 'Tablette aire 1', platform: 'ANDROID', kind: 'TABLET', appVersion: '0.5.0' };

  const newQr = async (body: object = { maxUses: 1, validityMinutes: 5 }) => {
    const res = await admin.post('/api/devices/pairing-sessions').set(CSRF).send(body);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body as { session: { id: string; state: string }; qr: string; payload: PairingQrPayload };
  };
  const pair = (token: string, name = identity.name) => http().post('/api/devices/pair').set(CSRF).send({ ...identity, name, pairingToken: token });
  const deviceLoginRaw = (username: string, deviceSecret: string) =>
    http().post('/api/auth/login').set(CSRF).send({ username, password: PASSWORD, client: 'device', deviceSecret });

  beforeAll(async () => {
    ctx = await startTestApp();
    admin = await loginAdmin(ctx);
  });
  afterAll(async () => {
    await ctx.close();
  });

  it('crée un QR code d’appairage temporaire avec l’identifiant et les adresses du serveur', async () => {
    const health = (await http().get('/api/system/health').expect(200)).body;
    expect(health.serverId).toMatch(/^[0-9a-f-]{36}$/);

    const competition = await createCompetition(ctx.prisma, uniqueName('Compétition appairage'), 1);
    const arena = await ctx.prisma.arena.findFirstOrThrow({ where: { competitionId: competition.id } });
    const created = await newQr({ maxUses: 3, validityMinutes: 30, competitionId: competition.id, arenaId: arena.id });
    expect(created.qr.startsWith(PAIRING_QR_PREFIX)).toBe(true);
    expect(JSON.parse(created.qr.slice(PAIRING_QR_PREFIX.length))).toEqual(created.payload);
    expect(created.payload.s).toBe(health.serverId);
    expect(created.payload.u.length).toBeGreaterThan(0);
    expect(created.payload.u[0]).toMatch(/^http:\/\/.+:\d+$/);
    expect(created.payload.t.length).toBeGreaterThanOrEqual(40);
    expect(created.session).toMatchObject({ state: 'ACTIVE', maxUses: 3, useCount: 0, arenaName: arena.name });
    // Le jeton n'est conservé que sous forme d'empreinte.
    const stored = await ctx.prisma.pairingSession.findUniqueOrThrow({ where: { id: created.session.id } });
    expect(stored.tokenHash).not.toContain(created.payload.t);

    // L'appareil appairé hérite de la compétition et de l'aire du QR code.
    const paired = await pair(created.payload.t);
    expect(paired.status, JSON.stringify(paired.body)).toBe(201);
    expect(paired.body).toMatchObject({ status: 'AUTHORIZED', serverId: health.serverId, competitionId: competition.id, arenaId: arena.id });
    const self = await http().get('/api/devices/self').set('x-wcp-device', paired.body.deviceSecret).expect(200);
    expect(self.body).toMatchObject({ status: 'AUTHORIZED', arenaName: arena.name, competitionName: competition.name });

    // Une aire d'une autre compétition est refusée.
    const other = await createCompetition(ctx.prisma, uniqueName('Autre compétition'), 1);
    const otherArena = await ctx.prisma.arena.findFirstOrThrow({ where: { competitionId: other.id } });
    expect((await admin.post('/api/devices/pairing-sessions').set(CSRF).send({ maxUses: 1, validityMinutes: 5, competitionId: competition.id, arenaId: otherArena.id })).status).toBe(404);
  });

  it('refuse un QR code déjà utilisé, expiré ou annulé', async () => {
    const once = await newQr();
    expect((await pair(once.payload.t)).status).toBe(201);
    const reused = await pair(once.payload.t, 'Deuxième tablette');
    expect(reused.status).toBe(401);
    expect(reused.body.message).toBe('Ce QR code d’appairage a déjà servi pour le nombre d’appareils prévu.');

    const expired = await newQr();
    await ctx.prisma.pairingSession.update({ where: { id: expired.session.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await pair(expired.payload.t)).body.message).toBe('Ce QR code d’appairage a expiré : générez-en un nouveau.');

    const cancelled = await newQr();
    const revoked = await admin.post(`/api/devices/pairing-sessions/${cancelled.session.id}/revoke`).set(CSRF).expect(200);
    expect(revoked.body.state).toBe('REVOKED');
    expect((await pair(cancelled.payload.t)).body.message).toBe('Ce QR code d’appairage a été annulé.');

    expect((await pair('jeton-inconnu-mais-assez-long-0123456789')).status).toBe(401);
    const list = (await admin.get('/api/devices/pairing-sessions').expect(200)).body as { id: string; state: string }[];
    expect(list.find((s) => s.id === once.session.id)!.state).toBe('USED');
    expect(list.find((s) => s.id === expired.session.id)!.state).toBe('EXPIRED');
  });

  it('partage un QR code entre plusieurs appareils sans dépasser le nombre prévu, même en simultané', async () => {
    const qr = await newQr({ maxUses: 2, validityMinutes: 5 });
    const results = await Promise.all([1, 2, 3, 4].map((n) => pair(qr.payload.t, `Téléphone ${n}`)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 201, 401, 401]);
    expect((await ctx.prisma.pairingSession.findUniqueOrThrow({ where: { id: qr.session.id } })).useCount).toBe(2);
  });

  it('connecte un officiel seulement sur un appareil autorisé, et lie la session à l’appareil', async () => {
    const username = uniqueName('juge.mobile');
    await createUser(admin, username);

    // Sans QR code : l'appareil attend l'autorisation d'un administrateur.
    const registered = await http().post('/api/devices/register').set(CSRF).send({ ...identity, name: 'Téléphone sans QR code' });
    expect(registered.status).toBe(201);
    expect(registered.body.status).toBe('PENDING');
    const secret = registered.body.deviceSecret as string;
    const pending = await deviceLoginRaw(username, secret);
    expect(pending.status).toBe(403);
    expect(pending.body.message).toBe('Appareil en attente d’autorisation : demandez à un administrateur de l’autoriser (menu Appareils).');
    expect((await http().get('/api/devices/self').set('x-wcp-device', secret).expect(200)).body.status).toBe('PENDING');

    await admin.post(`/api/devices/${registered.body.deviceId}/authorize`).set(CSRF).expect(201);
    const ok = await deviceLoginRaw(username, secret);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const session = await ctx.prisma.session.findUniqueOrThrow({ where: { id: ok.body.session.id } });
    expect(session).toMatchObject({ client: 'DEVICE', deviceId: registered.body.deviceId });
    const loginEvent = await ctx.prisma.loginEvent.findFirstOrThrow({ where: { username, success: true }, orderBy: { at: 'desc' } });
    expect(loginEvent.deviceId).toBe(registered.body.deviceId);

    // Mauvais secret : refusé, sans révéler si le compte existe.
    expect((await deviceLoginRaw(username, 'secret-inconnu-0123456789-abcdef')).status).toBe(401);

    const devices = (await admin.get('/api/devices').expect(200)).body as { id: string; activeSessions: number; paired: boolean }[];
    expect(devices.find((d) => d.id === registered.body.deviceId)).toMatchObject({ activeSessions: 1, paired: false });
  });

  it('révoque un appareil appairé : sessions coupées, secret inutilisable', async () => {
    const username = uniqueName('juge.revoque');
    await createUser(admin, username);
    const qr = await newQr();
    const paired = (await pair(qr.payload.t)).body;
    const { token } = (await deviceLoginRaw(username, paired.deviceSecret)).body;
    expect((await http().get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status).toBe(200);

    await admin.post(`/api/devices/${paired.deviceId}/revoke`).set(CSRF).send({ reason: 'Téléphone perdu' }).expect(201);
    expect((await http().get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status).toBe(401);
    expect((await http().get('/api/devices/self').set('x-wcp-device', paired.deviceSecret)).status).toBe(401);
    expect((await deviceLoginRaw(username, paired.deviceSecret)).status).toBe(401);
  });

  it('réserve les QR codes aux gestionnaires des appareils et protège l’appairage', async () => {
    const username = uniqueName('lecteur.qr');
    const id = await createUser(admin, username);
    await admin.post(`/api/users/${id}/roles`).set(CSRF).send({ roleCode: 'VIEWER' });
    const { agent: viewer } = await login(ctx, username, PASSWORD);
    expect((await viewer.post('/api/devices/pairing-sessions').set(CSRF).send({ maxUses: 1, validityMinutes: 5 })).status).toBe(403);
    // Bornes : 1 à 50 appareils, 1 à 240 minutes.
    expect((await admin.post('/api/devices/pairing-sessions').set(CSRF).send({ maxUses: 0, validityMinutes: 5 })).status).toBe(400);
    expect((await admin.post('/api/devices/pairing-sessions').set(CSRF).send({ maxUses: 1, validityMinutes: 241 })).status).toBe(400);
    // Sans l'en-tête anti-CSRF, l'appairage est refusé.
    expect((await http().post('/api/devices/register').send(identity)).status).toBe(403);
    const audit = await admin.get('/api/audit-logs').query({ action: 'device.pair' });
    expect(audit.body.items.length).toBeGreaterThan(0);
  });
});
