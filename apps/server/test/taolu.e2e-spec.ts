import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { REALTIME_EVENTS, REALTIME_NAMESPACE } from '@wcp/shared';
import type { CategoryRankingDto, CompetitionRankingsDto, PerformanceStateDto, TaoluCategoryDto, TaoluArenaScheduleDto } from '@wcp/types';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type agent, CSRF, createUser, deviceLogin, login, loginAdmin, pairDevice, startTestApp, type TestContext, uniqueName } from './helpers.js';
import { createAthlete, createCompetitionViaApi, createValidatedRuleVersion, TEST_TAOLU_CONFIG } from './phase2-helpers.js';

type Agent = ReturnType<typeof agent>;
type Role = 'head' | 'a1' | 'a2' | 'b1' | 'b2' | 'b3' | 'table' | 'director' | 'spare';

const PASSWORD = 'Officiel2026Wushu';

/**
 * Module Taolu de bout en bout : ordre de passage, programme, jury par groupes,
 * notes simultanées des juges, confidentialité des notes, refus et nouvelle
 * saisie, déductions du juge-arbitre, validation, publication, réouverture,
 * classement avec égalité tranchée, protections en base et temps réel.
 * Les règles sont des valeurs de test (phase2-helpers.ts, TEST_TAOLU_CONFIG).
 */
