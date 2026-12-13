import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  agent,
  createUser,
  CSRF,
  login,
  loginAdmin,
  pairDevice,
  startTestApp,
  type TestContext,
  uniqueName,
} from './helpers.js';

describe('Authentification et sessions', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await startTestApp({ LOGIN_MAX_FAILED_ATTEMPTS: '5' });
  });
  afterAll(async () => {
    await ctx.close();
  });

  it('expose un point de santé public', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/api/system/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
  });

  it('refuse une route protégée sans session', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Authentification requise');
  });

  it('refuse une requête modifiante sans en-tête anti-CSRF', async () => {
    const res = await request(ctx.app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'x' });
    expect(res.status).toBe(403);
  });

  it('valide les données de connexion', async () => {
    const res = await request(ctx.app.getHttpServer()).post('/api/auth/login').set(CSRF).send({ username: '' });
    expect(res.status).toBe(400);
    expect(res.body.issues.map((i: { path: string }) => i.path)).toEqual(
      expect.arrayContaining(['username', 'password']),
    );
  });

  it('impose le changement du mot de passe initial puis donne accès', async () => {
    const admin = await loginAdmin(ctx);
    const me = await admin.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.mustChangePassword).toBe(false);
    expect(me.body.isSystemAdmin).toBe(true);
    const users = await admin.get('/api/users');
    expect(users.status).toBe(200);
  });

  it('bloque les routes métier tant que le mot de passe provisoire n’est pas changé', async () => {
    const admin = await loginAdmin(ctx);
    const username = uniqueName('nouveau');
    const res = await admin
      .post('/api/users')
      .set(CSRF)
      .send({ username, displayName: 'Nouveau', password: 'Provisoire2026', mustChangePassword: true });
    expect(res.status).toBe(201);

    const { agent: user, res: loginRes } = await login(ctx, username, 'Provisoire2026');
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.mustChangePassword).toBe(true);
    expect((await user.get('/api/dashboard/summary')).status).toBe(403);
    expect((await user.get('/api/auth/me')).status).toBe(200);

    const change = await user
      .post('/api/auth/change-password')
      .set(CSRF)
      .send({ currentPassword: 'Provisoire2026', newPassword: 'Definitif2026Ok' });
    expect(change.status).toBe(204);
    expect((await user.get('/api/dashboard/summary')).status).toBe(200);
  });

  it('journalise les échecs avec un message identique pour un compte inconnu ou un mauvais mot de passe', async () => {
    const admin = await loginAdmin(ctx);
    const username = uniqueName('journal');
    await createUser(admin, username);

    const unknown = await login(ctx, uniqueName('inconnu'), 'Nimporte2026');
    const bad = await login(ctx, username, 'Mauvais2026Mdp');
    expect(unknown.res.status).toBe(401);
    expect(bad.res.status).toBe(401);
    expect(unknown.res.body.message).toBe(bad.res.body.message);

    const events = await admin.get('/api/login-events').query({ username });
    expect(events.status).toBe(200);
    expect(events.body.items[0]).toMatchObject({ username, success: false, reason: 'BAD_PASSWORD' });
  });

  it('verrouille un compte après 5 échecs, puis l’administrateur le déverrouille', async () => {
    const admin = await loginAdmin(ctx);
    const username = uniqueName('verrou');
    const userId = await createUser(admin, username, 'BonMotDePasse2026');

    for (let i = 0; i < 5; i += 1) {
      const { res } = await login(ctx, username, 'MauvaisMotDePasse1');
      expect(res.status).toBe(401);
    }
    const locked = await login(ctx, username, 'BonMotDePasse2026');
    expect(locked.res.status).toBe(429);
    expect(locked.res.body.message).toContain('verrouillé');

    const unlock = await admin.post(`/api/users/${userId}/unlock`).set(CSRF);
    expect(unlock.status).toBe(201);
    const ok = await login(ctx, username, 'BonMotDePasse2026');
    expect(ok.res.status).toBe(200);

    const audit = await admin.get('/api/audit-logs').query({ action: 'auth.account_locked' });
    expect(audit.body.items.some((i: { entityId: string }) => i.entityId === userId)).toBe(true);
  });

  it('pose un cookie httpOnly pour le web et renvoie un jeton pour les appareils', async () => {
    const admin = await loginAdmin(ctx);
    const username = uniqueName('mobile');
    await createUser(admin, username);

    const web = await request(ctx.app.getHttpServer())
      .post('/api/auth/login')
      .set(CSRF)
      .send({ username, password: 'Officiel2026Wushu' });
    const cookie = String(web.headers['set-cookie']);
    expect(cookie).toContain('wcp_session=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(web.body.token).toBeUndefined();

    // Sans appareil appairé, pas de jeton Bearer.
    const unpaired = await request(ctx.app.getHttpServer())
      .post('/api/auth/login')
      .set(CSRF)
      .send({ username, password: 'Officiel2026Wushu', client: 'device' });
    expect(unpaired.status).toBe(400);
    const { deviceSecret } = await pairDevice(ctx, admin);
    const device = await request(ctx.app.getHttpServer())
      .post('/api/auth/login')
      .set(CSRF)
      .send({ username, password: 'Officiel2026Wushu', client: 'device', deviceSecret });
    expect(device.headers['set-cookie']).toBeUndefined();
    expect(typeof device.body.token).toBe('string');

    // Le jeton Bearer fonctionne sans en-tête anti-CSRF (pas de cookie automatique).
    const me = await request(ctx.app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${device.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.username).toBe(username);
  });

  it('invalide la session à la déconnexion', async () => {
    const admin = await loginAdmin(ctx);
    const username = uniqueName('logout');
    await createUser(admin, username);
    const { agent: user } = await login(ctx, username, 'Officiel2026Wushu');
    expect((await user.get('/api/auth/me')).status).toBe(200);
    expect((await user.post('/api/auth/logout').set(CSRF)).status).toBe(204);
    expect((await user.get('/api/auth/me')).status).toBe(401);
  });

  it('révoque les autres sessions lors d’un changement de mot de passe', async () => {
    const admin = await loginAdmin(ctx);
    const username = uniqueName('multi');
    await createUser(admin, username);
    const first = await login(ctx, username, 'Officiel2026Wushu');
    const second = await login(ctx, username, 'Officiel2026Wushu');

    const sessions = await first.agent.get('/api/auth/sessions');
    expect(sessions.body).toHaveLength(2);
    expect(sessions.body.filter((s: { current: boolean }) => s.current)).toHaveLength(1);

    await first.agent
      .post('/api/auth/change-password')
      .set(CSRF)
      .send({ currentPassword: 'Officiel2026Wushu', newPassword: 'NouveauMdp2026' });
    expect((await first.agent.get('/api/auth/me')).status).toBe(200);
    expect((await second.agent.get('/api/auth/me')).status).toBe(401);
  });

  it('refuse un changement de mot de passe avec un mot de passe actuel erroné', async () => {
    const admin = await loginAdmin(ctx);
    const username = uniqueName('mdp');
    await createUser(admin, username);
    const { agent: user } = await login(ctx, username, 'Officiel2026Wushu');
    const res = await user
      .post('/api/auth/change-password')
      .set(CSRF)
      .send({ currentPassword: 'Faux2026Faux', newPassword: 'NouveauMdp2026' });
    expect(res.status).toBe(401);
  });

  it('ne laisse pas un utilisateur révoquer la session d’un autre', async () => {
    const admin = await loginAdmin(ctx);
    const a = uniqueName('sessa');
    const b = uniqueName('sessb');
    await createUser(admin, a);
    await createUser(admin, b);
    const userA = await login(ctx, a, 'Officiel2026Wushu');
    const userB = await login(ctx, b, 'Officiel2026Wushu');
    const sessionB = userB.res.body.session.id as string;
    const res = await userA.agent.delete(`/api/auth/sessions/${sessionB}`).set(CSRF);
    expect(res.status).toBe(404);
    expect((await userB.agent.get('/api/auth/me')).status).toBe(200);
  });

  it('n’expose pas les informations système sans permission', async () => {
    const admin = await loginAdmin(ctx);
    const username = uniqueName('sansrole');
    await createUser(admin, username);
    const { agent: user } = await login(ctx, username, 'Officiel2026Wushu');
    expect((await user.get('/api/system/info')).status).toBe(403);
    const info = await admin.get('/api/system/info');
    expect(info.status).toBe(200);
    expect(info.body.database.connected).toBe(true);
    expect(info.body.serverId).toMatch(/[0-9a-f-]{36}/);
    expect(agent(ctx)).toBeDefined();
  });
});
