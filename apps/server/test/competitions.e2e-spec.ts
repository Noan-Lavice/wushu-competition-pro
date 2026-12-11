import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { agent, CSRF, createUser, login, loginAdmin, startTestApp, type TestContext, uniqueName } from './helpers.js';
import { createCompetitionViaApi, createValidatedRuleVersion, TEST_SANDA_CONFIG, TEST_TAOLU_CONFIG } from './phase2-helpers.js';

describe('Règlements, compétitions et aires', () => {
  let ctx: TestContext;
  let admin: ReturnType<typeof agent>;
  let taoluVersion: string;

  beforeAll(async () => {
    ctx = await startTestApp();
    admin = await loginAdmin(ctx);
    taoluVersion = await createValidatedRuleVersion(admin, 'TAOLU', TEST_TAOLU_CONFIG);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("bloque la validation d'un règlement tant que des points restent à valider", async () => {
    const ruleSet = await admin
      .post('/api/rule-sets')
      .set(CSRF)
      .send({ code: uniqueName('PENDING').toUpperCase(), name: 'Règlement en cours', discipline: 'TAOLU', scope: 'FEDERAL' });
    expect(ruleSet.status).toBe(201);
    const draft = await admin
      .post(`/api/rule-sets/${ruleSet.body.id}/versions`)
      .set(CSRF)
      .send({
        version: '2027',
        sourceTitle: 'Texte de test',
        config: { ...TEST_TAOLU_CONFIG, pendingValidation: [{ key: 'age', question: 'Mode de calcul de l’âge à confirmer' }] },
      });
    expect(draft.status).toBe(201);
    expect(draft.body.status).toBe('DRAFT');
    expect(draft.body.validationBlockers).toEqual(['Point à valider : Mode de calcul de l’âge à confirmer']);

    const refused = await admin.post(`/api/rule-versions/${draft.body.id}/validate`).set(CSRF).send({});
    expect(refused.status).toBe(409);

    const fixed = await admin.patch(`/api/rule-versions/${draft.body.id}`).set(CSRF).send({ config: TEST_TAOLU_CONFIG });
    expect(fixed.status).toBe(200);
    const validated = await admin.post(`/api/rule-versions/${draft.body.id}/validate`).set(CSRF).send({});
    expect(validated.status).toBe(200);
    expect(validated.body.status).toBe('VALIDATED');
    expect(validated.body.checksum).toMatch(/^[0-9a-f]{64}$/);

    // Une version validée ne se modifie plus ; on en crée une nouvelle par copie.
    const locked = await admin.patch(`/api/rule-versions/${draft.body.id}`).set(CSRF).send({ notes: 'modif' });
    expect(locked.status).toBe(409);
    const copy = await admin.post(`/api/rule-versions/${draft.body.id}/copy`).set(CSRF).send({ version: '2027-b' });
    expect(copy.status).toBe(201);
    expect(copy.body.status).toBe('DRAFT');
  });

  it('exige les règles de pesée pour valider un règlement Sanda', async () => {
    const ruleSet = await admin
      .post('/api/rule-sets')
      .set(CSRF)
      .send({ code: uniqueName('SANDA').toUpperCase(), name: 'Sanda sans pesée', discipline: 'SANDA', scope: 'COMPETITION' });
    const { weighIn: _omitted, ...withoutWeighIn } = TEST_SANDA_CONFIG;
    const draft = await admin
      .post(`/api/rule-sets/${ruleSet.body.id}/versions`)
      .set(CSRF)
      .send({ version: '1', sourceTitle: 'Texte de test', config: withoutWeighIn });
    expect(draft.status).toBe(201);
    const refused = await admin.post(`/api/rule-versions/${draft.body.id}/validate`).set(CSRF).send({});
    expect(refused.status).toBe(409);
    expect(refused.body.message).toContain('pesée');
  });

  it("refuse un règlement brouillon ou d'une autre discipline pour une compétition", async () => {
    const draftSet = await admin
      .post('/api/rule-sets')
      .set(CSRF)
      .send({ code: uniqueName('DRAFT').toUpperCase(), name: 'Brouillon', discipline: 'TAOLU', scope: 'COMPETITION' });
    const draft = await admin
      .post(`/api/rule-sets/${draftSet.body.id}/versions`)
      .set(CSRF)
      .send({ version: '1', sourceTitle: 'Texte', config: TEST_TAOLU_CONFIG });
    const base = {
      name: 'Compétition refusée',
      organizerName: 'Test',
      country: 'FRA',
      city: 'Lyon',
      startDate: '2027-03-06',
      endDate: '2027-03-07',
      ageReferenceDate: '2027-03-06',
    };
    const withDraft = await admin.post('/api/competitions').set(CSRF).send({ ...base, disciplines: ['TAOLU'], taoluRuleVersionId: draft.body.id });
    expect(withDraft.status).toBe(400);
    const wrongDiscipline = await admin
      .post('/api/competitions')
      .set(CSRF)
      .send({ ...base, disciplines: ['SANDA'], sandaRuleVersionId: taoluVersion });
    expect(wrongDiscipline.status).toBe(400);
  });

  it("n'ouvre les inscriptions qu'avec un règlement validé et des catégories", async () => {
    const competition = await createCompetitionViaApi(admin);
    const detail = await admin.get(`/api/competitions/${competition.id}`);
    expect(detail.body.openingBlockers).toEqual(expect.arrayContaining([expect.stringContaining('règlement Taolu'), expect.stringContaining('catégorie Taolu')]));

    const refused = await admin.post(`/api/competitions/${competition.id}/status`).set(CSRF).send({ status: 'REGISTRATION_OPEN' });
    expect(refused.status).toBe(409);

    await admin.patch(`/api/competitions/${competition.id}`).set(CSRF).send({ taoluRuleVersionId: taoluVersion }).expect(200);
    const imported = await admin.post(`/api/competitions/${competition.id}/categories/import-from-rules`).set(CSRF).send({ discipline: 'TAOLU' });
    expect(imported.status).toBe(200);
    expect(imported.body.ageCreated).toBe(2);
    const ages = await admin.get(`/api/competitions/${competition.id}/age-categories`);
    await admin
      .post(`/api/competitions/${competition.id}/categories`)
      .set(CSRF)
      .send({ discipline: 'TAOLU', code: 'CQ-12', name: 'Changquan 10-12', sex: 'MIXED', ageCategoryId: ages.body[0].id, taoluEvent: 'Changquan' })
      .expect(201);

    const opened = await admin.post(`/api/competitions/${competition.id}/status`).set(CSRF).send({ status: 'REGISTRATION_OPEN' });
    expect(opened.status).toBe(200);
    expect(opened.body.status).toBe('REGISTRATION_OPEN');
    expect(opened.body.allowedTransitions).toEqual(['PREPARATION', 'REGISTRATION_CLOSED']);

    const skip = await admin.post(`/api/competitions/${competition.id}/status`).set(CSRF).send({ status: 'FINISHED' });
    expect(skip.status).toBe(409);
  });

  it('réserve la clôture et l’archivage, puis rend la compétition non modifiable', async () => {
    const competition = await createCompetitionViaApi(admin, { taoluRuleVersionId: taoluVersion });
    // Directeur de compétition : peut piloter, pas clôturer.
    const username = uniqueName('directeur');
    const directorId = await createUser(admin, username);
    await admin.post(`/api/users/${directorId}/roles`).set(CSRF).send({ roleCode: 'COMPETITION_DIRECTOR', competitionId: competition.id }).expect(201);
    const { agent: director } = await login(ctx, username, 'Officiel2026Wushu');

    await ctx.prisma.competition.update({ where: { id: competition.id }, data: { status: 'IN_PROGRESS' } });
    const forbidden = await director.post(`/api/competitions/${competition.id}/status`).set(CSRF).send({ status: 'FINISHED' });
    expect(forbidden.status).toBe(403);

    await admin.post(`/api/competitions/${competition.id}/status`).set(CSRF).send({ status: 'FINISHED' }).expect(200);
    const edit = await admin.patch(`/api/competitions/${competition.id}`).set(CSRF).send({ city: 'Paris' });
    expect(edit.status).toBe(409);
    const archived = await admin.post(`/api/competitions/${competition.id}/status`).set(CSRF).send({ status: 'ARCHIVED' });
    expect(archived.status).toBe(200);
    expect(archived.body.archivedAt).not.toBeNull();
    expect(archived.body.allowedTransitions).toEqual([]);

    // Même directement en base, une compétition archivée ne change plus.
    await expect(ctx.prisma.competition.update({ where: { id: competition.id }, data: { city: 'Paris' } })).rejects.toThrow();
    await expect(ctx.prisma.arena.create({ data: { competitionId: competition.id, number: 9, name: 'Aire 9' } })).rejects.toThrow();

    const list = await admin.get('/api/competitions');
    expect(list.body.items.map((c: { id: string }) => c.id)).not.toContain(competition.id);
    const withArchived = await admin.get('/api/competitions?includeArchived=true&pageSize=200');
    expect(withArchived.body.items.map((c: { id: string }) => c.id)).toContain(competition.id);
  });

  it('duplique la structure sans les inscriptions', async () => {
    const source = await createCompetitionViaApi(admin, { taoluRuleVersionId: taoluVersion });
    await admin.post(`/api/competitions/${source.id}/arenas`).set(CSRF).send({ number: 1, name: 'Aire A' }).expect(201);
    await admin.post(`/api/competitions/${source.id}/categories/import-from-rules`).set(CSRF).send({ discipline: 'TAOLU' }).expect(200);

    const copy = await admin
      .post(`/api/competitions/${source.id}/duplicate`)
      .set(CSRF)
      .send({ name: 'Édition suivante', startDate: '2028-03-04', endDate: '2028-03-05', ageReferenceDate: '2028-03-04' });
    expect(copy.status).toBe(201);
    expect(copy.body).toMatchObject({ name: 'Édition suivante', status: 'PREPARATION', duplicatedFromId: source.id });
    expect(copy.body.counts).toMatchObject({ arenas: 1, registrations: 0 });
    const ages = await admin.get(`/api/competitions/${copy.body.id}/age-categories`);
    expect(ages.body).toHaveLength(2);
  });

  it('gère les aires et protège une aire utilisée', async () => {
    const competition = await createCompetitionViaApi(admin);
    const arena = await admin.post(`/api/competitions/${competition.id}/arenas`).set(CSRF).send({ number: 1, name: 'Aire 1', color: '#c00000' });
    expect(arena.status).toBe(201);
    const duplicate = await admin.post(`/api/competitions/${competition.id}/arenas`).set(CSRF).send({ number: 1, name: 'Bis' });
    expect(duplicate.status).toBe(409);

    const judgeId = await createUser(admin, uniqueName('juge'));
    await admin
      .post(`/api/users/${judgeId}/roles`)
      .set(CSRF)
      .send({ roleCode: 'TAOLU_JUDGE', competitionId: competition.id, arenaId: arena.body.id })
      .expect(201);
    const removal = await admin.delete(`/api/competitions/${competition.id}/arenas/${arena.body.id}`).set(CSRF);
    expect(removal.status).toBe(409);
  });

  it("limite un organisateur de compétition à sa compétition", async () => {
    const mine = await createCompetitionViaApi(admin);
    const other = await createCompetitionViaApi(admin);
    const username = uniqueName('orga');
    const userId = await createUser(admin, username);
    await admin.post(`/api/users/${userId}/roles`).set(CSRF).send({ roleCode: 'ORGANIZER', competitionId: mine.id }).expect(201);
    const { agent: organizer } = await login(ctx, username, 'Officiel2026Wushu');

    const list = await organizer.get('/api/competitions?pageSize=200');
    expect(list.status).toBe(200);
    expect(list.body.items.map((c: { id: string }) => c.id)).toEqual([mine.id]);
    expect((await organizer.get(`/api/competitions/${other.id}`)).status).toBe(403);
    expect((await organizer.post(`/api/competitions/${other.id}/arenas`).set(CSRF).send({ number: 1, name: 'X' })).status).toBe(403);
    // Créer une compétition exige la permission globale.
    const create = await organizer
      .post('/api/competitions')
      .set(CSRF)
      .send({ name: 'Interdite', organizerName: 'X', country: 'FRA', city: 'X', startDate: '2027-01-01', endDate: '2027-01-01', ageReferenceDate: '2027-01-01', disciplines: ['TAOLU'] });
    expect(create.status).toBe(403);
    // Lire les règlements est permis, les modifier non.
    expect((await organizer.get('/api/rule-sets')).status).toBe(200);
    expect((await organizer.post('/api/rule-sets').set(CSRF).send({ code: 'NOPE', name: 'Non', discipline: 'TAOLU', scope: 'COMPETITION' })).status).toBe(403);
  });
});
