import { type APIRequestContext, type Browser, type BrowserContext, expect, type Page, test } from '@playwright/test';

/**
 * Parcours réels de la phase 4 dans un navigateur : saisie d'un règlement de
 * notation Taolu, ordre de passage tiré au sort, programme, jury par groupe,
 * puis un passage noté sur plusieurs appareils en même temps (table,
 * juge-arbitre, trois juges sur leur pupitre, direction de compétition), et
 * enfin la publication du classement et son impression.
 *
 * Les valeurs du règlement sont des valeurs de TEST, pas des règles officielles.
 */
test.describe.configure({ mode: 'serial' });

const ADMIN_PASSWORD = 'AdminDefinitif2026';
const RULE_SET = 'Règlement Taolu de test';
const COMPETITION = 'Open de test Taolu 2026';
const PASSWORD = 'OfficielTaolu2026';
const CSRF = { 'x-wcp-request': '1' };
const CATEGORY = 'T_A18_CQ';

type Official = 'table' | 'arbitre' | 'juge1' | 'juge2' | 'juge3';
const OFFICIALS: Record<Official, { displayName: string; role: string }> = {
  table: { displayName: 'Table Taolu', role: 'TABLE_SECRETARY' },
  arbitre: { displayName: 'Arbitre Taolu Test', role: 'CENTRAL_REFEREE' },
  juge1: { displayName: 'Juge Taolu Un', role: 'TAOLU_JUDGE' },
  juge2: { displayName: 'Juge Taolu Deux', role: 'TAOLU_JUDGE' },
  juge3: { displayName: 'Juge Taolu Trois', role: 'TAOLU_JUDGE' },
};
const ATHLETES = [
  { lastName: 'Moreau', firstName: 'Léa', sex: 'FEMALE', club: 0 },
  { lastName: 'Garnier', firstName: 'Tom', sex: 'MALE', club: 1 },
  { lastName: 'Roux', firstName: 'Inès', sex: 'FEMALE', club: 1 },
];

let ruleVersionId = '';
let competitionId = '';
let arenaId = '';
let categoryId = '';

async function json<T>(response: Awaited<ReturnType<APIRequestContext['get']>>): Promise<T> {
  expect(response.ok(), `${response.url()} → ${response.status()} ${await response.text()}`).toBeTruthy();
  return (await response.json()) as T;
}

async function login(page: Page, username: string, password: string) {
  await page.goto('/login/');
  await page.getByLabel('Identifiant').fill(username);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { name: /Bonjour/ })).toBeVisible();
}

async function loginApi(request: APIRequestContext, username = 'admin', password = ADMIN_PASSWORD) {
  await json(await request.post('/api/auth/login', { data: { username, password }, headers: CSRF }));
}

async function openTab(page: Page, tab: string) {
  await page.goto(`/competitions/fiche/?id=${competitionId}&onglet=${tab}`);
  await expect(page.getByRole('heading', { name: COMPETITION })).toBeVisible();
}

async function officialPage(browser: Browser, who: Official): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ locale: 'fr-FR' });
  const page = await context.newPage();
  await login(page, `taolu.${who}`, PASSWORD);
  return { context, page };
}

interface Performance {
  id: string;
  order: number;
  status: string;
  athlete: { athleteName: string };
}

const base = () => `/api/competitions/${competitionId}`;

async function performances(request: APIRequestContext): Promise<Performance[]> {
  return json<Performance[]>(await request.get(`${base()}/taolu/performances`, { params: { arenaId } }));
}

/** Tape une note sur le pavé du pupitre puis l'envoie. */
async function typeScore(page: Page, value: string) {
  for (const ch of value) await page.getByTestId('keypad').getByRole('button', { name: ch === ',' ? 'Virgule' : ch, exact: true }).click();
  await page.getByTestId('pad-submit').click();
}