describe('Module Taolu', () => {
  let ctx: TestContext;
  let admin: Agent;
  let competitionId: string;
  let arenaId: string;
  let categoryId: string;
  const users = {} as Record<Role, { id: string; agent: Agent; username: string }>;
  const registrations: string[] = [];
  let clubs: string[];

  const url = (path: string) => `/api/competitions/${competitionId}${path}`;
  const setStatus = (status: string) => admin.post(url('/status')).set(CSRF).send({ status });
  const state = async (who: Agent, id: string) => (await who.get(url(`/taolu/performances/${id}/state`)).expect(200)).body as PerformanceStateDto;
  const control = (who: Agent, id: string, body: object) => who.post(url(`/taolu/performances/${id}/control`)).set(CSRF).send(body);
  const score = (who: Agent, id: string, body: object, clientEventId = randomUUID()) =>
    who.post(url(`/taolu/performances/${id}/scores`)).set(CSRF).send({ clientEventId, ...body });
  const category = async () => (await admin.get(url(`/taolu/categories/${categoryId}`)).expect(200)).body as TaoluCategoryDto;
  /** Saisies envoyées par la file d'attente d'un appareil mobile (phase 5). */
  const sync = (token: string, events: object[]) =>
    request(ctx.app.getHttpServer()).post('/api/sync/events').set('Authorization', `Bearer ${token}`).send({ events });
  const syncEvent = (kind: 'taolu.score' | 'taolu.deduction', performanceId: string, payload: object, clientEventId = randomUUID()) => ({
    kind,
    clientEventId,
    competitionId,
    performanceId,
    clientCreatedAt: new Date().toISOString(),
    payload,
  });

  /** Les 5 juges notent en même temps (A : déductions, B : notes). */
  const scoreAll = (id: string, entries: { a1: string[]; a2: string[]; b1: string; b2: string; b3: string }) =>
    Promise.all([
      score(users.a1.agent, id, { deductions: entries.a1 }),
      score(users.a2.agent, id, { deductions: entries.a2 }),
      score(users.b1.agent, id, { score: entries.b1 }),
      score(users.b2.agent, id, { score: entries.b2 }),
      score(users.b3.agent, id, { score: entries.b3 }),
    ]);

  beforeAll(async () => {
    ctx = await startTestApp();
    admin = await loginAdmin(ctx);
    const taolu = await createValidatedRuleVersion(admin, 'TAOLU', TEST_TAOLU_CONFIG);
    competitionId = (await createCompetitionViaApi(admin, { disciplines: ['TAOLU'], taoluRuleVersionId: taolu })).id;
    await admin.post(url('/categories/import-from-rules')).set(CSRF).send({ discipline: 'TAOLU' }).expect(200);
    const ages = (await admin.get(url('/age-categories'))).body as { id: string; code: string }[];
    const created = await admin
      .post(url('/categories'))
      .set(CSRF)
      .send({ discipline: 'TAOLU', code: 'T_A18_CQ', name: 'Changquan 13-17 ans', sex: 'MIXED', ageCategoryId: ages.find((a) => a.code === 'A18')!.id, taoluEvent: 'Changquan' });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    categoryId = created.body.id;
    arenaId = (await admin.post(url('/arenas')).set(CSRF).send({ number: 1, name: 'Aire 1' }).expect(201)).body.id;

    clubs = [];
    for (let i = 0; i < 2; i += 1) clubs.push((await admin.post('/api/clubs').set(CSRF).send({ name: uniqueName(`Club Taolu ${i} `) })).body.id);
    for (let i = 0; i < 3; i += 1) {
      const athlete = await createAthlete(admin, {
        firstName: `Athlète${i}`,
        lastName: uniqueName('Taolu'),
        birthDate: '2012-05-10',
        sex: i % 2 === 0 ? 'FEMALE' : 'MALE',
        clubId: clubs[i % 2],
      });
      const reg = await admin.post(url('/registrations')).set(CSRF).send({ athleteId: athlete, categoryId });
      expect(reg.status, JSON.stringify(reg.body)).toBe(201);
      await admin.post(url(`/registrations/${reg.body.id}/validate`)).set(CSRF).send({}).expect(200);
      registrations.push(reg.body.id);
    }

    const roles: [Role, string, 'arena' | 'competition'][] = [
      ['head', 'CENTRAL_REFEREE', 'arena'],
      ['a1', 'TAOLU_JUDGE', 'arena'],
      ['a2', 'TAOLU_JUDGE', 'arena'],
      ['b1', 'TAOLU_JUDGE', 'arena'],
      ['b2', 'TAOLU_JUDGE', 'arena'],
      ['b3', 'TAOLU_JUDGE', 'arena'],
      ['table', 'TABLE_SECRETARY', 'arena'],
      ['director', 'COMPETITION_DIRECTOR', 'competition'],
      ['spare', 'TAOLU_JUDGE', 'arena'],
    ];
    for (const [key, roleCode, scope] of roles) {
      const username = uniqueName(key);
      const id = await createUser(admin, username, PASSWORD);
      await admin
        .post(`/api/users/${id}/roles`)
        .set(CSRF)
        .send({ roleCode, competitionId, ...(scope === 'arena' ? { arenaId } : {}) })
        .expect(201);
      users[key] = { id, username, agent: (await login(ctx, username, PASSWORD)).agent };
    }
  });

  afterAll(async () => {
    await ctx.close();
  });

  let order: TaoluCategoryDto;

  it('établit l’ordre de passage : tirage rejouable, ordre des dossards, ordre saisi', async () => {
    const early = await admin.post(url(`/taolu/categories/${categoryId}/start-order`)).set(CSRF).send({ method: 'DRAW' });
    expect(early.status).toBe(409);
    expect(early.body.message).toContain('clôturées');
    await setStatus('REGISTRATION_OPEN').expect(200);
    await setStatus('REGISTRATION_CLOSED').expect(200);

    const drawn = await admin.post(url(`/taolu/categories/${categoryId}/start-order`)).set(CSRF).send({ method: 'DRAW' });
    expect(drawn.status, JSON.stringify(drawn.body)).toBe(201);
    order = drawn.body;
    expect(order.performancesList.map((p) => p.order)).toEqual([1, 2, 3]);
    expect(order.startOrder).toMatchObject({ method: 'DRAW' });
    expect(order.startOrder!.seed).toMatch(/^[0-9a-f]{32}$/);
    expect(order.performancesList[0]!.event).toBe('Changquan');

    const replay = await admin.post(url(`/taolu/categories/${categoryId}/start-order`)).set(CSRF).send({ method: 'DRAW', seed: order.startOrder!.seed });
    expect(replay.body.performancesList.map((p: { athlete: { registrationId: string } }) => p.athlete.registrationId)).toEqual(
      order.performancesList.map((p) => p.athlete.registrationId),
    );
    const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'taolu.start_order.redo', entityId: categoryId } });
    expect((audit!.after as { seed: string }).seed).toBe(order.startOrder!.seed);

    const bib = await admin.post(url(`/taolu/categories/${categoryId}/start-order`)).set(CSRF).send({ method: 'BIB' });
    expect(bib.status).toBe(201);
    const bibs = bib.body.performancesList.map((p: { athlete: { bibNumber: string } }) => p.athlete.bibNumber);
    expect(bibs).toEqual([...bibs].sort((a: string, b: string) => a.localeCompare(b, 'fr', { numeric: true })));

    const wrong = await admin.post(url(`/taolu/categories/${categoryId}/start-order`)).set(CSRF).send({ method: 'MANUAL', registrationIds: registrations.slice(0, 2) });
    expect(wrong.status).toBe(400);
    const manual = await admin.post(url(`/taolu/categories/${categoryId}/start-order`)).set(CSRF).send({ method: 'MANUAL', registrationIds: registrations });
    expect(manual.status).toBe(201);
    order = manual.body;
    expect(order.performancesList.map((p) => p.athlete.registrationId)).toEqual(registrations);
  });

  it('programme les passages sur l’aire et change leur ordre', async () => {
    const ids = order.performancesList.map((p) => p.id);
    await admin.post(url('/taolu/performances/schedule')).set(CSRF).send({ performanceIds: ids, arenaId }).expect(204);
    const reversed = await admin.put(url(`/arenas/${arenaId}/taolu-schedule`)).set(CSRF).send({ performanceIds: [...ids].reverse() });
    expect(reversed.status).toBe(200);
    expect((reversed.body as TaoluArenaScheduleDto).performances.map((p) => p.id)).toEqual([...ids].reverse());
    await admin.put(url(`/arenas/${arenaId}/taolu-schedule`)).set(CSRF).send({ performanceIds: ids }).expect(200);
    const schedule = (await admin.get(url('/taolu/schedule'))).body as TaoluArenaScheduleDto[];
    expect(schedule[0]!.next!.id).toBe(ids[0]);
    expect(schedule[0]!.current).toBeNull();
  });

  it('compose le jury par groupe et siège selon le règlement', async () => {
    const add = (userId: string, fn: string, seatNumber: number | null = null, panelGroup: string | null = null) =>
      admin.post(url(`/arenas/${arenaId}/officials`)).set(CSRF).send({ userId, function: fn, seatNumber, panelGroup });
    expect((await add(users.a1.id, 'TAOLU_JUDGE', 1, 'Z')).status).toBe(400);
    const tooFar = await add(users.a1.id, 'TAOLU_JUDGE', 3, 'A');
    expect(tooFar.status).toBe(400);
    expect(tooFar.body.message).toContain('siège 1 à 2');
    expect((await add(users.a1.id, 'TAOLU_JUDGE', 1)).status).toBe(400);
    await add(users.a1.id, 'TAOLU_JUDGE', 1, 'A').expect(201);
    const taken = await add(users.spare.id, 'TAOLU_JUDGE', 1, 'A');
    expect(taken.status).toBe(409);
    expect(taken.body.message).toContain('A1');
    await add(users.b1.id, 'TAOLU_JUDGE', 1, 'B').expect(201);
    await add(users.b2.id, 'TAOLU_JUDGE', 2, 'B').expect(201);
    await add(users.table.id, 'TABLE_SECRETARY').expect(201);
    const head = await add(users.head.id, 'TAOLU_HEAD_JUDGE');
    expect(head.status).toBe(201);
    expect(head.body.find((o: { function: string }) => o.function === 'TAOLU_HEAD_JUDGE').hasRequiredRole).toBe(true);
    expect((await add(users.spare.id, 'TAOLU_HEAD_JUDGE')).status).toBe(409);
  });

  let p1: string;
  let p2: string;
  let p3: string;

  it('ne commence pas un passage sans compétition « en cours » ni jury complet', async () => {
    [p1, p2, p3] = order.performancesList.map((p) => p.id) as [string, string, string];
    const blocked = await state(users.table.agent, p1);
    expect(blocked.startBlockers).toEqual([
      'La compétition doit être « En cours » pour commencer un passage',
      'Jury incomplet : sièges A2, B3 sans juge',
    ]);
    expect((await control(users.table.agent, p1, { action: 'START' })).status).toBe(409);
    await setStatus('IN_PROGRESS').expect(200);
    const add = (userId: string, seatNumber: number, panelGroup: string) =>
      admin.post(url(`/arenas/${arenaId}/officials`)).set(CSRF).send({ userId, function: 'TAOLU_JUDGE', seatNumber, panelGroup });
    await add(users.a2.id, 2, 'A').expect(201);
    await add(users.b3.id, 3, 'B').expect(201);
    expect((await state(users.table.agent, p1)).startBlockers).toEqual([]);

    // Un juge ne conduit pas le passage.
    expect((await control(users.b1.agent, p1, { action: 'START' })).status).toBe(403);
    const currentUrl = url(`/arenas/${arenaId}/current-performance`);
    expect((await users.b1.agent.get(currentUrl).expect(200)).body).toEqual({ currentPerformanceId: null, nextPerformanceId: p1, nextPerformanceStatus: 'SCHEDULED' });
    await control(users.table.agent, p1, { action: 'CALL' }).expect(201);
    expect((await users.b1.agent.get(currentUrl).expect(200)).body.nextPerformanceStatus).toBe('CALLED');
    const started = await control(users.table.agent, p1, { action: 'START' });
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    expect(started.body.performance.status).toBe('IN_PROGRESS');
    expect(started.body.officials.judges).toHaveLength(5);
    expect((await state(users.table.agent, p2)).startBlockers).toContain('Le passage n° 1 de T_A18_CQ est en cours sur cette aire');
    expect((await users.b1.agent.get(currentUrl).expect(200)).body).toEqual({ currentPerformanceId: p1, nextPerformanceId: p2, nextPerformanceStatus: 'SCHEDULED' });
  });

  it('reçoit les notes simultanées des juges, sans doublon, et les cache aux autres juges', async () => {
    // Saisies refusées : hors bornes, hors pas, déduction inconnue, compte qui n'est pas juge du passage.
    expect((await score(users.b1.agent, p1, { score: '5.5' })).body.message).toBe('La note doit être comprise entre 0 et 5');
    expect((await score(users.b1.agent, p1, { score: '4.255' })).body.message).toBe('La note doit être un multiple de 0.01');
    expect((await score(users.a1.agent, p1, { deductions: ['X'] })).body.message).toBe('Déduction inconnue : X');
    expect((await score(users.spare.agent, p1, { score: '4' })).status).toBe(403);
    expect((await score(users.table.agent, p1, { score: '4' })).status).toBe(403);

    const results = await scoreAll(p1, { a1: ['D1', 'D1'], a2: ['D1', 'D2'], b1: '4.10', b2: '4.25', b3: '4.40' });
    for (const res of results) expect(res.status, JSON.stringify(res.body)).toBe(201);

    // Un renvoi (réseau coupé avant la réponse) ne crée pas de doublon.
    const clientEventId = randomUUID();
    await score(users.b1.agent, p1, { score: '4.15' }, clientEventId).expect(201);
    await score(users.b1.agent, p1, { score: '4.15' }, clientEventId).expect(201);
    const rows = await ctx.prisma.judgeScore.findMany({ where: { performanceId: p1, panelGroup: 'B', seatNumber: 1 } });
    expect(rows.map((r) => r.status).sort()).toEqual(['SUBMITTED', 'SUPERSEDED']);
    expect(rows).toHaveLength(2);
    await score(users.b1.agent, p1, { score: '4.10' }).expect(201);

    // Pendant la notation, un juge ne voit que sa note ; la table voit tout.
    const judgeView = await state(users.b1.agent, p1);
    expect(judgeView.scoresHidden).toBe(true);
    expect(judgeView.result).toBeNull();
    expect(new Set(judgeView.scores.map((s) => s.authorUserId))).toEqual(new Set([users.b1.id]));
    expect(judgeView.mySeat).toEqual({ panelCode: 'B', seat: 1 });
    const tableView = await state(users.table.agent, p1);
    expect(tableView.scoresHidden).toBe(false);
    expect(tableView.result!.complete).toBe(true);
    // A : (4,8 + 4,6) / 2 = 4,70 ; B : 4,25 (sans 4,10 ni 4,40) ; total 8,95.
    expect(tableView.result!.panels.map((p) => p.score)).toEqual(['4.70', '4.25']);
    expect(tableView.result!.final).toBe('8.95');
  });

  it('passe en « noté » à la fin du passage ; le juge-arbitre renvoie une note à son juge', async () => {
    const finished = await control(users.table.agent, p1, { action: 'FINISH' });
    expect(finished.body.performance.status).toBe('SCORED');
    expect(finished.body.performance.finalScore).toBe('8.95');
    expect((await state(users.b1.agent, p1)).scoresHidden).toBe(false);

    const late = await score(users.b3.agent, p1, { score: '4.20' });
    expect(late.status).toBe(409);
    expect(late.body.message).toContain('juge-arbitre');

    const b3Score = (await state(users.head.agent, p1)).scores.find((s) => s.panelCode === 'B' && s.seat === 3 && s.status === 'SUBMITTED')!;
    expect((await users.b1.agent.post(url(`/taolu/performances/${p1}/scores/${b3Score.id}/reject`)).set(CSRF).send({ reason: 'Vérifier' })).status).toBe(403);
    const rejected = await users.head.agent.post(url(`/taolu/performances/${p1}/scores/${b3Score.id}/reject`)).set(CSRF).send({ reason: 'Note à revoir' });
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(201);
    expect(rejected.body.performance.status).toBe('SCORING');
    expect(rejected.body.performance.finalScore).toBeNull();

    const b3View = await state(users.b3.agent, p1);
    expect(b3View.scores.find((s) => s.status === 'REJECTED')!.reviewReason).toBe('Note à revoir');
    // Le juge B3 corrige depuis sa tablette (file d'attente de l'application).
    const tablet = await pairDevice(ctx, admin, 'Tablette juge B3');
    const { token } = await deviceLogin(ctx, users.b3.username, PASSWORD, tablet.deviceSecret);
    const resubmit = syncEvent('taolu.score', p1, { score: '4.20' });
    const synced = await sync(token, [resubmit]);
    expect(synced.status, JSON.stringify(synced.body)).toBe(200);
    expect(synced.body.results).toEqual([{ clientEventId: resubmit.clientEventId, status: 'APPLIED', message: null }]);
    expect((await sync(token, [resubmit])).body.results[0].status).toBe('DUPLICATE');
    const stored = await ctx.prisma.judgeScore.findUniqueOrThrow({ where: { clientEventId: resubmit.clientEventId } });
    expect(stored.deviceId).toBe(tablet.deviceId);
    const again = await state(admin, p1);
    expect(again.performance.status).toBe('SCORED');
    // B : 4,10 / 4,20 / 4,25 → 4,20 ; total 8,90.
    expect(again.performance.finalScore).toBe('8.9');
  });

  it('applique et annule les déductions du juge-arbitre', async () => {
    expect((await users.b1.agent.post(url(`/taolu/performances/${p1}/deductions`)).set(CSRF).send({ clientEventId: randomUUID(), code: 'TEMPS' })).status).toBe(403);
    expect((await users.table.agent.post(url(`/taolu/performances/${p1}/deductions`)).set(CSRF).send({ clientEventId: randomUUID(), code: 'X' })).status).toBe(400);
    const id = randomUUID();
    const added = await users.head.agent.post(url(`/taolu/performances/${p1}/deductions`)).set(CSRF).send({ clientEventId: id, code: 'TEMPS' });
    expect(added.status).toBe(201);
    expect(added.body.result.final).toBe('8.80');
    await users.head.agent.post(url(`/taolu/performances/${p1}/deductions`)).set(CSRF).send({ clientEventId: id, code: 'TEMPS' }).expect(201);
    expect(added.body.headDeductions).toHaveLength(1);
    const deductionId = added.body.headDeductions[0].id as string;
    const cancelled = await users.table.agent.post(url(`/taolu/performances/${p1}/deductions/${deductionId}/cancel`)).set(CSRF).send({});
    expect(cancelled.body.result.final).toBe('8.90');
    expect(cancelled.body.headDeductions[0].cancelledAt).not.toBeNull();
    const readded = await users.table.agent.post(url(`/taolu/performances/${p1}/deductions`)).set(CSRF).send({ clientEventId: randomUUID(), code: 'TEMPS' });
    expect(readded.body.result.final).toBe('8.80');
  });

  it('valide (direction de compétition), publie, rouvre et revalide avec une révision tracée', async () => {
    expect((await users.table.agent.post(url(`/taolu/performances/${p1}/validate`)).set(CSRF).send({})).status).toBe(403);
    const validated = await users.director.agent.post(url(`/taolu/performances/${p1}/validate`)).set(CSRF).send({});
    expect(validated.status, JSON.stringify(validated.body)).toBe(201);
    expect(validated.body.performance).toMatchObject({ status: 'VALIDATED', finalScore: '8.8' });
    expect(validated.body.revisions).toHaveLength(1);
    expect(validated.body.scores.filter((s: { status: string }) => s.status === 'ACCEPTED')).toHaveLength(5);

    // Une note validée ne bouge plus sans réouverture.
    expect((await users.head.agent.post(url(`/taolu/performances/${p1}/deductions`)).set(CSRF).send({ clientEventId: randomUUID(), code: 'TEMPS' })).status).toBe(409);
    // Même refus pour une déduction restée dans la file d'un appareil : motif renvoyé à l'appareil.
    const headTablet = await pairDevice(ctx, admin, 'Tablette juge-arbitre');
    const headToken = (await deviceLogin(ctx, users.head.username, PASSWORD, headTablet.deviceSecret)).token;
    expect((await sync(headToken, [syncEvent('taolu.deduction', p1, { code: 'TEMPS' })])).body.results[0]).toMatchObject({
      status: 'CONFLICT',
      message: 'La note est validée : rouvrez d’abord le passage.',
    });

    await admin.post(url(`/taolu/performances/${p1}/publish`)).set(CSRF).send({}).expect(201);
    expect((await users.director.agent.post(url(`/taolu/performances/${p1}/reopen`)).set(CSRF).send({ reason: 'x' })).status).toBe(400);
    const reopened = await users.director.agent.post(url(`/taolu/performances/${p1}/reopen`)).set(CSRF).send({ reason: 'Déduction de temps contestée' });
    expect(reopened.body.performance.status).toBe('SCORED');
    const active = reopened.body.headDeductions.find((d: { cancelledAt: string | null }) => !d.cancelledAt);
    await users.head.agent.post(url(`/taolu/performances/${p1}/deductions/${active.id}/cancel`)).set(CSRF).send({}).expect(201);
    const revalidated = await users.director.agent.post(url(`/taolu/performances/${p1}/validate`)).set(CSRF).send({});
    expect(revalidated.body.performance.finalScore).toBe('8.9');
    expect(revalidated.body.revisions.map((r: { revision: number; reason: string | null; finalScore: string }) => [r.revision, r.reason, r.finalScore])).toEqual([
      [1, null, '8.80'],
      [2, 'Déduction de temps contestée', '8.90'],
    ]);
    const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'taolu.performance.reopen', entityId: p1 } });
    expect(audit).not.toBeNull();
  });

  it('déclare un non-partant, puis classe la catégorie avec une égalité à trancher', async () => {
    expect((await control(users.table.agent, p2, { action: 'ABSENT', reason: '' })).status).toBe(400);
    const absent = await control(users.table.agent, p2, { action: 'ABSENT', reason: 'Absent à l’appel' });
    expect(absent.body.performance).toMatchObject({ status: 'DID_NOT_START', statusReason: 'Absent à l’appel' });

    await control(users.table.agent, p3, { action: 'START' }).expect(201);
    await scoreAll(p3, { a1: ['D1', 'D1'], a2: ['D1', 'D2'], b1: '4.10', b2: '4.25', b3: '4.20' });
    await control(users.table.agent, p3, { action: 'FINISH' }).expect(201);
    await users.director.agent.post(url(`/taolu/performances/${p3}/validate`)).set(CSRF).send({}).expect(201);

    const ranking = (await admin.get(url(`/categories/${categoryId}/ranking`)).expect(200)).body as CategoryRankingDto;
    // Même note finale, même note du groupe B : le règlement de test demande une décision.
    expect(ranking.unresolved.map((g) => g.map((a) => a.registrationId).sort())).toEqual([[registrations[0], registrations[2]].sort()]);
    expect(ranking.blockers[0]).toMatch(/^Égalité à trancher/);
    expect(ranking.rows.find((r) => r.registrationId === registrations[1])).toMatchObject({ rank: null, note: 'Non partant' });

    expect((await admin.post(url(`/categories/${categoryId}/ranking/publish`)).set(CSRF).send({})).status).toBe(409);
    const published = await admin
      .post(url(`/categories/${categoryId}/ranking/publish`))
      .set(CSRF)
      .send({ decisions: [[registrations[2], registrations[0]]], reason: 'Décision du jury d’appel (test)' });
    expect(published.status, JSON.stringify(published.body)).toBe(201);
    const body = published.body as CategoryRankingDto;
    expect(body.published!.version).toBe(1);
    expect(body.published!.rows.map((r) => [r.registrationId, r.rank, r.medal, r.score])).toEqual([
      [registrations[2], 1, 'GOLD', '8.9'],
      [registrations[0], 2, 'SILVER', '8.9'],
    ]);
    expect(body.published!.rows[0]!.decidedBy).toBe('décision de la direction de compétition');

    const overall = (await admin.get(url('/rankings?discipline=TAOLU')).expect(200)).body as CompetitionRankingsDto;
    // Les deux médaillés sont du même club.
    expect(overall.clubs.map((c) => [c.gold, c.silver, c.bronze, c.total])).toEqual([[1, 1, 0, 2]]);
    expect(overall.athletes).toHaveLength(2);
    const women = (await admin.get(url('/rankings?sex=FEMALE')).expect(200)).body as CompetitionRankingsDto;
    expect(women.categories).toHaveLength(0);
    const revision = await ctx.prisma.resultRevision.findFirst({ where: { entityType: 'RANKING', entityId: categoryId } });
    expect(revision!.reason).toBe('Décision du jury d’appel (test)');
  });

  it('signale un classement publié devenu obsolète et le republie en nouvelle version', async () => {
    await users.director.agent.post(url(`/taolu/performances/${p3}/reopen`)).set(CSRF).send({ reason: 'Erreur de saisie corrigée' }).expect(201);
    await users.head.agent.post(url(`/taolu/performances/${p3}/deductions`)).set(CSRF).send({ clientEventId: randomUUID(), code: 'TEMPS' }).expect(201);
    await users.director.agent.post(url(`/taolu/performances/${p3}/validate`)).set(CSRF).send({}).expect(201);
    const ranking = (await admin.get(url(`/categories/${categoryId}/ranking`)).expect(200)).body as CategoryRankingDto;
    expect(ranking.outdated).toBe(true);
    expect(ranking.unresolved).toEqual([]);
    expect(ranking.rows.filter((r) => r.rank).map((r) => [r.registrationId, r.rank])).toEqual([
      [registrations[0], 1],
      [registrations[2], 2],
    ]);
    const republished = await admin.post(url(`/categories/${categoryId}/ranking/publish`)).set(CSRF).send({ reason: 'Correction' });
    expect(republished.body.published.version).toBe(2);
    expect(republished.body.outdated).toBe(false);
    // L'historique garde la version 1.
    expect(await ctx.prisma.ranking.count({ where: { categoryId, version: 1 } })).toBe(2);
  });

  it('protège les notes, les déductions et les classements en base', async () => {
    // Requêtes SQL directes : le message de la base reste lisible.
    const sql = (query: string, ...params: unknown[]) => ctx.prisma.$executeRawUnsafe(query, ...params);
    const scoreRow = await ctx.prisma.judgeScore.findFirstOrThrow({ where: { performanceId: p1 } });
    await expect(sql('DELETE FROM judge_scores WHERE id = $1::uuid', scoreRow.id)).rejects.toThrow(/ne peut pas être supprimée/);
    await expect(sql('UPDATE judge_scores SET score = 1 WHERE id = $1::uuid', scoreRow.id)).rejects.toThrow(/seul le statut/);
    const deduction = await ctx.prisma.deduction.findFirstOrThrow({ where: { performanceId: p1 } });
    await expect(sql('DELETE FROM deductions WHERE id = $1::uuid', deduction.id)).rejects.toThrow(/ne peut pas être supprimée/);
    await expect(sql('UPDATE deductions SET value = 0.5 WHERE id = $1::uuid', deduction.id)).rejects.toThrow(/seulement être annulée/);
    await expect(sql('DELETE FROM rankings WHERE category_id = $1::uuid', categoryId)).rejects.toThrow(/ajout seul/);
    await expect(sql('UPDATE rankings SET rank = 9 WHERE category_id = $1::uuid', categoryId)).rejects.toThrow(/ajout seul/);
    await expect(sql('DELETE FROM taolu_performances WHERE id = $1::uuid', p1)).rejects.toThrow();
    expect(await ctx.prisma.taoluPerformance.count({ where: { id: p1 } })).toBe(1);
    // Une seule note en vigueur par siège.
    const active = await ctx.prisma.judgeScore.findFirstOrThrow({ where: { performanceId: p1, status: 'ACCEPTED' } });
    await expect(
      ctx.prisma.judgeScore.create({
        data: {
          performanceId: p1,
          authorUserId: active.authorUserId,
          panelGroup: active.panelGroup,
          seatNumber: active.seatNumber,
          score: '1',
          status: 'SUBMITTED',
          clientEventId: randomUUID(),
        },
      }),
    ).rejects.toThrow();
  });

  it('signale les changements en temps réel sans transmettre les notes', async () => {
    const { deviceSecret } = await pairDevice(ctx, admin);
    const { token } = await deviceLogin(ctx, users.b1.username, PASSWORD, deviceSecret);
    const socket: Socket = io(`${ctx.baseUrl}${REALTIME_NAMESPACE}`, { transports: ['websocket'], auth: { token }, reconnection: false, forceNew: true });
    try {
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', () => resolve());
        socket.once('connect_error', reject);
        setTimeout(() => reject(new Error('connexion temps réel impossible')), 5000);
      });
      expect(await socket.timeout(5000).emitWithAck(REALTIME_EVENTS.PERFORMANCE_JOIN, { performanceId: p2 })).toEqual({ ok: true });
      const received = new Promise<unknown>((resolve) => socket.once(REALTIME_EVENTS.PERFORMANCE_CHANGED, resolve));
      await control(users.table.agent, p2, { action: 'RESTORE', reason: 'Arrivé en retard' }).expect(201);
      expect(await received).toEqual({ performanceId: p2, status: 'SCHEDULED' });
    } finally {
      socket.close();
    }
  });

  it('passe la compétition archivée en lecture seule', async () => {
    await setStatus('FINISHED').expect(200);
    await setStatus('ARCHIVED').expect(200);
    expect((await control(users.table.agent, p2, { action: 'START' })).status).toBe(409);
    await expect(
      ctx.prisma.$executeRawUnsafe(`INSERT INTO deductions (id, performance_id, code, value) VALUES (gen_random_uuid(), $1::uuid, 'TEMPS', 0.1)`, p1),
    ).rejects.toThrow(/archivée/);
    expect((await admin.get(url(`/taolu/performances/${p1}/state`))).status).toBe(200);
    expect((await category()).performancesList).toHaveLength(3);
  });
});
