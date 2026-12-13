import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DISPLAY_TOKEN_HEADER, REALTIME_EVENTS, REALTIME_NAMESPACE } from '@wcp/shared';
import type { ArenasOverviewDto, DisplayAccessDto, DisplayDto, DisplayViewDto, MatchSummaryDto, TaoluCategoryDto } from '@wcp/types';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type agent, CSRF, createUser, login, loginAdmin, startTestApp, type TestContext, uniqueName } from './helpers.js';
import { createAthlete, createCompetitionViaApi, createValidatedRuleVersion, TEST_SANDA_CONFIG, TEST_TAOLU_CONFIG } from './phase2-helpers.js';

type Agent = ReturnType<typeof agent>;
type Role = 'ref' | 'j1' | 'j2' | 'j3' | 'table' | 'head' | 'a1' | 'a2' | 'b1' | 'b2' | 'b3' | 'table2' | 'screens';

const PASSWORD = 'Officiel2026Wushu';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const MINUTE = 60_000;

/**
 * Phase 6 de bout en bout : suivi de plusieurs aires (avancement, horaires
 * prévus, retards, jury sur plusieurs aires), écrans publics (lien en lecture
 * seule, vue filtrée, réglages, temps réel, révocation) et tenue en charge
 * avec 40 écrans. Les durées et règles sont des valeurs de test.
 */
