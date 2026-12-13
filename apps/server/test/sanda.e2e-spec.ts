import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { REALTIME_EVENTS, REALTIME_NAMESPACE } from '@wcp/shared';
import type { BracketDto, CategoryRankingDto, CompetitionRankingsDto, MatchStateDto, MatchSummaryDto } from '@wcp/types';
import { io, type Socket } from 'socket.io-client';
import { Outbox, createHttpTransport, flushOutbox, type FetchLike } from '@wcp/sync';
import { openNodeSqlite } from '@wcp/sync/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type agent, CSRF, createUser, deviceLogin, login, loginAdmin, pairDevice, startTestApp, type TestContext, uniqueName } from './helpers.js';
import { createAthlete, createCompetitionViaApi, createValidatedRuleVersion, TEST_SANDA_CONFIG } from './phase2-helpers.js';

type Agent = ReturnType<typeof agent>;
type Role = 'ref' | 'j1' | 'j2' | 'j3' | 'table' | 'spare' | 'norole';

const PASSWORD = 'Officiel2026Wushu';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Module Sanda de bout en bout : tirage, jury, programme, chronomètre serveur,
 * événements des juges et de la table, fin de combat, validation, progression
 * dans le tableau, corrections, temps réel et reprise après redémarrage.
 * Les valeurs de règlement sont des valeurs de test (phase2-helpers.ts).
 */
