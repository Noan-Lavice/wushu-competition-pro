import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { agent, CSRF, createUser, login, loginAdmin, startTestApp, type TestContext, uniqueName } from './helpers.js';
import {
  createAthlete,
  createCompetitionViaApi,
  createValidatedRuleVersion,
  TEST_SANDA_CONFIG,
  TEST_TAOLU_CONFIG,
} from './phase2-helpers.js';

describe('Athlètes, inscriptions, pesées et import', () => {
  let ctx: TestContext;
  let admin: ReturnType<typeof agent>;
  let competitionId: string;
  let taoluCategories: Record<string, string>;
  let sandaCategories: Record<string, string>;
  let officer: ReturnType<typeof agent>;
  let clubId: string;

  beforeAll(async () => {
    ctx = await startTestApp();
    admin = await loginAdmin(ctx);
    const taolu = await createValidatedRuleVersion(admin, 'TAOLU', TEST_TAOLU_CONFIG);
    const sanda = await createValidatedRuleVersion(admin, 'SANDA', TEST_SANDA_CONFIG);
    const competition = await createCompetitionViaApi(admin, {
      disciplines: ['TAOLU', 'SANDA'],
      taoluRuleVersionId: taolu,
      sandaRuleVersionId: sanda,
      ageReferenceDate: '2027-03-06',
    });
    competitionId = competition.id;
    const base = `/api/competitions/${competitionId}`;
    await admin.post(`${base}/categories/import-from-rules`).set(CSRF).send({ discipline: 'TAOLU' }).expect(200);
    await admin.post(`${base}/categories/import-from-rules`).set(CSRF).send({ discipline: 'SANDA' }).expect(200);
    const ages = (await admin.get(`${base}/age-categories`)).body as { id: string; code: string }[];
    const ageId = (code: string) => ages.find((a) => a.code === code)!.id;
    for (const [code, age] of [
      ['CQ-12', 'A12'],
      ['CQ-17', 'A18'],
    ] as const) {
      await admin
        .post(`${base}/categories`)
        .set(CSRF)
        .send({ discipline: 'TAOLU', code, name: `Changquan ${code}`, sex: 'MIXED', ageCategoryId: ageId(age), taoluEvent: 'Changquan' })
        .expect(201);
    }
    const weights = (await admin.get(`${base}/weight-categories`)).body as { id: string }[];
    const generated = await admin.post(`${base}/categories/generate-sanda`).set(CSRF).send({ weightCategoryIds: weights.map((w) => w.id) });
    expect(generated.body.created).toBe(2);

    const categories = (await admin.get(`${base}/categories`)).body as { id: string; code: string; discipline: string }[];
    taoluCategories = Object.fromEntries(categories.filter((c) => c.discipline === 'TAOLU').map((c) => [c.code, c.id]));
    sandaCategories = Object.fromEntries(categories.filter((c) => c.discipline === 'SANDA').map((c) => [c.code, c.id]));
    expect(Object.keys(sandaCategories)).toEqual(['S_SEN_M_M56', 'S_SEN_M_M60']);

    const club = await admin.post('/api/clubs').set(CSRF).send({ name: uniqueName('Club Wushu ') });
    clubId = club.body.id;

    const username = uniqueName('pesee');
    const officerId = await createUser(admin, username);
    await admin.post(`/api/users/${officerId}/roles`).set(CSRF).send({ roleCode: 'WEIGHIN_OFFICER', competitionId }).expect(201);
    ({ agent: officer } = await login(ctx, username, 'Officiel2026Wushu'));
  });

  afterAll(async () => {
    await ctx.close();
  });

  const url = (path: string) => `/api/competitions/${competitionId}${path}`;

  it('détecte un athlète en double', async () => {
    const data = { firstName: 'Mei', lastName: uniqueName('Zhang'), birthDate: '2015-05-10', sex: 'FEMALE', clubId };
    await createAthlete(admin, data);
    const again = await admin.post('/api/athletes').set(CSRF).send({ ...data, firstName: 'MEI' });
    expect(again.status).toBe(409);
    expect(again.body.message).toContain('existe déjà');
  });

  it("contrôle l'âge et le sexe, attribue les dossards et garde le même dossard par athlète", async () => {
    // 2027-03-06 : né le 2015-03-07 → 11 ans (âge exact, veille de l'anniversaire)
    const a = await createAthlete(admin, { firstName: 'Li', lastName: uniqueName('Wang'), birthDate: '2015-03-07', sex: 'MALE', clubId });
    const b = await createAthlete(admin, { firstName: 'Lin', lastName: uniqueName('Chen'), birthDate: '2016-01-02', sex: 'FEMALE', clubId });

    const first = await admin.post(url('/registrations')).set(CSRF).send({ athleteId: a, categoryId: taoluCategories['CQ-12'] });
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body).toMatchObject({ ageAtReference: 11, status: 'PENDING', weighInStatus: 'NOT_REQUIRED' });
    const second = await admin.post(url('/registrations')).set(CSRF).send({ athleteId: b, categoryId: taoluCategories['CQ-12'] });
    expect(second.status).toBe(201);
    expect(Number(second.body.bibNumber)).toBe(Number(first.body.bibNumber) + 1);

    const tooYoung = await admin.post(url('/registrations')).set(CSRF).send({ athleteId: a, categoryId: taoluCategories['CQ-17'] });
    expect(tooYoung.status).toBe(409);
    expect(tooYoung.body.message).toContain('Âge 11 ans hors de la catégorie');

    const duplicate = await admin.post(url('/registrations')).set(CSRF).send({ athleteId: a, categoryId: taoluCategories['CQ-12'] });
    expect(duplicate.status).toBe(409);

    // Adulte inscrit en Taolu puis en Sanda : même dossard.
    const adult = await createAthlete(admin, { firstName: 'Bo', lastName: uniqueName('Liu'), birthDate: '1999-12-31', sex: 'MALE', clubId });
    const woman = await createAthlete(admin, { firstName: 'Yu', lastName: uniqueName('Xu'), birthDate: '1999-06-01', sex: 'FEMALE', clubId });
    const sandaWrongSex = await admin.post(url('/registrations')).set(CSRF).send({ athleteId: woman, categoryId: sandaCategories['S_SEN_M_M60'] });
    expect(sandaWrongSex.status).toBe(409);
    expect(sandaWrongSex.body.message).toContain('sexe');
    const sanda = await admin
      .post(url('/registrations'))
      .set(CSRF)
      .send({ athleteId: adult, categoryId: sandaCategories['S_SEN_M_M60'], declaredWeightKg: '61' });
    expect(sanda.status).toBe(201);
    // Âge en année civile : 2027 - 1999 = 28
    expect(sanda.body).toMatchObject({ ageAtReference: 28, weighInStatus: 'PENDING' });
    expect(sanda.body.warnings[0]).toContain('Poids déclaré 61 kg hors de la catégorie');
  });

  it('protège les données personnelles et refuse une correction qui invaliderait une inscription', async () => {
    const id = await createAthlete(admin, { firstName: 'Hua', lastName: uniqueName('Sun'), birthDate: '2016-02-01', sex: 'FEMALE', licenseNumber: uniqueName('LIC') });
    await admin.post(url('/registrations')).set(CSRF).send({ athleteId: id, categoryId: taoluCategories['CQ-12'] }).expect(201);

    const asAdmin = await admin.get(`/api/athletes/${id}`);
    expect(asAdmin.body).toMatchObject({ birthDate: '2016-02-01', personalDataVisible: true });
    const asOfficer = await officer.get(`/api/athletes/${id}`);
    expect(asOfficer.status).toBe(200);
    expect(asOfficer.body).toMatchObject({ birthDate: null, birthYear: 2016, licenseNumber: null, personalDataVisible: false });

    // Né en 2020, l'athlète aurait 7 ans : hors de la catégorie 10-12 ans.
    const correction = await admin.patch(`/api/athletes/${id}`).set(CSRF).send({ birthDate: '2020-02-01' });
    expect(correction.status).toBe(409);
    expect(correction.body.message).toContain('deviendrait invalide');
  });

  it('valide les inscriptions selon les permissions', async () => {
    const id = await createAthlete(admin, { firstName: 'Jun', lastName: uniqueName('Gao'), birthDate: '2013-08-08', sex: 'MALE' });
    const registration = await admin.post(url('/registrations')).set(CSRF).send({ athleteId: id, categoryId: taoluCategories['CQ-17'] });
    expect((await officer.post(url(`/registrations/${registration.body.id}/validate`)).set(CSRF).send({})).status).toBe(403);
    const validated = await admin.post(url(`/registrations/${registration.body.id}/validate`)).set(CSRF).send({});
    expect(validated.status).toBe(200);
    expect(validated.body.status).toBe('VALIDATED');
    expect(validated.body.validatedByName).toBe('Administrateur');
    const cancelled = await admin.post(url(`/registrations/${registration.body.id}/cancel`)).set(CSRF).send({ reason: 'Forfait' });
    expect(cancelled.body.status).toBe('CANCELLED');
    const reset = await admin.post(url(`/registrations/${registration.body.id}/reset`)).set(CSRF).send({});
    expect(reset.body.status).toBe('PENDING');
  });

  it('enregistre les pesées, exige une autorisation pour repeser, rejuge après changement de catégorie', async () => {
    const athlete = await createAthlete(admin, { firstName: 'Kai', lastName: uniqueName('Ma'), birthDate: '2000-04-04', sex: 'MALE' });
    const registration = await admin.post(url('/registrations')).set(CSRF).send({ athleteId: athlete, categoryId: sandaCategories['S_SEN_M_M56'] });
    expect(registration.status).toBe(201);

    // Taolu : pas de pesée.
    const taoluOnly = await admin.get(url('/registrations?discipline=TAOLU&pageSize=1'));
    const refused = await officer.post(url('/weigh-ins')).set(CSRF).send({ registrationId: taoluOnly.body.items[0].id, measuredWeightKg: '40' });
    expect(refused.status).toBe(409);

    // 57,3 kg : trop lourd pour -56 kg (borne max incluse, tolérance 0).
    const first = await officer.post(url('/weigh-ins')).set(CSRF).send({ registrationId: registration.body.id, measuredWeightKg: '57,3' });
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body.weighInStatus).toBe('FAILED');
    expect(first.body.lastWeighIn).toMatchObject({ attemptNumber: 1, result: 'NON_COMPLIANT', measuredWeightKg: '57.3' });
    expect(first.body.lastWeighIn.detail).toContain('Trop lourd');

    const again = await officer.post(url('/weigh-ins')).set(CSRF).send({ registrationId: registration.body.id, measuredWeightKg: '56' });
    expect(again.status).toBe(403);

    // Changement de catégorie : la dernière pesée est rejugée pour -60 kg.
    const moved = await admin.patch(url(`/registrations/${registration.body.id}`)).set(CSRF).send({ categoryId: sandaCategories['S_SEN_M_M60'] });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    expect(moved.body.weighInStatus).toBe('PASSED');

    // Repesée autorisée par l'administrateur.
    const reweigh = await admin.post(url('/weigh-ins')).set(CSRF).send({ registrationId: registration.body.id, measuredWeightKg: '58' });
    expect(reweigh.status).toBe(201);
    expect(reweigh.body.lastWeighIn).toMatchObject({ attemptNumber: 2, result: 'COMPLIANT', reweighAuthorizedByName: 'Administrateur' });

    // Une pesée officielle ne se modifie pas, même en base.
    const weighIn = await ctx.prisma.weighIn.findFirst({ where: { registrationId: registration.body.id, attemptNumber: 1 } });
    await expect(ctx.prisma.weighIn.update({ where: { id: weighIn!.id }, data: { measuredWeightKg: '55' } })).rejects.toThrow();

    const history = await officer.get(url(`/weigh-ins?registrationId=${registration.body.id}`));
    expect(history.body.items.map((w: { attemptNumber: number }) => w.attemptNumber)).toEqual([2, 1]);
  });

  it("contrôle un import puis l'enregistre en une fois", async () => {
    const clubName = uniqueName('Nouveau club ');
    const lastName = uniqueName('Import');
    const rows = [
      { lastName, firstName: 'Un', birthDate: '01/02/2015', sex: 'F', club: clubName, categoryCode: 'cq-12' },
      { lastName, firstName: 'Deux', birthDate: '2015-13-01', sex: 'M', club: clubName, categoryCode: 'CQ-12' },
      { lastName, firstName: 'Trois', birthDate: '03/03/2015', sex: 'X', categoryCode: 'INCONNUE' },
      { lastName, firstName: 'Quatre', birthDate: '04/04/2005', sex: 'M', categoryCode: 'CQ-12' },
    ];
    const dry = await admin.post(url('/imports/registrations')).set(CSRF).send({ rows, dryRun: true });
    expect(dry.status, JSON.stringify(dry.body)).toBe(200);
    expect(dry.body.totals).toMatchObject({ rows: 4, ok: 1, errors: 3, registrations: 0 });
    expect(dry.body.rows[0]).toMatchObject({ status: 'OK', athlete: 'NEW', club: 'NEW' });
    expect(dry.body.rows[1].errors[0]).toContain('Date de naissance illisible');
    expect(dry.body.rows[2].errors).toEqual(expect.arrayContaining([expect.stringContaining('Sexe illisible')]));
    expect(dry.body.rows[3].errors[0]).toContain('hors de la catégorie');

    // Sans « ignorer les lignes en erreur », rien n'est enregistré.
    const strict = await admin.post(url('/imports/registrations')).set(CSRF).send({ rows, dryRun: false });
    expect(strict.body.committed).toBe(false);
    expect(await ctx.prisma.athlete.count({ where: { lastName } })).toBe(0);

    const committed = await admin.post(url('/imports/registrations')).set(CSRF).send({ rows: [rows[0]], dryRun: false });
    expect(committed.body).toMatchObject({ committed: true, totals: { registrations: 1, newAthletes: 1, newClubs: 1 } });
    const registered = await admin.get(url(`/registrations?search=${encodeURIComponent(lastName)}`));
    expect(registered.body.items[0]).toMatchObject({ categoryCode: 'CQ-12', clubName, ageAtReference: 12 });
    expect(registered.body.items[0].bibNumber).toMatch(/^\d+$/);

    // Réimporter la même ligne : l'athlète est reconnu et déjà inscrit.
    const again = await admin.post(url('/imports/registrations')).set(CSRF).send({ rows: [rows[0]], dryRun: true });
    expect(again.body.rows[0]).toMatchObject({ status: 'ERROR', athlete: 'EXISTING', club: 'EXISTING' });
    expect(again.body.rows[0].errors).toContain('Déjà inscrit dans cette catégorie');

    // L'agent de pesée n'a pas le droit d'importer.
    expect((await officer.post(url('/imports/registrations')).set(CSRF).send({ rows, dryRun: true })).status).toBe(403);
  });

  it("anonymise un athlète sans laisser ses données dans le journal d'audit", async () => {
    const licence = uniqueName('LICANON');
    const id = await createAthlete(admin, { firstName: 'Secret', lastName: uniqueName('Personne'), birthDate: '2011-11-11', sex: 'MALE', licenseNumber: licence });
    await admin.patch(`/api/athletes/${id}`).set(CSRF).send({ notes: 'Note privée' }).expect(200);
    const anonymized = await admin.post(`/api/athletes/${id}/anonymize`).set(CSRF).send({});
    expect(anonymized.status).toBe(200);
    expect(anonymized.body).toMatchObject({ firstName: 'Athlète', birthDate: '2011-01-01', licenseNumber: null, notes: null, anonymized: true });
    expect((await admin.patch(`/api/athletes/${id}`).set(CSRF).send({ level: 'X' })).status).toBe(409);

    const logs = await ctx.prisma.auditLog.findMany({ where: { entityId: id }, orderBy: { id: 'asc' } });
    expect(logs.map((l) => l.action)).toEqual(['athlete.create', 'athlete.update', 'athlete.anonymize']);
    const serialized = JSON.stringify(logs, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
    expect(serialized).not.toContain('Secret');
    expect(serialized).not.toContain(licence);
    expect(serialized).not.toContain('2011-11-11');
    expect(serialized).not.toContain('Note privée');
  });

  it("ne transmet les coordonnées d'un club qu'aux gestionnaires des clubs", async () => {
    await admin
      .patch(`/api/clubs/${clubId}`)
      .set(CSRF)
      .send({ contactName: 'Responsable Club', contactEmail: 'contact@club.test', contactPhone: '0102030405' })
      .expect(200);
    const asAdmin = (await admin.get('/api/clubs').query({ pageSize: 200 }).expect(200)).body.items as { id: string; contactEmail: string | null }[];
    expect(asAdmin.find((c) => c.id === clubId)?.contactEmail).toBe('contact@club.test');
    // Le responsable de pesée lit les clubs (clubs.read) sans pouvoir les gérer.
    const asOfficer = (await officer.get('/api/clubs').query({ pageSize: 200 }).expect(200)).body.items as {
      id: string;
      contactName: string | null;
      contactEmail: string | null;
      contactPhone: string | null;
    }[];
    const seen = asOfficer.find((c) => c.id === clubId);
    expect(seen).toBeDefined();
    expect([seen?.contactName, seen?.contactEmail, seen?.contactPhone]).toEqual([null, null, null]);
  });

  it('efface un champ facultatif vidé dans un formulaire de modification', async () => {
    const id = await createAthlete(admin, {
      firstName: 'Lin',
      lastName: uniqueName('Wang'),
      birthDate: '2012-01-15',
      sex: 'FEMALE',
      licenseNumber: uniqueName('LIC'),
      level: 'Débutant',
    });
    const cleared = await admin.patch(`/api/athletes/${id}`).set(CSRF).send({ licenseNumber: '', level: '' }).expect(200);
    expect(cleared.body.licenseNumber).toBeNull();
    expect(cleared.body.level).toBeNull();
    // Un champ absent du corps reste inchangé.
    const untouched = await admin.patch(`/api/athletes/${id}`).set(CSRF).send({ firstName: 'Lina' }).expect(200);
    expect(untouched.body.firstName).toBe('Lina');
    expect(untouched.body.birthDate).toBe('2012-01-15');
  });

  it('refuse les nouvelles inscriptions une fois les inscriptions fermées', async () => {
    await ctx.prisma.competition.update({ where: { id: competitionId }, data: { status: 'REGISTRATION_CLOSED' } });
    const athlete = await createAthlete(admin, { firstName: 'Tard', lastName: uniqueName('Retard'), birthDate: '2014-06-06', sex: 'MALE' });
    const late = await admin.post(url('/registrations')).set(CSRF).send({ athleteId: athlete, categoryId: taoluCategories['CQ-12'] });
    expect(late.status).toBe(409);
    expect(late.body.message).toContain('fermées');
    await ctx.prisma.competition.update({ where: { id: competitionId }, data: { status: 'PREPARATION' } });
  });
});