describe('Phase 6 : aires et écrans publics', () => {
  let ctx: TestContext;
  let admin: Agent;
  let competitionId: string;
  let otherCompetitionArena: string;
  let sandaArena: string;
  let taoluArena: string;
  let taoluCategory: string;
  const users = {} as Record<Role, { id: string; agent: Agent; username: string; name: string }>;
  let matchIds: string[] = [];
  let performanceIds: string[] = [];
  const sockets: Socket[] = [];

  const url = (path: string) => `/api/competitions/${competitionId}${path}`;
  const overview = async () => (await admin.get(url('/arenas-overview')).expect(200)).body as ArenasOverviewDto;
  const view = (token: string) => request(ctx.app.getHttpServer()).get('/api/display/view').set(DISPLAY_TOKEN_HEADER, token);
  const viewOk = async (token: string) => {
    const res = await view(token);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as DisplayViewDto;
  };
  const clock = (who: Agent, matchId: string, body: object) => who.post(url(`/matches/${matchId}/clock`)).set(CSRF).send(body);
  const record = (who: Agent, matchId: string, type: string, corner: 'RED' | 'BLUE') =>
    who.post(url(`/matches/${matchId}/events`)).set(CSRF).send({ clientEventId: randomUUID(), type, corner });
  const control = (who: Agent, id: string, body: object) => who.post(url(`/taolu/performances/${id}/control`)).set(CSRF).send(body);
  const score = (who: Agent, id: string, body: object) => who.post(url(`/taolu/performances/${id}/scores`)).set(CSRF).send({ clientEventId: randomUUID(), ...body });
  const connectDisplay = (token: string) => {
    const socket = io(`${ctx.baseUrl}${REALTIME_NAMESPACE}`, { transports: ['websocket'], auth: { displayToken: token }, reconnection: false, forceNew: true });
    sockets.push(socket);
    return socket;
  };
  const connected = (socket: Socket) =>
    new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', (error) => reject(error));
    });

  beforeAll(async () => {
    ctx = await startTestApp();
    admin = await loginAdmin(ctx);
    const sanda = await createValidatedRuleVersion(admin, 'SANDA', TEST_SANDA_CONFIG);
    const taolu = await createValidatedRuleVersion(admin, 'TAOLU', TEST_TAOLU_CONFIG);
    competitionId = (await createCompetitionViaApi(admin, { disciplines: ['SANDA', 'TAOLU'], sandaRuleVersionId: sanda, taoluRuleVersionId: taolu })).id;
    const other = await createCompetitionViaApi(admin, { disciplines: ['TAOLU'], taoluRuleVersionId: taolu });
    otherCompetitionArena = (await admin.post(`/api/competitions/${other.id}/arenas`).set(CSRF).send({ number: 1, name: 'Autre aire' }).expect(201)).body.id;

    await admin.post(url('/categories/import-from-rules')).set(CSRF).send({ discipline: 'SANDA' }).expect(200);
    await admin.post(url('/categories/import-from-rules')).set(CSRF).send({ discipline: 'TAOLU' }).expect(200);
    const weights = (await admin.get(url('/weight-categories'))).body as { id: string; code: string }[];
    await admin.post(url('/categories/generate-sanda')).set(CSRF).send({ weightCategoryIds: weights.filter((w) => w.code === 'M60').map((w) => w.id) }).expect(200);
    const ages = (await admin.get(url('/age-categories'))).body as { id: string; code: string }[];
    taoluCategory = (
      await admin
        .post(url('/categories'))
        .set(CSRF)
        .send({ discipline: 'TAOLU', code: 'T_A18_NQ', name: 'Nanquan 13-17 ans', sex: 'MIXED', ageCategoryId: ages.find((a) => a.code === 'A18')!.id, taoluEvent: 'Nanquan' })
        .expect(201)
    ).body.id;
    const categories = (await admin.get(url('/categories'))).body as { id: string; code: string }[];
    const m60 = categories.find((c) => c.code === 'S_SEN_M_M60')!.id;

    sandaArena = (await admin.post(url('/arenas')).set(CSRF).send({ number: 1, name: 'Aire Sanda' }).expect(201)).body.id;
    taoluArena = (await admin.post(url('/arenas')).set(CSRF).send({ number: 2, name: 'Aire Taolu' }).expect(201)).body.id;

    const club = (await admin.post('/api/clubs').set(CSRF).send({ name: uniqueName('Club Écrans '), country: 'FRA' })).body.id as string;
    for (const [i, w] of ['57', '58', '59'].entries()) {
      const athlete = await createAthlete(admin, { firstName: `Combattant${i}`, lastName: uniqueName('Ecran'), birthDate: `199${i}-05-10`, sex: 'MALE', clubId: club });
      const reg = (await admin.post(url('/registrations')).set(CSRF).send({ athleteId: athlete, categoryId: m60 }).expect(201)).body.id as string;
      await admin.post(url(`/registrations/${reg}/validate`)).set(CSRF).send({}).expect(200);
      const weigh = await admin.post(url('/weigh-ins')).set(CSRF).send({ registrationId: reg, measuredWeightKg: w });
      expect(weigh.body.weighInStatus, JSON.stringify(weigh.body)).toBe('PASSED');
    }
    for (let i = 0; i < 2; i += 1) {
      const athlete = await createAthlete(admin, { firstName: `Taoluiste${i}`, lastName: uniqueName('Ecran'), birthDate: '2012-05-10', sex: 'FEMALE', clubId: club });
      const reg = (await admin.post(url('/registrations')).set(CSRF).send({ athleteId: athlete, categoryId: taoluCategory }).expect(201)).body.id as string;
      await admin.post(url(`/registrations/${reg}/validate`)).set(CSRF).send({}).expect(200);
    }
    await admin.post(url('/status')).set(CSRF).send({ status: 'REGISTRATION_OPEN' }).expect(200);
    await admin.post(url('/status')).set(CSRF).send({ status: 'REGISTRATION_CLOSED' }).expect(200);

    await admin.post(url('/brackets')).set(CSRF).send({ categoryId: m60, format: 'ROUND_ROBIN' }).expect(201);
    matchIds = ((await admin.get(url('/matches'))).body as MatchSummaryDto[]).map((m) => m.id);
    await admin.post(url('/matches/schedule')).set(CSRF).send({ arenaId: sandaArena, matchIds }).expect(204);
    await admin.post(url(`/taolu/categories/${taoluCategory}/start-order`)).set(CSRF).send({ method: 'BIB' }).expect(201);
    const order = (await admin.get(url(`/taolu/categories/${taoluCategory}`))).body as TaoluCategoryDto;
    performanceIds = order.performancesList.map((p) => p.id);
    await admin.post(url('/taolu/performances/schedule')).set(CSRF).send({ performanceIds, arenaId: taoluArena }).expect(204);

    const roles: [Role, string, string, 'sanda' | 'taolu' | 'competition', number | null, string | null][] = [
      ['ref', 'CENTRAL_REFEREE', 'CENTRAL_REFEREE', 'sanda', null, null],
      ['j1', 'SANDA_JUDGE', 'SANDA_JUDGE', 'sanda', 1, null],
      ['j2', 'SANDA_JUDGE', 'SANDA_JUDGE', 'sanda', 2, null],
      ['j3', 'SANDA_JUDGE', 'SANDA_JUDGE', 'sanda', 3, null],
      ['table', 'TABLE_SECRETARY', 'TABLE_SECRETARY', 'sanda', null, null],
      ['head', 'CENTRAL_REFEREE', 'TAOLU_HEAD_JUDGE', 'taolu', null, null],
      ['a1', 'TAOLU_JUDGE', 'TAOLU_JUDGE', 'taolu', 1, 'A'],
      ['a2', 'TAOLU_JUDGE', 'TAOLU_JUDGE', 'taolu', 2, 'A'],
      ['b1', 'TAOLU_JUDGE', 'TAOLU_JUDGE', 'taolu', 1, 'B'],
      ['b2', 'TAOLU_JUDGE', 'TAOLU_JUDGE', 'taolu', 2, 'B'],
      ['b3', 'TAOLU_JUDGE', 'TAOLU_JUDGE', 'taolu', 3, 'B'],
      ['table2', 'TABLE_SECRETARY', 'TABLE_SECRETARY', 'taolu', null, null],
      ['screens', 'DISPLAY_MANAGER', '', 'competition', null, null],
    ];
    for (const [key, roleCode, fn, where, seatNumber, panelGroup] of roles) {
      const username = uniqueName(`off-${key}-`);
      const name = username;
      const id = await createUser(admin, username, PASSWORD);
      const arenaId = where === 'sanda' ? sandaArena : where === 'taolu' ? taoluArena : undefined;
      await admin.post(`/api/users/${id}/roles`).set(CSRF).send({ roleCode, competitionId, ...(arenaId ? { arenaId } : {}) }).expect(201);
      if (arenaId && fn) await admin.post(url(`/arenas/${arenaId}/officials`)).set(CSRF).send({ userId: id, function: fn, seatNumber, panelGroup }).expect(201);
      users[key] = { id, username, name, agent: (await login(ctx, username, PASSWORD)).agent };
    }
  });

  afterAll(async () => {
    for (const socket of sockets) socket.disconnect();
    await ctx.close();
  });

  // ---------------------------------------------------------------------------
  // Suivi des aires et horaires
  // ---------------------------------------------------------------------------

  it('montre toutes les aires : avancement, élément suivant, blocages, jury', async () => {
    const board = await overview();
    expect(board.planning).toBeNull();
    expect(board.arenas.map((a) => a.name)).toEqual(['Aire Sanda', 'Aire Taolu']);
    const [s, t] = board.arenas as [ArenasOverviewDto['arenas'][number], ArenasOverviewDto['arenas'][number]];
    expect(s.sanda).toMatchObject({ total: 3, done: 0, remaining: 3, running: false, delayMin: null, late: false });
    expect(s.taolu).toBeNull();
    expect(s.sanda!.current!.id).toBe(matchIds[0]);
    expect(s.sanda!.next).toHaveLength(2);
    expect(s.sanda!.startBlockers).toContain('La compétition doit être « En cours » pour démarrer un combat');
    expect(t.taolu).toMatchObject({ total: 2, remaining: 2 });
    expect(s.officials.find((o) => o.function === 'SANDA_JUDGE')!.names).toHaveLength(3);
    expect(s.warnings).toContain('Aucun appareil autorisé rattaché à cette aire');
  });

  it('signale un officiel affecté à plusieurs aires', async () => {
    await admin.post(url(`/arenas/${taoluArena}/officials`)).set(CSRF).send({ userId: users.j1.id, function: 'TIMEKEEPER' }).expect(201);
    const board = await overview();
    const j1 = board.officials.find((o) => o.userId === users.j1.id)!;
    expect(j1.severalArenas).toBe(true);
    expect(j1.assignments.map((a) => a.arenaName).sort()).toEqual(['Aire Sanda', 'Aire Taolu']);
    expect(board.officials[0]!.userId).toBe(users.j1.id);
    expect(board.officials.find((o) => o.userId === users.j2.id)!.severalArenas).toBe(false);
    const assignment = (await admin.get(url(`/arenas/${taoluArena}/officials`))).body.find((o: { userId: string }) => o.userId === users.j1.id);
    await admin.delete(url(`/arenas/${taoluArena}/officials/${assignment.id}`)).set(CSRF).expect(200);
  });

  it('exige des durées saisies par l’organisation avant de calculer les horaires', async () => {
    const refused = await admin.post(url('/planning/apply')).set(CSRF).send({ mode: 'PLANNED_START' });
    expect(refused.status).toBe(400);
    expect(refused.body.message).toContain('durées estimées');
    expect((await admin.put(url('/planning')).set(CSRF).send({ sandaChangeoverSec: 60 })).status).toBe(400);
    // Un juge ne règle pas le planning.
    expect((await users.j2.agent.put(url('/planning')).set(CSRF).send({ sandaChangeoverSec: 60, taoluPerformanceSec: 240, delayThresholdMin: 5 })).status).toBe(403);
    const saved = await admin.put(url('/planning')).set(CSRF).send({ sandaChangeoverSec: 60, taoluPerformanceSec: 240, delayThresholdMin: 5 });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect((await admin.get(url('/planning')).expect(200)).body).toEqual({ sandaChangeoverSec: 60, taoluPerformanceSec: 240, delayThresholdMin: 5 });
    expect(await ctx.prisma.auditLog.count({ where: { action: 'planning.update', competitionId } })).toBe(1);
  });

  it('calcule les horaires prévus depuis l’heure de début et détecte le retard', async () => {
    const now = Date.now();
    const sandaStart = new Date(now - 10 * MINUTE).toISOString();
    const taoluStart = new Date(now + 30 * MINUTE).toISOString();
    expect((await admin.put(url(`/arenas/${sandaArena}/planned-start`)).set(CSRF).send({ plannedStartAt: '9h' })).status).toBe(400);
    await admin.put(url(`/arenas/${sandaArena}/planned-start`)).set(CSRF).send({ plannedStartAt: sandaStart }).expect(204);
    const partial = await admin.post(url('/planning/apply')).set(CSRF).send({ mode: 'PLANNED_START' });
    expect(partial.status, JSON.stringify(partial.body)).toBe(201);
    expect(partial.body).toEqual({ updated: 3, skipped: [{ arenaName: 'Aire Taolu', reason: 'Heure de début prévue non renseignée' }] });
    await admin.put(url(`/arenas/${taoluArena}/planned-start`)).set(CSRF).send({ plannedStartAt: taoluStart }).expect(204);
    expect((await admin.post(url('/planning/apply')).set(CSRF).send({ mode: 'PLANNED_START', arenaIds: [taoluArena] })).body.updated).toBe(2);

    // Combat de test : 2 × 60 s + 5 s de repos + 60 s de changement = 185 s.
    const matches = await ctx.prisma.match.findMany({ where: { id: { in: matchIds } }, orderBy: { sequence: 'asc' } });
    expect(matches.map((m) => m.scheduledAt!.getTime() - new Date(sandaStart).getTime())).toEqual([0, 185_000, 370_000]);

    const board = await overview();
    const [s, t] = board.arenas as [ArenasOverviewDto['arenas'][number], ArenasOverviewDto['arenas'][number]];
    expect(s.plannedStartAt).toBe(sandaStart);
    expect(s.sanda!.delayMin).toBe(10);
    expect(s.sanda!.late).toBe(true);
    expect(s.sanda!.current!.delayMin).toBe(10);
    expect(new Date(s.sanda!.projectedEndAt!).getTime()).toBeGreaterThanOrEqual(now + 3 * 185_000);
    expect(t.taolu!.delayMin).toBe(0);
    expect(t.taolu!.late).toBe(false);
    expect(t.taolu!.current!.projectedStartAt).toBe(taoluStart);
  });

  it('recale les horaires sur l’avancement réel', async () => {
    const res = await admin.post(url('/planning/apply')).set(CSRF).send({ mode: 'CURRENT_PROGRESS', arenaIds: [sandaArena] });
    expect(res.body.updated).toBe(3);
    const board = await overview();
    expect(board.arenas[0]!.sanda!.delayMin).toBe(0);
    expect(board.arenas[0]!.sanda!.late).toBe(false);
    const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'planning.apply', competitionId }, orderBy: { at: 'desc' } });
    expect((audit!.after as { mode: string }).mode).toBe('CURRENT_PROGRESS');
  });

  // ---------------------------------------------------------------------------
  // Écrans publics
  // ---------------------------------------------------------------------------

  let sandaScreen: DisplayAccessDto;
  let taoluScreen: DisplayAccessDto;
  let hallScreen: DisplayAccessDto;

  it('crée des écrans publics avec un lien en lecture seule', async () => {
    const create = (who: Agent, body: object) => who.post(url('/displays')).set(CSRF).send(body);
    expect((await create(admin, { name: 'Aire 1', mode: 'SANDA' })).status).toBe(400);
    expect((await create(admin, { name: 'Hall', mode: 'GENERAL', arenaId: sandaArena })).status).toBe(400);
    const foreign = await create(admin, { name: 'Ailleurs', mode: 'TAOLU', arenaId: otherCompetitionArena });
    expect(foreign.status).toBe(400);
    expect(foreign.body.message).toContain('Aire introuvable');
    expect((await create(users.j1.agent, { name: 'Hall', mode: 'GENERAL' })).status).toBe(403);

    const res = await create(users.screens.agent, { name: 'Écran aire Sanda', mode: 'SANDA', arenaId: sandaArena });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    sandaScreen = res.body;
    expect(sandaScreen.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sandaScreen.display.config).toMatchObject({ showLiveSheets: false, showScoresBeforeValidation: false, publishedOnly: false });
    for (const link of sandaScreen.urls) expect(link).toMatch(new RegExp(`/ecran/\\?t=${sandaScreen.token}$`));
    taoluScreen = (await create(admin, { name: 'Écran aire Taolu', mode: 'TAOLU', arenaId: taoluArena }).expect(201)).body;
    hallScreen = (await create(admin, { name: 'Hall', mode: 'GENERAL', config: { generalPages: ['ARENAS', 'RESULTS'], rotateSeconds: 10 } }).expect(201)).body;
    expect(hallScreen.display.config.generalPages).toEqual(['ARENAS', 'RESULTS']);

    const list = (await users.screens.agent.get(url('/displays')).expect(200)).body as DisplayDto[];
    expect(list).toHaveLength(3);
    expect(JSON.stringify(list)).not.toContain(sandaScreen.token);
    const stored = await ctx.prisma.publicDisplaySetting.findUniqueOrThrow({ where: { id: sandaScreen.display.id } });
    expect(stored.accessTokenHash).not.toBe(sandaScreen.token);
    expect(stored.createdById).toBe(users.screens.id);
  });

  it('refuse la vue sans jeton valide et ne donne accès à rien d’autre', async () => {
    expect((await view('')).status).toBe(401);
    expect((await view('x'.repeat(43))).status).toBe(401);
    // Le jeton d'écran n'ouvre pas l'API des comptes.
    const other = await request(ctx.app.getHttpServer()).get(url('/matches')).set(DISPLAY_TOKEN_HEADER, sandaScreen.token).set('Authorization', `Bearer ${sandaScreen.token}`);
    expect(other.status).toBe(401);
    const first = await viewOk(sandaScreen.token);
    expect(first.display).toMatchObject({ name: 'Écran aire Sanda', mode: 'SANDA' });
    expect(first.arena).toMatchObject({ name: 'Aire Sanda' });
    expect(first.taolu).toBeNull();
    expect(first.general).toBeNull();
    const stored = await ctx.prisma.publicDisplaySetting.findUniqueOrThrow({ where: { id: sandaScreen.display.id } });
    expect(stored.lastSeenAt).not.toBeNull();
    expect(stored.lastIp).toBe('127.0.0.1');
  });

  it('affiche le combat Sanda en direct sans nom de juge ni note des feuilles par défaut', async () => {
    await admin.post(url('/status')).set(CSRF).send({ status: 'IN_PROGRESS' }).expect(200);
    const before = await viewOk(sandaScreen.token);
    expect(before.sanda!.match!.status).toBe('READY');
    expect(before.sanda!.match!.red!.club).toContain('club écrans');
    expect(before.sanda!.match!.red!.country).toBeNull();
    expect(before.sanda!.next).toHaveLength(2);

    const matchId = matchIds[0]!;
    await clock(users.table.agent, matchId, { action: 'START' }).expect(201);
    for (const judge of [users.j1, users.j2, users.j3]) await record(judge.agent, matchId, 'J2', 'RED').expect(201);
    await record(users.table.agent, matchId, 'CHUTE', 'BLUE').expect(201);
    await sleep(300);
    const live = await viewOk(sandaScreen.token);
    const match = live.sanda!.match!;
    expect(match.id).toBe(matchId);
    expect(match.status).toBe('IN_PROGRESS');
    expect(match.clock!.phase).toBe('RUNNING');
    expect(match.sheets).toBeNull();
    expect(match.result).toBeNull();
    expect(match.penalties.find((p) => p.code === 'CHUTE')).toMatchObject({ RED: 0, BLUE: 1 });
    const text = JSON.stringify(live);
    for (const official of [users.j1, users.j2, users.j3, users.table, users.ref]) expect(text).not.toContain(official.name);
    expect(text).not.toContain('clientEventId');

    // Le responsable des écrans choisit de montrer les points des juges.
    await users.screens.agent.patch(url(`/displays/${sandaScreen.display.id}`)).set(CSRF).send({ config: { showLiveSheets: true, showCountry: true } }).expect(200);
    const sheets = (await viewOk(sandaScreen.token)).sanda!.match!;
    expect(sheets.sheets).toHaveLength(3);
    // Touche de 2 points du juge, plus la chute de l'athlète bleu (2 points au rouge sur chaque feuille).
    expect(sheets.sheets![0]!.total).toEqual({ RED: 4, BLUE: 0 });
    expect(sheets.red!.country).toBe('FRA');
  });

  it('n’affiche le résultat qu’après validation (ou publication selon l’écran)', async () => {
    const matchId = matchIds[0]!;
    await clock(users.table.agent, matchId, { action: 'END_ROUND' }).expect(201);
    await clock(users.table.agent, matchId, { action: 'END_REST' }).expect(201);
    await clock(users.table.agent, matchId, { action: 'START' }).expect(201);
    for (const judge of [users.j1, users.j2, users.j3]) await record(judge.agent, matchId, 'J1', 'RED').expect(201);
    const finished = await clock(users.table.agent, matchId, { action: 'END_ROUND' });
    expect(finished.body.match.status).toBe('FINISHED');

    const pending = (await viewOk(sandaScreen.token)).sanda!.match!;
    expect(pending.result).toEqual({ winnerCorner: null, winMethod: null, validated: false });
    expect(pending.rounds).toEqual([
      { round: 1, winner: 'RED' },
      { round: 2, winner: 'RED' },
    ]);
    expect(pending.roundsWon).toEqual({ RED: 2, BLUE: 0 });

    await admin.post(url(`/matches/${matchId}/validate`)).set(CSRF).send({}).expect(201);
    const validated = (await viewOk(sandaScreen.token)).sanda!.match!;
    expect(validated.id).toBe(matchId);
    expect(validated.result).toEqual({ winnerCorner: 'RED', winMethod: 'POINTS', validated: true });

    await users.screens.agent.patch(url(`/displays/${sandaScreen.display.id}`)).set(CSRF).send({ config: { publishedOnly: true } }).expect(200);
    expect((await viewOk(sandaScreen.token)).sanda!.match!.result!.validated).toBe(false);
    await admin.post(url(`/matches/${matchId}/publish`)).set(CSRF).send({}).expect(201);
    expect((await viewOk(sandaScreen.token)).sanda!.match!.result!.winnerCorner).toBe('RED');
    await users.screens.agent.patch(url(`/displays/${sandaScreen.display.id}`)).set(CSRF).send({ config: { publishedOnly: false } }).expect(200);

    const board = await overview();
    expect(board.arenas[0]!.sanda).toMatchObject({ done: 1, remaining: 2, running: false });
  });

  it('cache les notes Taolu jusqu’au moment choisi pour l’écran', async () => {
    const [p1] = performanceIds as [string];
    await control(users.table2.agent, p1, { action: 'CALL' }).expect(201);
    expect((await viewOk(taoluScreen.token)).taolu!.performance!.id).toBe(p1);
    await control(users.table2.agent, p1, { action: 'START' }).expect(201);
    await score(users.a1.agent, p1, { deductions: ['D1'] }).expect(201);
    await score(users.b1.agent, p1, { score: '4.10' }).expect(201);
    const partial = (await viewOk(taoluScreen.token)).taolu!.performance!;
    expect(partial.status).toBe('IN_PROGRESS');
    expect(partial.scoresVisible).toBe(false);
    expect(partial.panels).toEqual([]);
    expect(partial.finalScore).toBeNull();
    expect(partial.totalInCategory).toBe(2);

    await score(users.a2.agent, p1, { deductions: [] }).expect(201);
    await score(users.b2.agent, p1, { score: '4.20' }).expect(201);
    await score(users.b3.agent, p1, { score: '4.30' }).expect(201);
    await control(users.table2.agent, p1, { action: 'FINISH' }).expect(201);
    const scored = (await viewOk(taoluScreen.token)).taolu!;
    expect(scored.performance!.status).toBe('SCORED');
    expect(scored.performance!.scoresVisible).toBe(false);

    await admin.patch(url(`/displays/${taoluScreen.display.id}`)).set(CSRF).send({ config: { showScoresBeforeValidation: true } }).expect(200);
    const early = (await viewOk(taoluScreen.token)).taolu!.performance!;
    expect(early.scoresVisible).toBe(true);
    expect(early.validated).toBe(false);
    // A : (4,9 + 5) / 2 = 4,95 ; B : 4,20 ; total 9,15.
    expect(early.panels.map((p) => p.score)).toEqual(['4.95', '4.20']);
    expect(early.finalScore).toBe('9.15');
    expect(JSON.stringify(early)).not.toContain(users.b1.name);

    await admin.patch(url(`/displays/${taoluScreen.display.id}`)).set(CSRF).send({ config: { showScoresBeforeValidation: false } }).expect(200);
    await admin.post(url(`/taolu/performances/${p1}/validate`)).set(CSRF).send({}).expect(201);
    const validated = (await viewOk(taoluScreen.token)).taolu!;
    expect(validated.performance).toMatchObject({ scoresVisible: true, validated: true, finalScore: '9.15', finalDecimals: 2 });
    expect(validated.ranking).toMatchObject({ published: false, categoryCode: 'T_A18_NQ', scoreDecimals: 2 });
    expect(validated.ranking!.rows[0]).toMatchObject({ rank: 1, score: '9.15' });
    expect(validated.next).toHaveLength(1);
  });

  it('écran général : aires en cours et derniers résultats validés', async () => {
    const hall = (await viewOk(hallScreen.token)).general!;
    expect(hall.arenas.map((a) => a.name)).toEqual(['Aire Sanda', 'Aire Taolu']);
    expect(hall.arenas[0]!.current).toMatchObject({ kind: 'MATCH', label: expect.stringMatching(/^Combat \d+$/) });
    expect(hall.arenas[1]!.current).toMatchObject({ kind: 'PERFORMANCE', status: 'À venir' });
    expect(hall.results.map((r) => r.kind).sort()).toEqual(['MATCH', 'PERFORMANCE']);
    expect(hall.results.find((r) => r.kind === 'PERFORMANCE')!.text).toContain('9,15');
    expect(hall.results.find((r) => r.kind === 'MATCH')!.text).toMatch(/ bat .*\(Victoire aux points\)$/);
    // Pages non choisies pour cet écran : rien n'est calculé.
    expect(hall.podiums).toEqual([]);
    expect(hall.medals).toEqual([]);
  });

  it('prévient les écrans en temps réel, sans rien leur laisser suivre d’autre', async () => {
    const socket = connectDisplay(sandaScreen.token);
    await connected(socket);
    const refused = await socket.emitWithAck(REALTIME_EVENTS.MATCH_JOIN, { matchId: matchIds[1] });
    expect(refused).toEqual({ ok: false, error: 'Accès refusé' });
    const otherArena = await socket.emitWithAck(REALTIME_EVENTS.ARENA_JOIN, { arenaId: taoluArena });
    expect(otherArena.ok).toBe(false);

    const changed = new Promise<unknown>((resolve) => socket.once(REALTIME_EVENTS.ARENA_CHANGED, resolve));
    const matchState = new Promise<'reçu' | 'rien'>((resolve) => {
      socket.once(REALTIME_EVENTS.MATCH_STATE, () => resolve('reçu'));
      setTimeout(() => resolve('rien'), 800);
    });
    await clock(users.table.agent, matchIds[1]!, { action: 'START' }).expect(201);
    expect(await changed).toMatchObject({ arenaId: sandaArena });
    expect(await matchState).toBe('rien');

    const configChanged = new Promise((resolve) => socket.once(REALTIME_EVENTS.DISPLAY_CHANGED, resolve));
    await admin.patch(url(`/displays/${sandaScreen.display.id}`)).set(CSRF).send({ name: 'Aire 1 – tableau' }).expect(200);
    expect(await configChanged).toEqual({ displayId: sandaScreen.display.id });

    // Écran passé sur une autre aire : le téléviseur connecté suit la nouvelle aire, plus l'ancienne.
    const arenaEvent = (arenaId: string) =>
      new Promise<'reçu' | 'rien'>((resolve) => {
        const listener = (payload: { arenaId?: string }) => {
          if (payload?.arenaId !== arenaId) return;
          socket.off(REALTIME_EVENTS.ARENA_CHANGED, listener);
          resolve('reçu');
        };
        socket.on(REALTIME_EVENTS.ARENA_CHANGED, listener);
        setTimeout(() => {
          socket.off(REALTIME_EVENTS.ARENA_CHANGED, listener);
          resolve('rien');
        }, 800);
      });
    await admin.patch(url(`/displays/${sandaScreen.display.id}`)).set(CSRF).send({ arenaId: taoluArena }).expect(200);
    const onNew = arenaEvent(taoluArena);
    const onOld = arenaEvent(sandaArena);
    await admin.patch(url(`/arenas/${taoluArena}`)).set(CSRF).send({ name: 'Aire Taolu' }).expect(200);
    await admin.patch(url(`/arenas/${sandaArena}`)).set(CSRF).send({ name: 'Aire Sanda' }).expect(200);
    expect(await onNew).toBe('reçu');
    expect(await onOld).toBe('rien');
    await admin.patch(url(`/displays/${sandaScreen.display.id}`)).set(CSRF).send({ arenaId: sandaArena }).expect(200);
    const back = arenaEvent(sandaArena);
    await admin.patch(url(`/arenas/${sandaArena}`)).set(CSRF).send({ name: 'Aire Sanda' }).expect(200);
    expect(await back).toBe('reçu');

    const bad = connectDisplay('y'.repeat(43));
    await expect(connected(bad)).rejects.toThrow('DISPLAY_UNAUTHORIZED');
  });

  it('coupe un écran désactivé et invalide l’ancien lien après régénération', async () => {
    const socket = connectDisplay(taoluScreen.token);
    await connected(socket);
    expect(((await admin.get(url('/displays'))).body as DisplayDto[]).find((d) => d.id === taoluScreen.display.id)!.connected).toBe(1);
    const revoked = new Promise((resolve) => socket.once(REALTIME_EVENTS.DISPLAY_REVOKED, resolve));
    const closed = new Promise((resolve) => socket.once('disconnect', resolve));
    await admin.patch(url(`/displays/${taoluScreen.display.id}`)).set(CSRF).send({ isActive: false }).expect(200);
    // Désactivé : l'écran est coupé mais son lien reste le bon (403, pas 401) pour reprendre à la réactivation.
    expect(await revoked).toEqual({ reason: 'Écran désactivé par l’organisation', code: 'DEACTIVATED' });
    await closed;
    expect((await view(taoluScreen.token)).status).toBe(403);
    await expect(connected(connectDisplay(taoluScreen.token))).rejects.toThrow('DISPLAY_INACTIVE');
    await admin.patch(url(`/displays/${taoluScreen.display.id}`)).set(CSRF).send({ isActive: true }).expect(200);
    await viewOk(taoluScreen.token);
    const back = connectDisplay(taoluScreen.token);
    await connected(back);
    const replaced = new Promise((resolve) => back.once(REALTIME_EVENTS.DISPLAY_REVOKED, resolve));

    const renewed = (await admin.post(url(`/displays/${taoluScreen.display.id}/token`)).set(CSRF).send({}).expect(201)).body as DisplayAccessDto;
    expect(renewed.token).not.toBe(taoluScreen.token);
    expect(await replaced).toEqual({ reason: 'Le lien de cet écran a été remplacé', code: 'TOKEN_REPLACED' });
    expect((await view(taoluScreen.token)).status).toBe(401);
    await viewOk(renewed.token);
    taoluScreen = renewed;
    expect(await ctx.prisma.auditLog.count({ where: { action: { startsWith: 'display.' }, competitionId } })).toBeGreaterThanOrEqual(8);
  });

  it('tient 40 écrans connectés qui relisent leur vue à chaque événement', async () => {
    const screens: Socket[] = [];
    const tokens = [sandaScreen.token, hallScreen.token, taoluScreen.token];
    for (let i = 0; i < 40; i += 1) screens.push(connectDisplay(tokens[i % tokens.length]!));
    await Promise.all(screens.map(connected));
    expect(((await admin.get(url('/displays'))).body as DisplayDto[]).reduce((n, d) => n + d.connected, 0)).toBeGreaterThanOrEqual(40);

    // Pire cas : les 40 écrans sont prévenus du même changement et relisent leur vue en même temps.
    const timings: number[] = [];
    const sentAt = Date.now();
    const done = Promise.all(
      screens.map(
        (socket, i) =>
          new Promise<void>((resolve) => {
            socket.once(REALTIME_EVENTS.MATCHES_CHANGED, async () => {
              const res = await view(tokens[i % tokens.length]!);
              expect(res.status).toBe(200);
              timings[i] = Date.now() - sentAt;
              resolve();
            });
          }),
      ),
    );
    await record(users.j1.agent, matchIds[1]!, 'J1', 'BLUE').expect(201);
    await done;
    const max = Math.max(...timings);
    const sorted = [...timings].sort((a, b) => a - b);
    process.stderr.write(`[charge] ${screens.length} écrans prévenus et relus : médiane ${sorted[Math.floor(sorted.length / 2)]} ms, max ${max} ms\n`);
    expect(max).toBeLessThan(5000);
    for (const socket of screens) socket.disconnect();
  });
});
