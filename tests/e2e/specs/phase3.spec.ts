import { type APIRequestContext, type Browser, type BrowserContext, expect, type Page, test } from '@playwright/test';

/**
 * Parcours réels de la phase 3 dans un navigateur : tirage, programme, jury,
 * puis un combat Sanda complet joué sur plusieurs appareils en même temps
 * (table, arbitre, trois juges sur leur pupitre, direction de compétition).
 *
 * S'appuie sur la compétition et le règlement de TEST créés par la phase 2
 * (valeurs fictives, pas des règles officielles).
 */
test.describe.configure({ mode: 'serial' });

const ADMIN_PASSWORD = 'AdminDefinitif2026';
const COMPETITION = 'Open de test Sanda 2026';
const PASSWORD = 'OfficielTest2026';
const CSRF = { 'x-wcp-request': '1' };
const CATEGORY = 'S_JUN_M_M65';

type Official = 'table' | 'arbitre' | 'juge1' | 'juge2' | 'juge3';
const OFFICIALS: Record<Official, { displayName: string; role: string }> = {
  table: { displayName: 'Table Test', role: 'TABLE_SECRETARY' },
  arbitre: { displayName: 'Arbitre Test', role: 'CENTRAL_REFEREE' },
  juge1: { displayName: 'Juge Un', role: 'SANDA_JUDGE' },
  juge2: { displayName: 'Juge Deux', role: 'SANDA_JUDGE' },
  juge3: { displayName: 'Juge Trois', role: 'SANDA_JUDGE' },
};

let competitionId = '';
let arenaId = '';
const userIds: Partial<Record<Official, string>> = {};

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

async function openTab(page: Page, tab: string) {
  await page.goto(`/competitions/fiche/?id=${competitionId}&onglet=${tab}`);
  await expect(page.getByRole('heading', { name: COMPETITION })).toBeVisible();
}

async function officialPage(browser: Browser, who: Official): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ locale: 'fr-FR' });
  const page = await context.newPage();
  await login(page, `officiel.${who}`, PASSWORD);
  return { context, page };
}

interface Match {
  id: string;
  number: number;
  status: string;
  red: { athleteName: string } | null;
  blue: { athleteName: string } | null;
  isThirdPlace: boolean;
  bracketRound: number | null;
}

async function loginApi(request: APIRequestContext) {
  await json(await request.post('/api/auth/login', { data: { username: 'admin', password: ADMIN_PASSWORD }, headers: CSRF }));
}

async function matches(request: APIRequestContext): Promise<Match[]> {
  return json<Match[]>(await request.get(`/api/competitions/${competitionId}/matches`));
}

test.beforeAll(async ({ request }) => {
  await loginApi(request);
  const list = await json<{ items: { id: string; name: string }[] }>(await request.get('/api/competitions', { params: { search: COMPETITION } }));
  competitionId = list.items.find((c) => c.name === COMPETITION)!.id;
  const base = `/api/competitions/${competitionId}`;
  arenaId = (await json<{ id: string }[]>(await request.get(`${base}/arenas`)))[0]!.id;

  // Préparation (déjà couverte par les tests de la phase 2) : un troisième
  // athlète en -65 kg, inscriptions validées, pesées conformes, clôture.
  const categories = await json<{ id: string; code: string }[]>(await request.get(`${base}/categories`));
  const m65 = categories.find((c) => c.code === CATEGORY)!.id;
  const athlete = await json<{ id: string }>(
    await request.post('/api/athletes', { data: { lastName: 'Petit', firstName: 'Marc', birthDate: '2010-04-04', sex: 'MALE' }, headers: CSRF }),
  );
  await json(await request.post(`${base}/registrations`, { data: { athleteId: athlete.id, categoryId: m65 }, headers: CSRF }));
  const registrations = await json<{ items: { id: string; athleteName: string; status: string; categoryCode: string | null }[] }>(
    await request.get(`${base}/registrations`, { params: { pageSize: 200 } }),
  );
  const weights: Record<string, string> = { 'MARTIN Paul': '64.8', 'LECLERC Hugo': '64', 'PETIT Marc': '62.5' };
  for (const r of registrations.items.filter((x) => x.categoryCode === CATEGORY)) {
    if (r.status === 'PENDING') await json(await request.post(`${base}/registrations/${r.id}/validate`, { data: {}, headers: CSRF }));
    const weight = weights[r.athleteName];
    if (weight) await json(await request.post(`${base}/weigh-ins`, { data: { registrationId: r.id, measuredWeightKg: weight }, headers: CSRF }));
  }
  await json(await request.post(`${base}/status`, { data: { status: 'REGISTRATION_CLOSED' }, headers: CSRF }));

  for (const [who, def] of Object.entries(OFFICIALS) as [Official, (typeof OFFICIALS)[Official]][]) {
    const user = await json<{ id: string }>(
      await request.post('/api/users', {
        data: { username: `officiel.${who}`, displayName: def.displayName, password: PASSWORD, mustChangePassword: false },
        headers: CSRF,
      }),
    );
    userIds[who] = user.id;
    await json(await request.post(`/api/users/${user.id}/roles`, { data: { roleCode: def.role, competitionId, arenaId }, headers: CSRF }));
  }
});