test("l'administrateur saisit et valide un règlement de notation Taolu", async ({ page }) => {
  await login(page, 'admin', ADMIN_PASSWORD);
  await page.getByRole('link', { name: 'Règlements' }).click();
  await page.getByRole('button', { name: 'Nouveau règlement' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Code').fill('TEST-TAOLU');
  await dialog.getByLabel('Discipline').selectOption('TAOLU');
  await dialog.getByLabel('Nom', { exact: true }).fill(RULE_SET);
  await dialog.getByRole('button', { name: 'Créer' }).click();
  await expect(page.getByText(`Règlement « ${RULE_SET} » créé`)).toBeVisible();

  await page.getByTestId('rule-set-TEST-TAOLU').getByRole('button', { name: 'Version' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Numéro de version').fill('2026');
  await dialog.getByLabel('Titre du texte officiel').fill('Texte de test Taolu (valeurs fictives)');
  await dialog.getByLabel("Calcul de l'âge").selectOption('EXACT_DATE');
  await dialog.getByRole('button', { name: 'Créer la version' }).click();
  await expect(page.getByRole('heading', { name: `${RULE_SET} — version 2026` })).toBeVisible();
  await expect(page.getByText('Les règles de notation Taolu (jury, notes, calcul) doivent être renseignées')).toBeVisible();

  await page.getByRole('button', { name: "Ajouter une catégorie d'âge" }).click();
  await page.getByLabel('Code âge 1').fill('A18');
  await page.getByLabel('Nom âge 1').fill('13-17 ans');
  await page.getByLabel('Âge minimum 1').fill('13');
  await page.getByLabel('Âge maximum 1').fill('17');

  // Rien n'est pré-rempli : un groupe de juges vide est refusé, champ par champ.
  const rules = page.getByTestId('taolu-rules');
  await rules.getByLabel('Les règles de notation de ce texte sont renseignées').check();
  await rules.getByRole('button', { name: 'Ajouter un groupe de juges' }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Taolu — groupe de juges n°1 — nombre de juges : nombre requis')).toBeVisible();

  // Jury unique de 3 juges, note de 0 à 10, moyenne sans la note la plus haute ni la plus basse.
  await page.locator('#taolu-panel-0-code').fill('A');
  await page.locator('#taolu-panel-0-label').fill('Jury unique');
  await page.locator('#taolu-panel-0-judgesCount').fill('3');
  await page.locator('#taolu-panel-0-weight').fill('1');
  await page.locator('#taolu-panel-0-entry').selectOption('SCORE');
  await page.locator('#taolu-panel-0-minScore').fill('0');
  await page.locator('#taolu-panel-0-maxScore').fill('10');
  await page.locator('#taolu-panel-0-step').fill('0,01');
  await page.locator('#taolu-panel-0-aggregation').selectOption('AVERAGE');
  await page.locator('#taolu-panel-0-dropHighest').fill('1');
  await page.locator('#taolu-panel-0-dropLowest').fill('1');
  await page.locator('#taolu-panel-0-roundingDecimals').fill('2');
  await page.locator('#taolu-panel-0-roundingMode').selectOption('HALF_UP');
  await rules.getByLabel('Juge-arbitre obligatoire pour commencer un passage').selectOption('true');
  await rules.getByRole('button', { name: 'Ajouter une déduction du juge-arbitre' }).click();
  await page.locator('#taolu-head-0-code').fill('TEMPS');
  await page.locator('#taolu-head-0-label').fill('Temps');
  await page.locator('#taolu-head-0-value').fill('0,1');
  await page.locator('#taolu-finalDecimals').fill('2');
  await page.locator('#taolu-finalMode').selectOption('HALF_UP');
  await rules.getByRole('button', { name: 'Ajouter un critère' }).click();
  await rules.getByLabel('Critère de départage 1', { exact: true }).selectOption('EXCLUDED_AVERAGE_HIGHER');
  await rules.getByLabel('Critère de départage 1 — groupe').selectOption('A');
  await page.locator('#taolu-unresolved').selectOption('DECISION');

  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Version enregistrée')).toBeVisible();
  await page.getByRole('button', { name: 'Valider' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Valider la version' }).click();
  await expect(page.getByText('Version validée — non modifiable')).toBeVisible();
  await expect(page.locator('#taolu-panel-0-code')).toBeDisabled();
  ruleVersionId = new URL(page.url()).searchParams.get('id')!;
  expect(ruleVersionId).toBeTruthy();
});

test('ordre de passage tiré au sort, graine conservée', async ({ page, request }) => {
  // Préparation par l'API (déjà couverte par les tests de la phase 2) :
  // compétition Taolu, catégorie, aire, trois inscriptions validées, clôture, officiels.
  await loginApi(request);
  const competition = await json<{ id: string }>(
    await request.post('/api/competitions', {
      data: {
        name: COMPETITION,
        organizerName: 'Organisation de test',
        country: 'FRA',
        city: 'Lyon',
        startDate: '2027-03-06',
        endDate: '2027-03-07',
        ageReferenceDate: '2027-03-06',
        disciplines: ['TAOLU'],
        taoluRuleVersionId: ruleVersionId,
      },
      headers: CSRF,
    }),
  );
  competitionId = competition.id;
  await json(await request.post(`${base()}/categories/import-from-rules`, { data: { discipline: 'TAOLU' }, headers: CSRF }));
  const ages = await json<{ id: string; code: string }[]>(await request.get(`${base()}/age-categories`));
  categoryId = (
    await json<{ id: string }>(
      await request.post(`${base()}/categories`, {
        data: { discipline: 'TAOLU', code: CATEGORY, name: 'Changquan 13-17 ans', sex: 'MIXED', ageCategoryId: ages.find((a) => a.code === 'A18')!.id, taoluEvent: 'Changquan' },
        headers: CSRF,
      }),
    )
  ).id;
  arenaId = (await json<{ id: string }>(await request.post(`${base()}/arenas`, { data: { number: 1, name: 'Aire 1' }, headers: CSRF }))).id;
  await json(await request.post(`${base()}/status`, { data: { status: 'REGISTRATION_OPEN' }, headers: CSRF }));
  const clubs = [];
  for (const name of ['Club Taolu Lyon', 'Club Taolu Paris']) clubs.push((await json<{ id: string }>(await request.post('/api/clubs', { data: { name }, headers: CSRF }))).id);
  for (const a of ATHLETES) {
    const athlete = await json<{ id: string }>(
      await request.post('/api/athletes', { data: { lastName: a.lastName, firstName: a.firstName, birthDate: '2012-05-10', sex: a.sex, clubId: clubs[a.club] }, headers: CSRF }),
    );
    const registration = await json<{ id: string }>(await request.post(`${base()}/registrations`, { data: { athleteId: athlete.id, categoryId }, headers: CSRF }));
    await json(await request.post(`${base()}/registrations/${registration.id}/validate`, { data: {}, headers: CSRF }));
  }
  await json(await request.post(`${base()}/status`, { data: { status: 'REGISTRATION_CLOSED' }, headers: CSRF }));
  for (const [who, def] of Object.entries(OFFICIALS) as [Official, (typeof OFFICIALS)[Official]][]) {
    const user = await json<{ id: string }>(
      await request.post('/api/users', { data: { username: `taolu.${who}`, displayName: def.displayName, password: PASSWORD, mustChangePassword: false }, headers: CSRF }),
    );
    await json(await request.post(`/api/users/${user.id}/roles`, { data: { roleCode: def.role, competitionId, arenaId }, headers: CSRF }));
  }

  await login(page, 'admin', ADMIN_PASSWORD);
  await openTab(page, 'ordre');
  const order = page.getByTestId('taolu-category-order');
  await expect(order.getByText(/Pas encore d.ordre de passage pour cette catégorie/)).toBeVisible();
  await order.getByRole('button', { name: 'Tirer au sort' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Tirer au sort' }).click();
  await expect(page.getByText('Ordre de passage établi : tirage au sort')).toBeVisible();
  await expect(order.getByTestId('draw-seed')).toHaveText(/^[0-9a-f]{32}$/);
  await expect(order.locator('[data-testid^="order-row-"]')).toHaveCount(3);
  await expect(page.getByTestId(`taolu-category-${CATEGORY}`)).toContainText('Tirage au sort');
});

test('programme de l’aire et jury par groupe', async ({ page }) => {
  await login(page, 'admin', ADMIN_PASSWORD);
  await openTab(page, 'programme-taolu');
  await page.getByLabel('Tout sélectionner').check();
  await page.getByLabel('Aire de destination').selectOption({ label: 'Aire 1' });
  await page.getByRole('button', { name: 'Ajouter au programme' }).click();
  await expect(page.getByText('3 passages ajoutés au programme')).toBeVisible();
  await expect(page.getByTestId('taolu-arena-schedule-1').locator('[data-testid^="schedule-performance-"]')).toHaveCount(3);

  await page.getByRole('tab', { name: 'Aires' }).click();
  await page.getByRole('button', { name: 'Jury' }).click();
  const dialog = page.getByRole('dialog');
  const add = async (who: Official, fn: string, seat?: string) => {
    await dialog.getByLabel('Rechercher un compte').fill(`taolu.${who}`);
    await dialog.getByLabel('Compte', { exact: true }).selectOption({ label: `${OFFICIALS[who].displayName} (@taolu.${who})` });
    await dialog.getByLabel('Fonction').selectOption(fn);
    if (seat) {
      await dialog.getByLabel('Groupe de juges').selectOption('A');
      await dialog.getByLabel('Siège').fill(seat);
    }
    await dialog.getByRole('button', { name: 'Ajouter au jury' }).click();
    await expect(dialog.getByRole('cell', { name: OFFICIALS[who].displayName, exact: true })).toBeVisible();
  };
  await add('arbitre', 'TAOLU_HEAD_JUDGE');
  await add('juge1', 'TAOLU_JUDGE', '1');
  await add('juge2', 'TAOLU_JUDGE', '2');
  await add('juge3', 'TAOLU_JUDGE', '3');
  await add('table', 'TABLE_SECRETARY');
  await expect(dialog.getByText('Juge Taolu — groupe A — siège 3')).toBeVisible();
  await expect(dialog.getByText('rôle manquant')).toHaveCount(0);
  // Un juge n'occupe qu'un siège sur l'aire.
  await dialog.getByLabel('Rechercher un compte').fill('taolu.juge1');
  await dialog.getByLabel('Compte', { exact: true }).selectOption({ label: 'Juge Taolu Un (@taolu.juge1)' });
  await dialog.getByLabel('Fonction').selectOption('TAOLU_JUDGE');
  await dialog.getByLabel('Groupe de juges').selectOption('A');
  await dialog.getByLabel('Siège').fill('2');
  await dialog.getByRole('button', { name: 'Ajouter au jury' }).click();
  await expect(dialog.getByRole('alert').filter({ hasText: 'Juge Taolu Un est déjà juge taolu sur cette aire' })).toBeVisible();
});

test('un passage noté sur six appareils, synchronisés en temps réel', async ({ page, browser, request }) => {
  test.setTimeout(180_000);
  await loginApi(request);
  const first = (await performances(request))[0]!;
  const sheetUrl = `/passages/fiche/?competition=${competitionId}&id=${first.id}`;
  const padUrl = `/pupitre-taolu/?competition=${competitionId}&aire=${arenaId}`;

  await login(page, 'admin', ADMIN_PASSWORD);
  await page.goto(sheetUrl);
  const table = await officialPage(browser, 'table');
  await table.page.goto(sheetUrl);
  const head = await officialPage(browser, 'arbitre');
  await head.page.goto(sheetUrl);
  const judges = await Promise.all((['juge1', 'juge2', 'juge3'] as const).map((who) => officialPage(browser, who)));
  for (const j of judges) await j.page.goto(padUrl);

  // Pas de passage tant que la compétition n'est pas « En cours ».
  await expect(table.page.getByTestId('start-blockers')).toContainText('La compétition doit être « En cours » pour commencer un passage');
  await expect(table.page.getByRole('button', { name: 'Commencer' })).toBeDisabled();
  await json(await request.post(`${base()}/status`, { data: { status: 'IN_PROGRESS' }, headers: CSRF }));
  await table.page.reload();

  for (const p of [page, table.page, head.page, ...judges.map((j) => j.page)]) {
    await expect(p.getByTestId('match-live')).toHaveAttribute('data-live', 'true');
  }
  await expect(judges[0]!.page.getByText(first.athlete.athleteName)).toBeVisible();
  await expect(judges[0]!.page.getByTestId('pad-seat')).toHaveText('Juge A1');
  await expect(judges[0]!.page.getByText('Saisie possible dès que le passage commence.')).toBeVisible();
  // La table ne valide pas une note.
  await expect(table.page.getByRole('button', { name: 'Valider la note' })).toHaveCount(0);

  await table.page.getByRole('button', { name: 'Commencer' }).click();
  for (const p of [page, head.page]) await expect(p.getByTestId('performance-status')).toHaveText('En cours');
  await expect(judges[0]!.page.getByTestId('pad-submit')).toBeVisible();

  // Les trois juges notent en même temps.
  await Promise.all([typeScore(judges[0]!.page, '8,50'), typeScore(judges[1]!.page, '8,70'), typeScore(judges[2]!.page, '8,60')]);
  for (const [i, value] of ['8,50', '8,70', '8,60'].entries()) {
    await expect(judges[i]!.page.getByTestId('pad-my-score')).toContainText(`Note reçue : ${value}`);
  }
  // Pendant la notation, un juge ne voit que sa propre note.
  const asJudge = await json<{ scoresHidden: boolean; scores: { authorName: string }[]; result: unknown }>(
    await judges[0]!.context.request.get(`${base()}/taolu/performances/${first.id}/state`),
  );
  expect(asJudge.scoresHidden).toBe(true);
  expect(asJudge.result).toBeNull();
  expect(asJudge.scores.map((s) => s.authorName)).toEqual(['Juge Taolu Un']);

  await table.page.getByRole('button', { name: 'Fin du passage' }).click();
  // Toutes les notes sont là : la note est calculée sans action de plus.
  for (const p of [page, head.page, table.page]) await expect(p.getByTestId('performance-status')).toHaveText('Noté');
  await expect(page.getByTestId('final-score')).toHaveText('8,60');
  // Les pupitres restent sur le passage noté : le dernier juge voit sa note reçue.
  await expect(judges[2]!.page.getByTestId('pad-my-score')).toContainText('Note reçue : 8,60');
  await expect(judges[2]!.page.getByTestId('pad-next')).toBeVisible();
  await expect(page.getByTestId('score-A1')).toContainText('écartée');
  await expect(page.getByTestId('score-A2')).toContainText('écartée');

  // Le juge-arbitre applique une déduction de temps.
  await head.page.getByRole('button', { name: 'Temps (0,1)' }).click();
  await expect(page.getByTestId('final-score')).toHaveText('8,50');

  // Il renvoie la note du juge 3, qui la corrige sur son pupitre.
  await head.page.getByRole('button', { name: 'Renvoyer la note A3 au juge' }).click();
  await head.page.getByRole('dialog').getByLabel('Motif').fill('Note à vérifier');
  await head.page.getByRole('dialog').getByRole('button', { name: 'Renvoyer au juge' }).click();
  await expect(table.page.getByTestId('performance-status')).toHaveText('Notation');
  await expect(judges[2]!.page.getByTestId('pad-rejected')).toContainText('Note à vérifier');
  await typeScore(judges[2]!.page, '8,55');
  await expect(judges[2]!.page.getByTestId('pad-my-score')).toContainText('8,55');
  await expect(page.getByTestId('performance-status')).toHaveText('Noté');
  // Moyenne sans la note la plus haute ni la plus basse (reste 8,55), moins la déduction : 8,45.
  await expect(page.getByTestId('final-score')).toHaveText('8,45');
  await expect(page.getByTestId('score-A3').first()).toContainText('Renvoyée au juge');

  // La direction de compétition valide.
  await page.getByRole('button', { name: 'Valider la note' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Valider' }).click();
  for (const p of [page, table.page]) await expect(p.getByTestId('performance-status')).toHaveText('Validé');
  await expect(page.getByTestId('performance-final')).toHaveText('8,45');
  await expect(page.getByTestId('revisions')).toContainText('Révision 1');
  // Une note validée ne bouge plus sans réouverture.
  await expect(head.page.getByRole('button', { name: 'Temps (0,1)' })).toHaveCount(0);

  // Les pupitres attendent l'appel du passage suivant ; un juge peut aussi l'afficher lui-même.
  const second = (await performances(request))[1]!;
  await expect(judges[0]!.page.getByText(first.athlete.athleteName)).toBeVisible();
  await judges[1]!.page.getByTestId('pad-next').getByRole('button', { name: 'Passage suivant' }).click();
  await expect(judges[1]!.page.getByText(second.athlete.athleteName)).toBeVisible();
  await table.page.goto(`/passages/fiche/?competition=${competitionId}&id=${second.id}`);
  await table.page.getByRole('button', { name: 'Appeler' }).click();
  await expect(table.page.getByTestId('performance-status')).toHaveText('Appelé');
  for (const j of [judges[0]!, judges[2]!]) await expect(j.page.getByText(second.athlete.athleteName)).toBeVisible();

  for (const c of [table.context, head.context, ...judges.map((j) => j.context)]) await c.close();
});

test('non partant, classement publié en version, médailles par club et impression', async ({ page, browser, request }) => {
  await loginApi(request);
  const [first, second, third] = await performances(request);

  // Le deuxième athlète ne se présente pas.
  await login(page, 'admin', ADMIN_PASSWORD);
  await page.goto(`/passages/fiche/?competition=${competitionId}&id=${second!.id}`);
  await page.getByRole('button', { name: 'Non partant' }).click();
  await page.getByRole('dialog').getByLabel('Motif').fill('Absent à l’appel');
  await page.getByRole('dialog').getByRole('button', { name: 'Non partant' }).click();
  await expect(page.getByTestId('performance-status')).toHaveText('Non partant');

  // Le troisième passage est noté par l'API (même chemin que les pupitres).
  const api = async (who: Official) => {
    const context = await browser.newContext();
    await loginApi(context.request, `taolu.${who}`, PASSWORD);
    return context;
  };
  const tableApi = await api('table');
  const judgeApis = await Promise.all((['juge1', 'juge2', 'juge3'] as const).map(api));
  const url = `${base()}/taolu/performances/${third!.id}`;
  await json(await tableApi.request.post(`${url}/control`, { data: { action: 'START' }, headers: CSRF }));
  await Promise.all(
    ['9', '9.1', '8.9'].map(async (score, i) =>
      json(await judgeApis[i]!.request.post(`${url}/scores`, { data: { clientEventId: crypto.randomUUID(), score }, headers: CSRF })),
    ),
  );
  await json(await tableApi.request.post(`${url}/control`, { data: { action: 'FINISH' }, headers: CSRF }));
  await json(await request.post(`${url}/validate`, { data: {}, headers: CSRF }));
  for (const c of [tableApi, ...judgeApis]) await c.close();

  await page.goto(`/resultats/?competition=${competitionId}&categorie=${categoryId}`);
  const computed = page.getByTestId('computed-ranking');
  await expect(computed.getByRole('row')).toHaveCount(4);
  await expect(computed.getByRole('row').nth(1)).toContainText(third!.athlete.athleteName);
  await expect(computed.getByRole('row').nth(1)).toContainText('9,00');
  await expect(computed.getByRole('row').nth(2)).toContainText('8,45');
  await expect(computed.getByRole('row').filter({ hasText: second!.athlete.athleteName })).toContainText('Non partant');

  await page.getByRole('button', { name: 'Publier le classement' }).click();
  await expect(page.getByText('Classement publié (version 1)')).toBeVisible();
  const published = page.getByTestId('published-ranking');
  await expect(published.getByRole('row').nth(1)).toContainText('Or');
  await expect(published.getByRole('row').nth(2)).toContainText('Argent');
  await expect(page.getByText(/Classement officiel : version 1/)).toBeVisible();

  await page.getByRole('tab', { name: 'Médailles par club' }).click();
  // Une ligne par club médaillé (l'ordre de passage, tiré au sort, décide qui a été noté).
  const clubOf = (name: string) => ATHLETES.find((a) => name.startsWith(a.lastName.toUpperCase()))!.club;
  const medalClubs = new Set([clubOf(first!.athlete.athleteName), clubOf(third!.athlete.athleteName)]);
  await expect(page.getByTestId('club-medals').getByRole('row')).toHaveCount(1 + medalClubs.size);
  await page.getByRole('tab', { name: 'Podiums' }).click();
  await expect(page.getByTestId('podiums')).toContainText(CATEGORY);

  // Impression : la boîte de dialogue du navigateur est remplacée par un témoin.
  // (globalThis est la fenêtre dans la page ; le tsconfig des tests n'a pas les types DOM.)
  await page.evaluate(() => {
    const w = globalThis as unknown as { printed: number; print: () => void };
    w.printed = 0;
    w.print = () => {
      w.printed += 1;
    };
  });
  await page.getByRole('button', { name: 'Imprimer' }).click();
  expect(await page.evaluate(() => (globalThis as unknown as { printed: number }).printed)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('navigation')).toBeHidden();
  await expect(page.getByRole('heading', { name: COMPETITION })).toBeVisible();
  await page.emulateMedia({ media: 'screen' });

  // La catégorie affiche son classement publié dans l'onglet de la compétition.
  await openTab(page, 'ordre');
  await expect(page.getByTestId(`taolu-category-${CATEGORY}`)).toContainText('Publié (v1)');
});