describe('Module Sanda', () => {
  let ctx: TestContext;
  let admin: Agent;
  let competitionId: string;
  let arenaId: string;
  let m60: string;
  let m56: string;
  const users = {} as Record<Role, { id: string; agent: Agent; username: string }>;
  const m60Registrations: string[] = [];
  let unweighed: string;

  const url = (path: string) => `/api/competitions/${competitionId}${path}`;
  const state = async (matchId: string) => (await admin.get(url(`/matches/${matchId}/state`)).expect(200)).body as MatchStateDto;
  const matches = async () => (await admin.get(url('/matches'))).body as MatchSummaryDto[];
  const clock = (who: Agent, matchId: string, body: object) => who.post(url(`/matches/${matchId}/clock`)).set(CSRF).send(body);
  const record = (who: Agent, matchId: string, type: string, corner: 'RED' | 'BLUE', clientEventId = randomUUID()) =>
    who.post(url(`/matches/${matchId}/events`)).set(CSRF).send({ clientEventId, type, corner });
  const setStatus = (status: string) => admin.post(url('/status')).set(CSRF).send({ status });

  beforeAll(async () => {
    ctx = await startTestApp();
    admin = await loginAdmin(ctx);
    const sanda = await createValidatedRuleVersion(admin, 'SANDA', TEST_SANDA_CONFIG);
    const competition = await createCompetitionViaApi(admin, { disciplines: ['SANDA'], sandaRuleVersionId: sanda, ageReferenceDate: '2027-03-06' });
    competitionId = competition.id;
    await admin.post(url('/categories/import-from-rules')).set(CSRF).send({ discipline: 'SANDA' }).expect(200);
    const weights = (await admin.get(url('/weight-categories'))).body as { id: string }[];
    await admin.post(url('/categories/generate-sanda')).set(CSRF).send({ weightCategoryIds: weights.map((w) => w.id) }).expect(200);
    const categories = (await admin.get(url('/categories'))).body as { id: string; code: string }[];
    m60 = categories.find((c) => c.code === 'S_SEN_M_M60')!.id;
    m56 = categories.find((c) => c.code === 'S_SEN_M_M56')!.id;
    arenaId = (await admin.post(url('/arenas')).set(CSRF).send({ number: 1, name: 'Aire 1' }).expect(201)).body.id;

    const clubs: string[] = [];
    for (let i = 0; i < 3; i += 1) clubs.push((await admin.post('/api/clubs').set(CSRF).send({ name: uniqueName(`Club Sanda ${i} `) })).body.id);

    const register = async (categoryId: string, weight: string | null, index: number, club: string) => {
      const athlete = await createAthlete(admin, {
        firstName: `Athlète${index}`,
        lastName: uniqueName('Sanda'),
        birthDate: `199${index % 10}-05-10`,
        sex: 'MALE',
        clubId: club,
      });
      const reg = await admin.post(url('/registrations')).set(CSRF).send({ athleteId: athlete, categoryId });
      expect(reg.status, JSON.stringify(reg.body)).toBe(201);
      await admin.post(url(`/registrations/${reg.body.id}/validate`)).set(CSRF).send({}).expect(200);
      if (weight) {
        const weigh = await admin.post(url('/weigh-ins')).set(CSRF).send({ registrationId: reg.body.id, measuredWeightKg: weight });
        expect(weigh.body.weighInStatus, JSON.stringify(weigh.body)).toBe('PASSED');
      }
      return reg.body.id as string;
    };
    for (const [i, w] of ['57', '57.5', '58', '59', '59.8'].entries()) m60Registrations.push(await register(m60, w, i, clubs[i % 3]!));
    unweighed = await register(m60, null, 6, clubs[0]!);
    await register(m56, '53', 7, clubs[0]!);
    await register(m56, '55', 8, clubs[1]!);

    const roles: [Role, string | null][] = [
      ['ref', 'CENTRAL_REFEREE'],
      ['j1', 'SANDA_JUDGE'],
      ['j2', 'SANDA_JUDGE'],
      ['j3', 'SANDA_JUDGE'],
      ['table', 'TABLE_SECRETARY'],
      ['spare', 'SANDA_JUDGE'],
      ['norole', null],
    ];
    for (const [key, roleCode] of roles) {
      const username = uniqueName(key);
      const id = await createUser(admin, username, PASSWORD);
      if (roleCode) await admin.post(`/api/users/${id}/roles`).set(CSRF).send({ roleCode, competitionId, arenaId }).expect(201);
      users[key] = { id, username, agent: (await login(ctx, username, PASSWORD)).agent };
    }
  });

  afterAll(async () => {
    await ctx.close();
  });

  let bracket: BracketDto;

  it('refuse le tirage tant que les inscriptions ne sont pas clôturées', async () => {
    const refused = await admin.post(url('/brackets')).set(CSRF).send({ categoryId: m60, format: 'SINGLE_ELIMINATION' });
    expect(refused.status).toBe(409);
    expect(refused.body.message).toContain('clôturées');
    await setStatus('REGISTRATION_OPEN').expect(200);
    await setStatus('REGISTRATION_CLOSED').expect(200);
  });

  it('tire au sort un tableau rejouable, avec exemptions et sans les athlètes non pesés', async () => {
    const res = await admin.post(url('/brackets')).set(CSRF).send({ categoryId: m60, format: 'SINGLE_ELIMINATION', separateClubs: true });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    bracket = res.body;
    expect(bracket.entries).toHaveLength(8);
    expect(bracket.entries.filter((e) => e.isBye)).toHaveLength(3);
    expect(bracket.entries.map((e) => e.registrationId)).not.toContain(unweighed);
    expect(bracket.config.thirdPlace).toBe('MATCH');
    // 5 athlètes : 1 combat au 1er tour, 2 demi-finales, finale, 3e place.
    expect(bracket.matches.map((m) => m.roundLabel)).toEqual(['Quarts de finale', 'Demi-finales', 'Demi-finales', 'Finale', 'Combat pour la 3e place']);
    expect(bracket.matches.filter((m) => m.status === 'READY')).toHaveLength(2);
    expect(bracket.matches.find((m) => m.roundLabel === 'Finale')!.redPending).toMatch(/^Vainqueur du combat \d+$/);

    const replay = await admin.post(url('/brackets')).set(CSRF).send({ categoryId: m60, format: 'SINGLE_ELIMINATION', separateClubs: true, drawSeed: bracket.drawSeed });
    expect(replay.status).toBe(201);
    expect(replay.body.version).toBe(2);
    expect(replay.body.entries.map((e: { registrationId: string }) => e.registrationId)).toEqual(bracket.entries.map((e) => e.registrationId));
    // Les numéros de combat sont réutilisés, sans trou.
    expect(replay.body.matches.map((m: MatchSummaryDto) => m.number).sort()).toEqual(bracket.matches.map((m) => m.number).sort());

    const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'bracket.redraw', entityId: bracket.id } });
    expect((audit!.after as { drawSeed: string }).drawSeed).toBe(bracket.drawSeed);
  });

  it('échange deux positions et refait les combats du premier tour', async () => {
    const athletes = bracket.entries.filter((e) => !e.isBye);
    const [a, b] = [athletes[0]!, athletes[athletes.length - 1]!];
    const res = await admin.post(url(`/brackets/${bracket.id}/swap`)).set(CSRF).send({ positionA: a.position, positionB: b.position });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.entries.find((e: { position: number }) => e.position === a.position).registrationId).toBe(b.registrationId);
    bracket = res.body;
  });

  it('crée une poule unique (chacun contre chacun)', async () => {
    const res = await admin.post(url('/brackets')).set(CSRF).send({ categoryId: m56, format: 'ROUND_ROBIN' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.matches).toHaveLength(1);
    expect(res.body.matches[0].roundLabel).toBe('Poule — tour 1');
    expect(res.body.standings).toHaveLength(2);
  });

  it('compose le jury de l’aire et vérifie les rôles des officiels', async () => {
    const add = (who: Role, fn: string, seatNumber: number | null = null) =>
      admin.post(url(`/arenas/${arenaId}/officials`)).set(CSRF).send({ userId: users[who].id, function: fn, seatNumber });
    await add('ref', 'CENTRAL_REFEREE').expect(201);
    await add('j1', 'SANDA_JUDGE', 1).expect(201);
    await add('j2', 'SANDA_JUDGE', 2).expect(201);
    await add('j3', 'SANDA_JUDGE', 3).expect(201);
    await add('table', 'TABLE_SECRETARY').expect(201);
    const seat4 = await add('spare', 'SANDA_JUDGE', 4);
    expect(seat4.status).toBe(400);
    expect(seat4.body.message).toContain('3 juge(s)');
    const taken = await add('spare', 'SANDA_JUDGE', 2);
    expect(taken.status).toBe(409);
    const list = (await add('norole', 'TIMEKEEPER').expect(201)).body as { userId: string; hasRequiredRole: boolean }[];
    expect(list.find((o) => o.userId === users.norole.id)!.hasRequiredRole).toBe(false);
    expect(list.find((o) => o.userId === users.j1.id)!.hasRequiredRole).toBe(true);
  });

  it('programme les combats sur l’aire', async () => {
    const all = await matches();
    await admin.post(url('/matches/schedule')).set(CSRF).send({ arenaId, matchIds: all.map((m) => m.id) }).expect(204);
    const [schedule] = (await admin.get(url('/schedule'))).body as { matches: MatchSummaryDto[]; current: MatchSummaryDto | null }[];
    expect(schedule!.matches).toHaveLength(6);
    expect(schedule!.current?.status).toBe('READY');
    const reversed = [...schedule!.matches].reverse().map((m) => m.id);
    const reordered = await admin.put(url(`/arenas/${arenaId}/schedule`)).set(CSRF).send({ matchIds: reversed });
    expect(reordered.status).toBe(200);
    expect(reordered.body.matches.map((m: MatchSummaryDto) => m.id)).toEqual(reversed);
  });

  let first: MatchSummaryDto;

  it('ne démarre pas un combat tant que la compétition n’est pas en cours', async () => {
    first = (await matches()).find((m) => m.bracketId === bracket.id && m.bracketRound === 1)!;
    const before = await state(first.id);
    expect(before.startBlockers).toContain('La compétition doit être « En cours » pour démarrer un combat');
    const refused = await clock(users.table.agent, first.id, { action: 'START' });
    expect(refused.status).toBe(409);
    await setStatus('IN_PROGRESS').expect(200);
    expect((await state(first.id)).startBlockers).toEqual([]);
  });

  it('déroule un combat : chronomètre serveur, juges, arbitre, rounds, résultat proposé', async () => {
    const forbidden = await clock(users.j1.agent, first.id, { action: 'START' });
    expect(forbidden.status).toBe(403);
    const started = await clock(users.table.agent, first.id, { action: 'START' });
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    expect(started.body.match.status).toBe('IN_PROGRESS');
    expect(started.body.clock.phase).toBe('RUNNING');
    expect(started.body.officials.judges.map((j: { seat: number }) => j.seat)).toEqual([1, 2, 3]);

    // Juge 1 : 2 points rouge ; renvoi du même événement sans doublon.
    const eventId = randomUUID();
    expect((await record(users.j1.agent, first.id, 'J2', 'RED', eventId)).status).toBe(201);
    const resent = await record(users.j1.agent, first.id, 'J2', 'RED', eventId);
    expect(resent.status).toBe(201);
    expect(resent.body.events).toHaveLength(1);

    // Un juge sans siège, ou la table, ne peuvent pas saisir pour un juge.
    const spare = await record(users.spare.agent, first.id, 'J1', 'RED');
    expect(spare.status).toBe(403);
    expect(spare.body.message).toContain('siège');
    expect((await record(users.table.agent, first.id, 'J1', 'RED')).status).toBe(403);

    await record(users.j2.agent, first.id, 'J1', 'RED').expect(201);
    await record(users.j3.agent, first.id, 'J1', 'RED').expect(201);

    // Avertissement saisi par la table : compte seulement après validation de l'arbitre.
    const warned = await record(users.table.agent, first.id, 'AVERT', 'BLUE');
    expect(warned.status).toBe(201);
    expect(warned.body.evaluation.sheets[0].total).toEqual({ RED: 2, BLUE: 0 });
    const warn = (warned.body as MatchStateDto).events.find((e) => e.type === 'AVERT')!;
    expect((await users.table.agent.post(url(`/matches/${first.id}/events/${warn.id}/review`)).set(CSRF).send({ status: 'VALIDATED' })).status).toBe(403);
    const validated = await users.ref.agent.post(url(`/matches/${first.id}/events/${warn.id}/review`)).set(CSRF).send({ status: 'VALIDATED' });
    expect(validated.status, JSON.stringify(validated.body)).toBe(201);
    expect(validated.body.evaluation.sheets[0].total).toEqual({ RED: 3, BLUE: 0 });

    await clock(users.table.agent, first.id, { action: 'PAUSE', reason: 'Soins' }).expect(201);
    await clock(users.table.agent, first.id, { action: 'RESUME' }).expect(201);
    const endRound = await clock(users.table.agent, first.id, { action: 'END_ROUND' });
    expect(endRound.body.clock).toMatchObject({ phase: 'REST', completedRounds: 1, nextRound: 2 });
    expect(endRound.body.evaluation.rounds[0]).toMatchObject({ round: 1, winner: 'RED', votes: { RED: 3, BLUE: 0, DRAW: 0 } });

    // Pas de saisie pendant le repos.
    expect((await record(users.j1.agent, first.id, 'J1', 'BLUE')).status).toBe(409);

    await clock(users.table.agent, first.id, { action: 'END_REST' }).expect(201);
    await clock(users.table.agent, first.id, { action: 'START' }).expect(201);
    for (const judge of [users.j1, users.j2, users.j3]) await record(judge.agent, first.id, 'J1', 'RED').expect(201);
    const finished = await clock(users.table.agent, first.id, { action: 'END_ROUND' });
    expect(finished.body.match.status).toBe('FINISHED');
    expect(finished.body.clock.phase).toBe('ENDED');
    expect(finished.body.proposal).toEqual({ kind: 'WINNER', winner: 'RED', method: 'POINTS', detail: '2-0 aux rounds' });
    expect(finished.body.clockEvents.map((c: { action: string }) => c.action)).toEqual([
      'START',
      'PAUSE',
      'RESUME',
      'END_ROUND',
      'REST_START',
      'REST_END',
      'START',
      'END_ROUND',
      'END',
    ]);
    const rounds = await ctx.prisma.matchRound.findMany({ where: { matchId: first.id }, orderBy: { roundNumber: 'asc' } });
    expect(rounds.map((r) => [r.roundNumber, r.status, r.winnerCorner])).toEqual([
      [1, 'FINISHED', 'RED'],
      [2, 'FINISHED', 'RED'],
    ]);
  });

  it('valide le résultat, fait avancer le vainqueur, publie et trace les corrections', async () => {
    expect((await users.table.agent.post(url(`/matches/${first.id}/validate`)).set(CSRF).send({})).status).toBe(403);
    const validated = await admin.post(url(`/matches/${first.id}/validate`)).set(CSRF).send({});
    expect(validated.status, JSON.stringify(validated.body)).toBe(201);
    expect(validated.body.match).toMatchObject({ status: 'VALIDATED', winnerCorner: 'RED', winMethod: 'POINTS' });
    expect(validated.body.revisions).toHaveLength(1);

    const semi = (await matches()).find((m) => m.redPending === null && m.blue?.registrationId === first.red!.registrationId);
    expect(semi?.status).toBe('READY');

    await admin.post(url(`/matches/${first.id}/publish`)).set(CSRF).send({}).expect(201);
    const shortReason = await admin.post(url(`/matches/${first.id}/correct`)).set(CSRF).send({ winner: 'BLUE', method: 'DECISION', reason: 'x' });
    expect(shortReason.status).toBe(400);
    const corrected = await admin
      .post(url(`/matches/${first.id}/correct`))
      .set(CSRF)
      .send({ winner: 'BLUE', method: 'DECISION', reason: 'Erreur de saisie constatée par le jury' });
    expect(corrected.status, JSON.stringify(corrected.body)).toBe(201);
    expect(corrected.body.match).toMatchObject({ status: 'PUBLISHED', winnerCorner: 'BLUE' });
    expect(corrected.body.revisions.map((r: { revision: number }) => r.revision)).toEqual([1, 2]);
    const next = (await matches()).find((m) => m.id === semi!.id)!;
    expect(next.blue?.registrationId).toBe(first.blue!.registrationId);
    const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'match.result.correct', entityId: first.id } });
    expect(audit).not.toBeNull();
  });

  it('termine immédiatement un combat quand une limite d’événements est atteinte', async () => {
    const target = (await matches()).find((m) => m.bracketId === bracket.id && m.bracketRound === 2 && m.status === 'READY')!;
    await clock(users.table.agent, target.id, { action: 'START' }).expect(201);
    await record(users.table.agent, target.id, 'COMPTE', 'BLUE').expect(201);
    const ended = await record(users.table.agent, target.id, 'COMPTE', 'BLUE');
    expect(ended.body.match.status).toBe('FINISHED');
    expect(ended.body.proposal).toMatchObject({ kind: 'WINNER', winner: 'RED', method: 'TECHNICAL' });
    expect(ended.body.clock.phase).toBe('ENDED');
    await admin.post(url(`/matches/${target.id}/validate`)).set(CSRF).send({}).expect(201);
  });

  it('enregistre une décision (forfait) et refuse de refaire le tirage une fois les combats commencés', async () => {
    const semi = (await matches()).find((m) => m.bracketId === bracket.id && m.bracketRound === 2 && m.status === 'READY')!;
    const decided = await users.ref.agent.post(url(`/matches/${semi.id}/decision`)).set(CSRF).send({ winner: 'RED', method: 'FORFEIT', reason: 'Absent à l’appel' });
    expect(decided.status, JSON.stringify(decided.body)).toBe(201);
    expect(decided.body.match).toMatchObject({ status: 'FINISHED', winMethod: 'FORFEIT', decisionReason: 'Absent à l’appel' });
    await admin.post(url(`/matches/${semi.id}/validate`)).set(CSRF).send({}).expect(201);

    const all = (await matches()).filter((m) => m.bracketId === bracket.id);
    expect(all.find((m) => m.roundLabel === 'Finale')!.status).toBe('READY');
    expect(all.find((m) => m.isThirdPlace)!.status).toBe('READY');

    const redraw = await admin.post(url('/brackets')).set(CSRF).send({ categoryId: m60, format: 'SINGLE_ELIMINATION' });
    expect(redraw.status).toBe(409);
    expect((await admin.post(url(`/brackets/${bracket.id}/swap`)).set(CSRF).send({ positionA: 1, positionB: 3 })).status).toBe(409);
  });

  it('départage une finale à égalité selon le règlement, accepte une décision motivée, puis établit le podium', async () => {
    const all = (await matches()).filter((m) => m.bracketId === bracket.id);
    const final = all.find((m) => m.roundLabel === 'Finale')!;
    const third = all.find((m) => m.isThirdPlace)!;
    await users.ref.agent.post(url(`/matches/${third.id}/decision`)).set(CSRF).send({ winner: 'BLUE', method: 'ABANDON', reason: 'Blessure' }).expect(201);
    await admin.post(url(`/matches/${third.id}/validate`)).set(CSRF).send({}).expect(201);

    // Finale : deux rounds nuls (aucun point), round supplémentaire nul, puis départage au poids.
    await clock(users.table.agent, final.id, { action: 'START' }).expect(201);
    for (let round = 1; round <= 3; round += 1) {
      const res = await clock(users.table.agent, final.id, { action: 'END_ROUND' });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      if (round < 3) {
        await clock(users.table.agent, final.id, { action: 'END_REST' }).expect(201);
        await clock(users.table.agent, final.id, { action: 'START' }).expect(201);
      }
    }
    const finalState = await state(final.id);
    expect(finalState.match.status).toBe('FINISHED');
    expect(finalState.evaluation?.rounds.map((r) => r.winner)).toEqual([null, null, null]);
    const lighter: 'RED' | 'BLUE' = Number(finalState.match.red!.weightKg) < Number(finalState.match.blue!.weightKg) ? 'RED' : 'BLUE';
    expect(finalState.proposal).toEqual({ kind: 'WINNER', winner: lighter, method: 'POINTS', detail: 'Égalité 0-0 aux rounds, départage : plus léger à la pesée' });

    // La direction peut décider autrement, avec un motif obligatoire.
    const other: 'RED' | 'BLUE' = lighter === 'RED' ? 'BLUE' : 'RED';
    const noReason = await admin.post(url(`/matches/${final.id}/validate`)).set(CSRF).send({ winner: other });
    expect(noReason.status).toBe(400);
    const decided = await admin.post(url(`/matches/${final.id}/validate`)).set(CSRF).send({ winner: other, reason: 'Décision du jury' });
    expect(decided.status, JSON.stringify(decided.body)).toBe(201);
    expect(decided.body.match).toMatchObject({ winnerCorner: other, winMethod: 'DECISION', decisionReason: 'Décision du jury' });

    const done = (await admin.get(url(`/brackets/${bracket.id}`))).body as BracketDto;
    expect(done.status).toBe('COMPLETED');
    expect(done.podium.map((p) => p.rank)).toEqual([1, 2, 3]);
    const winnerReg = (other === 'RED' ? decided.body.match.red : decided.body.match.blue).registrationId;
    expect(done.podium[0]!.registrationId).toBe(winnerReg);

    // Classement de la catégorie (phase 4) : médailles, publication versionnée, tableau des médailles.
    const ranking = (await admin.get(url(`/categories/${m60}/ranking`)).expect(200)).body as CategoryRankingDto;
    expect(ranking.blockers).toEqual([]);
    expect(ranking.rows.filter((r) => r.rank !== null).map((r) => [r.rank, r.medal])).toEqual([
      [1, 'GOLD'],
      [2, 'SILVER'],
      [3, 'BRONZE'],
    ]);
    expect(ranking.rows[0]!.registrationId).toBe(winnerReg);
    expect(ranking.rows.filter((r) => r.rank === null).every((r) => r.note === 'Éliminé')).toBe(true);
    const published = await admin.post(url(`/categories/${m60}/ranking/publish`)).set(CSRF).send({});
    expect(published.status, JSON.stringify(published.body)).toBe(201);
    expect(published.body.published.version).toBe(1);
    expect(published.body.outdated).toBe(false);
    const overall = (await admin.get(url('/rankings?discipline=SANDA')).expect(200)).body as CompetitionRankingsDto;
    expect(overall.clubs.reduce((n, c) => n + c.total, 0)).toBe(3);
    expect(overall.categories.find((c) => c.categoryId === m60)!.podium.map((p) => p.medal)).toEqual(['GOLD', 'SILVER', 'BRONZE']);
  });

  it('protège les événements et la chronologie en base (ni suppression ni réécriture)', async () => {
    const event = await ctx.prisma.scoreEvent.findFirst({ where: { matchId: first.id } });
    await expect(ctx.prisma.scoreEvent.update({ where: { id: event!.id }, data: { type: event!.type === 'J1' ? 'J2' : 'J1' } })).rejects.toThrow();
    await expect(ctx.prisma.scoreEvent.update({ where: { id: event!.id }, data: { corner: event!.corner === 'RED' ? 'BLUE' : 'RED' } })).rejects.toThrow();
    await expect(ctx.prisma.scoreEvent.delete({ where: { id: event!.id } })).rejects.toThrow();
    const clockEvent = await ctx.prisma.matchClockEvent.findFirst({ where: { matchId: first.id } });
    await expect(ctx.prisma.matchClockEvent.delete({ where: { id: clockEvent!.id } })).rejects.toThrow();
  });

  let poolMatch: MatchSummaryDto;

  it('diffuse l’état du combat en temps réel aux appareils autorisés', async () => {
    poolMatch = (await matches()).find((m) => m.categoryId === m56)!;
    const { deviceSecret } = await pairDevice(ctx, admin);
    const token = async (who: Role) => (await deviceLogin(ctx, users[who].username, PASSWORD, deviceSecret)).token;
    const connect = (t: string): Socket =>
      io(`${ctx.baseUrl}${REALTIME_NAMESPACE}`, { transports: ['websocket'], auth: { token: t }, reconnection: false, forceNew: true });

    const [judgeToken, outsiderToken] = [await token('j1'), await token('norole')];
    const judge = connect(judgeToken);
    const outsider = connect(outsiderToken);
    const connected = (s: Socket) =>
      new Promise<void>((resolve, reject) => {
        if (s.connected) return resolve();
        s.once('connect', () => resolve());
        s.once('connect_error', (e) => reject(e));
        setTimeout(() => reject(new Error('connexion temps réel impossible')), 5000);
      });
    await Promise.all([connected(judge), connected(outsider)]);
    expect(await judge.timeout(5000).emitWithAck(REALTIME_EVENTS.MATCH_JOIN, { matchId: poolMatch.id })).toEqual({ ok: true });
    expect(await outsider.timeout(5000).emitWithAck(REALTIME_EVENTS.MATCH_JOIN, { matchId: poolMatch.id })).toEqual({ ok: false, error: 'Accès refusé' });

    const received = new Promise<MatchStateDto>((resolve) => judge.once(REALTIME_EVENTS.MATCH_STATE, resolve));
    await clock(users.table.agent, poolMatch.id, { action: 'START' }).expect(201);
    const pushed = await received;
    expect(pushed.match.id).toBe(poolMatch.id);
    expect(pushed.clock?.phase).toBe('RUNNING');
    judge.close();
    outsider.close();
  });

  // --- Saisies d'un appareil mobile (file d'attente, phase 5) ---------------
  let syncToken = '';
  const sync = (token: string, events: object[]) =>
    request(ctx.app.getHttpServer()).post('/api/sync/events').set('Authorization', `Bearer ${token}`).send({ events });
  const sandaEvent = (clientEventId: string, type: string, roundNumber: number) => ({
    kind: 'sanda.event',
    clientEventId,
    competitionId,
    matchId: poolMatch.id,
    clientCreatedAt: new Date().toISOString(),
    payload: { type, corner: 'RED', roundNumber },
  });

  it('reçoit les saisies d’un appareil appairé sans doublon et refuse celles d’un autre round', async () => {
    const tablet = await pairDevice(ctx, admin, 'Tablette juge 1');
    syncToken = (await deviceLogin(ctx, users.j1.username, PASSWORD, tablet.deviceSecret)).token;
    const id = randomUUID();
    const first = await sync(syncToken, [sandaEvent(id, 'J1', 1)]);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body.results).toEqual([{ clientEventId: id, status: 'APPLIED', message: null }]);
    // Réponse perdue, l'appareil renvoie : aucun doublon.
    expect((await sync(syncToken, [sandaEvent(id, 'J1', 1)])).body.results[0].status).toBe('DUPLICATE');
    const stored = await ctx.prisma.scoreEvent.findMany({ where: { clientEventId: id } });
    expect(stored).toHaveLength(1);
    expect(stored[0]!.deviceId).toBe(tablet.deviceId);

    // Saisie faite pendant un autre round : refusée avec son motif, jamais comptée ailleurs.
    const late = await sync(syncToken, [sandaEvent(randomUUID(), 'J1', 2)]);
    expect(late.body.results[0]).toMatchObject({ status: 'CONFLICT', message: 'Saisie arrivée après la fin du round 2 : elle n’est pas comptée.' });

    // Même identifiant envoyé par un autre appareil : refusé.
    const other = await pairDevice(ctx, admin, 'Tablette juge 2');
    const otherToken = (await deviceLogin(ctx, users.j2.username, PASSWORD, other.deviceSecret)).token;
    expect((await sync(otherToken, [sandaEvent(id, 'J1', 1)])).body.results[0]).toMatchObject({
      status: 'REJECTED',
      message: 'Identifiant de saisie déjà utilisé par un autre appareil.',
    });

    // Un compte sans siège dans le jury : refusé (droits contrôlés comme en direct).
    const outsiderToken = (await deviceLogin(ctx, users.norole.username, PASSWORD, other.deviceSecret)).token;
    expect((await sync(outsiderToken, [sandaEvent(randomUUID(), 'J1', 1)])).body.results[0].status).toBe('REJECTED');

    // Session web (sans appareil) : pas de synchronisation.
    expect((await users.j1.agent.post('/api/sync/events').set(CSRF).send({ events: [sandaEvent(randomUUID(), 'J1', 1)] })).status).toBe(403);

    const journal = await ctx.prisma.syncEvent.findMany({ where: { deviceId: tablet.deviceId }, orderBy: { receivedAt: 'asc' } });
    expect(journal.map((j) => j.status)).toEqual(['APPLIED', 'CONFLICT']);
  });

  it('un appareil simulé (file SQLite de l’application) traverse coupures et réponses perdues sans perte ni doublon', async () => {
    const tablet = await pairDevice(ctx, admin, 'Tablette juge 3');
    const session = await deviceLogin(ctx, users.j3.username, PASSWORD, tablet.deviceSecret);
    const health = (await request(ctx.app.getHttpServer()).get('/api/system/health').expect(200)).body as { serverId: string };
    const db = openNodeSqlite();
    const outbox = new Outbox(db, { newId: randomUUID });
    await outbox.init();

    // Réseau simulé : la requête peut ne jamais partir, ou partir et perdre sa réponse.
    const faults: Array<'drop-request' | 'drop-response'> = [];
    const realFetch = globalThis.fetch as unknown as FetchLike;
    const flakyFetch: FetchLike = async (input, init) => {
      const fault = faults.shift();
      if (fault === 'drop-request') throw new TypeError('Network request failed');
      const response = await realFetch(input, init);
      if (fault === 'drop-response') {
        await response.text();
        throw new TypeError('Network request failed');
      }
      return response;
    };
    const context = {
      userId: users.j3.id,
      serverId: health.serverId,
      transport: createHttpTransport({ baseUrl: ctx.baseUrl, getToken: () => session.token, fetch: flakyFetch }),
    };
    const enqueueHit = () =>
      outbox.enqueue({
        event: { kind: 'sanda.event', competitionId, matchId: poolMatch.id, payload: { type: 'J1', corner: 'BLUE', roundNumber: 1 } },
        serverId: health.serverId,
        userId: users.j3.id,
        userName: users.j3.username,
        summary: 'J1 — bleu',
      });

    const ids: string[] = [];
    for (let i = 0; i < 3; i += 1) ids.push((await enqueueHit()).clientEventId);
    faults.push('drop-request');
    expect(await flushOutbox(outbox, context)).toMatchObject({ state: 'offline' });
    expect(await ctx.prisma.scoreEvent.count({ where: { clientEventId: { in: ids } } })).toBe(0);
    expect((await outbox.counts(users.j3.id)).pending).toBe(3);

    for (let i = 0; i < 2; i += 1) ids.push((await enqueueHit()).clientEventId);
    faults.push('drop-response');
    expect(await flushOutbox(outbox, context)).toMatchObject({ state: 'offline' });
    // Le serveur a tout enregistré, mais l'appareil ne le sait pas : tout reste en file.
    expect(await ctx.prisma.scoreEvent.count({ where: { clientEventId: { in: ids } } })).toBe(5);
    expect((await outbox.counts(users.j3.id)).pending).toBe(5);

    ids.push((await enqueueHit()).clientEventId);
    const report = await flushOutbox(outbox, context, { batchSize: 4 });
    expect(report).toMatchObject({ state: 'done', sent: 6, applied: 1, duplicates: 5, conflicts: 0, rejected: 0 });
    expect(await outbox.counts(users.j3.id)).toMatchObject({ pending: 0, confirmed: 6, needsAttention: 0 });

    const stored = await ctx.prisma.scoreEvent.findMany({ where: { clientEventId: { in: ids } } });
    expect(stored).toHaveLength(6);
    expect(new Set(stored.map((s) => s.deviceId))).toEqual(new Set([tablet.deviceId]));
    expect(new Set(stored.map((s) => s.clientEventId))).toEqual(new Set(ids));
    db.close();
  });

  it('termine le round à l’heure exacte, côté serveur, sans action de la table', async () => {
    await clock(users.table.agent, poolMatch.id, { action: 'PAUSE' }).expect(201);
    await clock(users.table.agent, poolMatch.id, { action: 'ADJUST', elapsedMs: 59_700 }).expect(201);
    await clock(users.table.agent, poolMatch.id, { action: 'RESUME' }).expect(201);
    await sleep(900);
    const after = await state(poolMatch.id);
    expect(after.clock).toMatchObject({ phase: 'REST', completedRounds: 1 });
    const end = after.clockEvents.find((c) => c.action === 'END_ROUND')!;
    expect(end).toMatchObject({ userName: null, elapsedMs: 60_000 });
    // Le repos (5 s) se termine aussi tout seul.
    await sleep(5_300);
    expect((await state(poolMatch.id)).clock).toMatchObject({ phase: 'READY', round: 2 });
  });

  it('refuse une saisie restée hors connexion pendant la fin du round', async () => {
    // Le round 1 est terminé (repos écoulé) : la saisie du round 1 arrive trop tard.
    const late = await sync(syncToken, [sandaEvent(randomUUID(), 'J2', 1)]);
    expect(late.body.results[0]).toMatchObject({ status: 'CONFLICT', message: 'Saisie arrivée après la fin du round 1 : elle n’est pas comptée.' });
  });

  it('après un redémarrage du serveur, met en pause le chronomètre qui tournait et le signale', async () => {
    await clock(users.table.agent, poolMatch.id, { action: 'START' }).expect(201);
    await ctx.close();
    ctx = await startTestApp();
    admin = await loginAdmin(ctx);
    const recovered = await state(poolMatch.id);
    expect(recovered.clock).toMatchObject({ phase: 'PAUSED', recovered: true, pauseReason: 'Redémarrage du serveur' });
    expect(recovered.clockEvents.at(-1)!.action).toBe('RECOVERED');
  });
});
