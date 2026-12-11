import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createCompetition,
  createUser,
  CSRF,
  login,
  loginAdmin,
  startTestApp,
  type TestContext,
  uniqueName,
} from './helpers.js';

describe('Utilisateurs, rôles et permissions', () => {
  let ctx: TestContext;
  let admin: Awaited<ReturnType<typeof loginAdmin>>;

  beforeAll(async () => {
    ctx = await startTestApp();
    admin = await loginAdmin(ctx);
  });
  afterAll(async () => {
    await ctx.close();
  });

  it('liste les 12 rôles système et le catalogue des permissions', async () => {
    const roles = await admin.get('/api/roles');
    expect(roles.status).toBe(200);
    const systemRoles = roles.body.filter((r: { isSystem: boolean }) => r.isSystem);
    expect(systemRoles).toHaveLength(12);
    expect(systemRoles[0].code).toBe('ADMIN');
    const permissions = await admin.get('/api/permissions');
    expect(permissions.body.length).toBeGreaterThan(50);
  });

  it('crée un compte, refuse les doublons et les données invalides', async () => {
    const username = uniqueName('juge');
    await createUser(admin, username);
    const duplicate = await admin
      .post('/api/users')
      .set(CSRF)
      .send({ username, displayName: 'Doublon', password: 'Officiel2026Wushu' });
    expect(duplicate.status).toBe(409);

    const invalid = await admin
      .post('/api/users')
      .set(CSRF)
      .send({ username: 'a b', displayName: '', password: 'court' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.issues.map((i: { path: string }) => i.path)).toEqual(
      expect.arrayContaining(['username', 'displayName', 'password']),
    );
  });

  it('refuse tout accès métier à un compte sans rôle', async () => {
    const username = uniqueName('vide');
    await createUser(admin, username);
    const { agent: user } = await login(ctx, username, 'Officiel2026Wushu');
    expect((await user.get('/api/users')).status).toBe(403);
    expect((await user.get('/api/roles')).status).toBe(403);
    expect((await user.get('/api/audit-logs')).status).toBe(403);
    const summary = await user.get('/api/dashboard/summary');
    expect(summary.status).toBe(200);
    expect(summary.body.users).toBeNull();
    expect(summary.body.recentActions).toBeNull();
  });

  it('applique les périmètres : un organisateur de compétition reste dans sa compétition', async () => {
    const compA = await createCompetition(ctx.prisma, 'Open de test A');
    const compB = await createCompetition(ctx.prisma, 'Open de test B');
    const orgaName = uniqueName('orga');
    const orgaId = await createUser(admin, orgaName);
    const judgeId = await createUser(admin, uniqueName('jugetaolu'));

    const assign = await admin
      .post(`/api/users/${orgaId}/roles`)
      .set(CSRF)
      .send({ roleCode: 'ORGANIZER', competitionId: compA.id });
    expect(assign.status).toBe(201);
    expect(assign.body.roles[0]).toMatchObject({ roleCode: 'ORGANIZER', scope: 'COMPETITION', competitionName: 'Open de test A' });

    const { agent: orga } = await login(ctx, orgaName, 'Officiel2026Wushu');
    // Peut voir les comptes pour désigner des officiels…
    expect((await orga.get('/api/users')).status).toBe(200);
    // …mais pas créer de compte (action globale).
    const create = await orga
      .post('/api/users')
      .set(CSRF)
      .send({ username: uniqueName('x'), displayName: 'X', password: 'Officiel2026Wushu' });
    expect(create.status).toBe(403);

    // Attribue un rôle de juge dans SA compétition et sur une de ses aires.
    const inA = await orga
      .post(`/api/users/${judgeId}/roles`)
      .set(CSRF)
      .send({ roleCode: 'TAOLU_JUDGE', competitionId: compA.id, arenaId: compA.arenas[0]!.id });
    expect(inA.status).toBe(201);
    expect(inA.body.roles[0]).toMatchObject({ scope: 'ARENA', arenaName: 'Aire 1' });

    // Mais pas dans une autre compétition.
    const inB = await orga
      .post(`/api/users/${judgeId}/roles`)
      .set(CSRF)
      .send({ roleCode: 'TAOLU_JUDGE', competitionId: compB.id });
    expect(inB.status).toBe(403);

    // Ni le rôle d'administrateur, ni un rôle global.
    const adminRole = await orga.post(`/api/users/${judgeId}/roles`).set(CSRF).send({ roleCode: 'ADMIN' });
    expect(adminRole.status).toBe(403);
    expect(adminRole.body.message).toContain('system.admin');
    const globalOrganizer = await orga
      .post(`/api/users/${judgeId}/roles`)
      .set(CSRF)
      .send({ roleCode: 'ORGANIZER' });
    expect(globalOrganizer.status).toBe(403);
    // Un rôle limité à l'aire refuse le périmètre compétition s'il ne le prévoit pas.
    const adminInComp = await orga
      .post(`/api/users/${judgeId}/roles`)
      .set(CSRF)
      .send({ roleCode: 'ADMIN', competitionId: compA.id });
    expect(adminInComp.status).toBe(400);
  });

  it("refuse une aire qui n'appartient pas à la compétition indiquée", async () => {
    const compA = await createCompetition(ctx.prisma, 'Open incohérent A');
    const compB = await createCompetition(ctx.prisma, 'Open incohérent B');
    const userId = await createUser(admin, uniqueName('aire'));
    const res = await admin
      .post(`/api/users/${userId}/roles`)
      .set(CSRF)
      .send({ roleCode: 'ARENA_MANAGER', competitionId: compA.id, arenaId: compB.arenas[0]!.id });
    expect(res.status).toBe(400);
  });

  it('refuse une attribution en double et respecte les périmètres autorisés du rôle', async () => {
    const userId = await createUser(admin, uniqueName('double'));
    expect((await admin.post(`/api/users/${userId}/roles`).set(CSRF).send({ roleCode: 'VIEWER' })).status).toBe(201);
    expect((await admin.post(`/api/users/${userId}/roles`).set(CSRF).send({ roleCode: 'VIEWER' })).status).toBe(409);
    // Un juge Taolu ne s'attribue pas en global.
    expect((await admin.post(`/api/users/${userId}/roles`).set(CSRF).send({ roleCode: 'TAOLU_JUDGE' })).status).toBe(400);
  });

  it('protège le dernier administrateur et son propre compte', async () => {
    const me = await admin.get('/api/auth/me');
    const adminId = me.body.id as string;
    const adminGrant = me.body.grants.find((g: { roleCode: string }) => g.roleCode === 'ADMIN');
    const removeRole = await admin.delete(`/api/users/${adminId}/roles/${adminGrant.id}`).set(CSRF);
    expect(removeRole.status).toBe(400);
    const deactivate = await admin.patch(`/api/users/${adminId}`).set(CSRF).send({ isActive: false });
    expect(deactivate.status).toBe(400);
  });

  it("empêche un organisateur global de modifier le compte d'un administrateur", async () => {
    const orgaName = uniqueName('orgaglobal');
    const orgaId = await createUser(admin, orgaName);
    await admin.post(`/api/users/${orgaId}/roles`).set(CSRF).send({ roleCode: 'ORGANIZER' });
    const { agent: orga } = await login(ctx, orgaName, 'Officiel2026Wushu');
    const adminId = (await admin.get('/api/auth/me')).body.id as string;
    const res = await orga
      .post(`/api/users/${adminId}/reset-password`)
      .set(CSRF)
      .send({ newPassword: 'Piratage2026Mdp' });
    expect(res.status).toBe(403);
  });

  it('coupe immédiatement les sessions d’un compte désactivé ou dont le mot de passe est réinitialisé', async () => {
    const username = uniqueName('desactive');
    const userId = await createUser(admin, username);
    const { agent: user } = await login(ctx, username, 'Officiel2026Wushu');
    expect((await user.get('/api/auth/me')).status).toBe(200);

    expect((await admin.patch(`/api/users/${userId}`).set(CSRF).send({ isActive: false })).status).toBe(200);
    expect((await user.get('/api/auth/me')).status).toBe(401);
    expect((await login(ctx, username, 'Officiel2026Wushu')).res.status).toBe(401);

    expect((await admin.patch(`/api/users/${userId}`).set(CSRF).send({ isActive: true })).status).toBe(200);
    const again = await login(ctx, username, 'Officiel2026Wushu');
    expect(again.res.status).toBe(200);
    const reset = await admin
      .post(`/api/users/${userId}/reset-password`)
      .set(CSRF)
      .send({ newPassword: 'Reinitialise2026' });
    expect(reset.status).toBe(204);
    expect((await again.agent.get('/api/auth/me')).status).toBe(401);
    const afterReset = await login(ctx, username, 'Reinitialise2026');
    expect(afterReset.res.body.user.mustChangePassword).toBe(true);
  });

  it('gère les rôles personnalisés sans permettre de modifier les rôles système', async () => {
    const code = `CHRONO_${Date.now().toString(36).toUpperCase()}`;
    const created = await admin
      .post('/api/roles')
      .set(CSRF)
      .send({ code, label: 'Chronométreur', allowedScopes: ['ARENA'], permissions: ['matches.read', 'matches.timer.control'] });
    expect(created.status).toBe(201);
    expect(created.body.isSystem).toBe(false);

    const updated = await admin
      .patch(`/api/roles/${created.body.id}`)
      .set(CSRF)
      .send({ permissions: ['matches.read'] });
    expect(updated.body.permissions).toEqual(['matches.read']);

    const roles = await admin.get('/api/roles');
    const viewer = roles.body.find((r: { code: string }) => r.code === 'VIEWER');
    expect((await admin.patch(`/api/roles/${viewer.id}`).set(CSRF).send({ label: 'X' })).status).toBe(400);
    expect((await admin.delete(`/api/roles/${viewer.id}`).set(CSRF)).status).toBe(400);
    expect((await admin.delete(`/api/roles/${created.body.id}`).set(CSRF)).status).toBe(204);
  });

  it('trace les actions importantes dans le journal d’audit, qui reste non modifiable', async () => {
    const username = uniqueName('audit');
    const userId = await createUser(admin, username);
    await admin.post(`/api/users/${userId}/roles`).set(CSRF).send({ roleCode: 'VIEWER' });

    const logs = await admin.get('/api/audit-logs').query({ pageSize: 50 });
    const actions = logs.body.items
      .filter((i: { entityId: string }) => i.entityId === userId)
      .map((i: { action: string }) => i.action);
    expect(actions).toEqual(expect.arrayContaining(['user.create', 'user.role_assign']));
    const creation = logs.body.items.find(
      (i: { entityId: string; action: string }) => i.entityId === userId && i.action === 'user.create',
    );
    expect(JSON.stringify(creation)).not.toContain('Officiel2026Wushu');
    expect(creation.actor.username).toBe('admin');

    await expect(ctx.prisma.$executeRawUnsafe('DELETE FROM audit_logs')).rejects.toThrow(/ajout seul/);
    await expect(ctx.prisma.$executeRawUnsafe(`UPDATE audit_logs SET action = 'falsifié'`)).rejects.toThrow(/ajout seul/);
  });
});