test('tirage au sort du tableau avec tête de série, graine conservée', async ({ page }) => {
  await login(page, 'admin', ADMIN_PASSWORD);
  await openTab(page, 'tableaux');
  // Une seule inscription en -60 kg : pas de tableau possible.
  await expect(page.getByTestId('sanda-category-S_JUN_M_M60').getByRole('button', { name: 'Générer' })).toBeDisabled();

  await page.getByTestId(`sanda-category-${CATEGORY}`).getByRole('button', { name: 'Générer' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Athlète retenu (3)')).toBeVisible();
  await dialog.getByLabel('Tête de série de LECLERC Hugo').fill('1');
  await dialog.getByRole('button', { name: 'Tirer au sort' }).click();
  await expect(page.getByText('Tableau généré')).toBeVisible();

  const view = page.getByTestId('bracket-view');
  await expect(view.getByText('Élimination directe')).toBeVisible();
  await expect(view.getByTestId('draw-seed')).not.toHaveText('—');
  // 3 athlètes : la tête de série 1 est exemptée du premier tour et attend en finale.
  await expect(view.getByText('Finale', { exact: true })).toBeVisible();
  await expect(view.getByText('Exempt (qualifié d’office au tour suivant)')).toBeVisible();
  const final = view.locator('[data-testid^="match-card-"]').filter({ hasText: 'LECLERC Hugo' });
  await expect(final).toContainText('Vainqueur du combat');
});

test('programme de l’aire et composition du jury', async ({ page }) => {
  await login(page, 'admin', ADMIN_PASSWORD);
  await openTab(page, 'programme');
  await page.getByLabel('Tout sélectionner').check();
  await page.getByLabel('Aire de destination').selectOption({ label: 'Aire 1' });
  await page.getByRole('button', { name: 'Ajouter au programme' }).click();
  await expect(page.getByText('2 combats ajoutés au programme')).toBeVisible();
  await expect(page.getByTestId('arena-schedule-1').locator('[data-testid^="schedule-match-"]')).toHaveCount(2);

  await page.getByRole('tab', { name: 'Aires' }).click();
  await page.getByRole('button', { name: 'Jury' }).click();
  const dialog = page.getByRole('dialog');
  const add = async (who: Official, fn: string, seat?: string) => {
    await dialog.getByLabel('Rechercher un compte').fill(`officiel.${who}`);
    await dialog.getByLabel('Compte', { exact: true }).selectOption({ label: `${OFFICIALS[who].displayName} (@officiel.${who})` });
    await dialog.getByLabel('Fonction').selectOption(fn);
    if (seat) await dialog.getByLabel('Siège').fill(seat);
    await dialog.getByRole('button', { name: 'Ajouter au jury' }).click();
    await expect(dialog.getByRole('cell', { name: OFFICIALS[who].displayName, exact: true })).toBeVisible();
  };
  await add('arbitre', 'CENTRAL_REFEREE');
  await add('juge1', 'SANDA_JUDGE', '1');
  await add('juge2', 'SANDA_JUDGE', '2');
  await add('juge3', 'SANDA_JUDGE', '3');
  await add('table', 'TABLE_SECRETARY');
  await expect(dialog.getByText('rôle manquant')).toHaveCount(0);
  // Un siège ne peut pas être occupé deux fois.
  await dialog.getByLabel('Rechercher un compte').fill('officiel.juge1');
  await dialog.getByLabel('Compte', { exact: true }).selectOption({ label: 'Juge Un (@officiel.juge1)' });
  await dialog.getByLabel('Fonction').selectOption('SANDA_JUDGE');
  await dialog.getByLabel('Siège').fill('2');
  await dialog.getByRole('button', { name: 'Ajouter au jury' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
});

test('un combat joué sur six appareils, synchronisés en temps réel', async ({ page, browser, request }) => {
  test.setTimeout(180_000);
  await loginApi(request);
  const semi = (await matches(request)).find((m) => m.red && m.blue && !m.isThirdPlace && m.status === 'READY')!;
  const sheetUrl = `/combats/fiche/?competition=${competitionId}&id=${semi.id}`;
  const padUrl = `/pupitre/?competition=${competitionId}&aire=${arenaId}`;

  // Direction de compétition (administrateur) : observe et valide.
  await login(page, 'admin', ADMIN_PASSWORD);
  await page.goto(sheetUrl);
  const table = await officialPage(browser, 'table');
  await table.page.goto(sheetUrl);
  const referee = await officialPage(browser, 'arbitre');
  await referee.page.goto(sheetUrl);
  const judges = await Promise.all((['juge1', 'juge2', 'juge3'] as const).map((who) => officialPage(browser, who)));
  for (const j of judges) await j.page.goto(padUrl);

  // Pas de combat tant que la compétition n'est pas « En cours ».
  await expect(table.page.getByText('La compétition doit être « En cours » pour démarrer un combat')).toBeVisible();
  await expect(table.page.getByRole('button', { name: 'Commencer le combat' })).toBeDisabled();
  await json(await request.post(`/api/competitions/${competitionId}/status`, { data: { status: 'IN_PROGRESS' }, headers: CSRF }));
  await table.page.reload();

  for (const p of [page, table.page, referee.page, ...judges.map((j) => j.page)]) {
    await expect(p.getByTestId('match-live')).toHaveAttribute('data-live', 'true');
  }
  await expect(judges[0]!.page.getByText(`Combat ${semi.number}`)).toBeVisible();
  await expect(judges[0]!.page.getByText('Juge 1', { exact: true })).toBeVisible();
  // La table ne peut pas valider de résultat, le juge n'a pas de chronomètre.
  await expect(table.page.getByRole('button', { name: 'Valider le résultat' })).toHaveCount(0);
  await expect(judges[0]!.page.getByTestId('pad-P2-RED')).toBeDisabled();

  // Round 1
  await table.page.getByRole('button', { name: 'Commencer le combat' }).click();
  for (const p of [page, referee.page, judges[0]!.page]) {
    await expect(p.getByTestId('match-clock')).toHaveAttribute('data-phase', 'RUNNING');
  }
  await judges[0]!.page.getByTestId('pad-P2-RED').click();
  await judges[1]!.page.getByTestId('pad-P2-RED').click();
  await judges[2]!.page.getByTestId('pad-P1-BLUE').click();
  await expect(judges[0]!.page.getByTestId('pad-score-red')).toHaveText('2');
  await expect(judges[2]!.page.getByTestId('pad-score-blue')).toHaveText('1');

  // Avertissement saisi par la table : ne compte qu'après validation par l'arbitre.
  await table.page.getByTestId('referee-AVERT-BLUE').click();
  const warning = referee.page.getByTestId('event-AVERT-BLUE');
  await expect(warning).toContainText('À valider');
  await warning.getByRole('button', { name: /Valider/ }).click();
  await expect(page.getByTestId('event-AVERT-BLUE')).toContainText('Validé');
  // 1 point à l'adversaire du bleu, sur toutes les feuilles.
  await expect(judges[2]!.page.getByTestId('pad-score-red')).toHaveText('1');

  await table.page.getByRole('button', { name: 'Arrêt' }).click();
  await expect(page.getByTestId('match-clock')).toHaveAttribute('data-phase', 'PAUSED');
  await table.page.getByRole('button', { name: 'Fin du round' }).click();
  await expect(page.getByTestId('match-clock')).toHaveAttribute('data-phase', 'REST');
  await expect(page.getByTestId('score-sheets')).toContainText('Rouge (2-0-1)');
  // Le repos se termine tout seul, côté serveur.
  await expect(table.page.getByRole('button', { name: 'Commencer le round 2' })).toBeVisible({ timeout: 10_000 });

  // Round 2, avec une coupure réseau sur le pupitre du juge 1.
  await table.page.getByRole('button', { name: 'Commencer le round 2' }).click();
  await expect(judges[0]!.page.getByTestId('pad-P1-RED')).toBeEnabled();
  await judges[0]!.context.setOffline(true);
  await judges[0]!.page.getByTestId('pad-P1-RED').click();
  await expect(judges[0]!.page.getByText('1 saisie(s) en attente d’envoi')).toBeVisible();
  await judges[0]!.context.setOffline(false);
  await expect(judges[0]!.page.getByText('1 saisie(s) en attente d’envoi')).toBeHidden({ timeout: 15_000 });
  await expect(page.getByTestId('event-P1-RED')).toHaveCount(1);
  await judges[1]!.page.getByTestId('pad-P2-RED').click();
  await expect(page.getByTestId('event-P2-RED')).toHaveCount(3);

  await table.page.getByRole('button', { name: 'Fin du round' }).click();
  // Deux rounds gagnés : le combat se termine, le résultat attend la validation.
  await expect(page.getByTestId('match-status')).toHaveText('Terminé, à valider');
  await expect(page.getByTestId('match-proposal')).toContainText('Rouge');

  await page.getByRole('button', { name: 'Valider le résultat' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Valider le résultat' }).click();
  await expect(page.getByTestId('match-status')).toHaveText('Validé');
  await expect(table.page.getByTestId('match-status')).toHaveText('Validé');
  await page.getByRole('button', { name: 'Publier' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publier' }).click();
  await expect(page.getByTestId('match-status')).toHaveText('Publié');

  // Les pupitres passent d'eux-mêmes au combat suivant de l'aire (la finale).
  const final = (await matches(request)).find((m) => m.bracketRound === 2 && !m.isThirdPlace)!;
  for (const j of judges) await expect(j.page.getByText(`Combat ${final.number}`)).toBeVisible();

  // Correction motivée : nouvelle révision, la finale est mise à jour.
  await page.getByRole('button', { name: 'Corriger' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Vainqueur').selectOption('BLUE');
  await dialog.getByLabel('Motif de victoire').selectOption('DECISION');
  await dialog.getByLabel('Motif de la correction (obligatoire)').fill('Erreur de saisie constatée par le jury');
  await dialog.getByRole('button', { name: 'Enregistrer la correction' }).click();
  await expect(page.getByText('Résultat corrigé')).toBeVisible();
  await expect(page.getByTestId('match-result')).toContainText('Révision 2');
  const updatedFinal = (await matches(request)).find((m) => m.id === final.id)!;
  const finalists = [updatedFinal.red?.athleteName, updatedFinal.blue?.athleteName];
  expect(finalists).toContain(semi.blue!.athleteName);
  expect(finalists).not.toContain(semi.red!.athleteName);

  for (const c of [table.context, referee.context, ...judges.map((j) => j.context)]) await c.close();
});
