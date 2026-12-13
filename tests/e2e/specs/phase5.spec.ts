import { type APIRequestContext, type BrowserContext, expect, type Page, test } from '@playwright/test';

/**
 * Parcours réels de la phase 5 : l'application mobile (dans sa version
 * navigateur de test, même code que l'application Android / iOS) contre le
 * vrai serveur.
 *
 *  - QR code d'appairage affiché par l'interface web ;
 *  - téléphone de la table enregistré à la main, autorisé par l'administrateur ;
 *  - tablette d'un juge appairée par QR code, saisies en direct puis hors
 *    connexion, application fermée et rouverte : rien n'est perdu ni doublé ;
 *  - saisie restée hors connexion pendant la fin du round : refusée et signalée ;
 *  - révocation de la tablette depuis l'interface web.
 *
 * S'appuie sur la finale de la compétition de TEST jouée en phase 3.
 */
test.describe.configure({ mode: 'serial' });

const APP = 'http://127.0.0.1:4200';
const SERVER = 'http://127.0.0.1:4100';
const ADMIN_PASSWORD = 'AdminDefinitif2026';
const COMPETITION = 'Open de test Sanda 2026';
const PASSWORD = 'OfficielTest2026';
const CSRF = { 'x-wcp-request': '1' };

let competitionId = '';
let arenaId = '';

interface ScoreEvent {
  type: string;
  corner: 'RED' | 'BLUE' | null;
  status: string;
  authorName: string | null;
  roundNumber: number | null;
}
interface MatchState {
  match: { id: string; number: number; status: string };
  events: ScoreEvent[];
}

async function json<T>(response: Awaited<ReturnType<APIRequestContext['get']>>): Promise<T> {
  expect(response.ok(), `${response.url()} → ${response.status()} ${await response.text()}`).toBeTruthy();
  return (await response.json()) as T;
}

async function loginApi(request: APIRequestContext) {
  await json(await request.post('/api/auth/login', { data: { username: 'admin', password: ADMIN_PASSWORD }, headers: CSRF }));
}

async function loginWeb(page: Page) {
  await page.goto('/login/');
  await page.getByLabel('Identifiant').fill('admin');
  await page.getByLabel('Mot de passe').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { name: /Bonjour/ })).toBeVisible();
}

async function appLogin(app: Page, username: string) {
  await expect(app.getByTestId('screen-login')).toBeVisible();
  await app.getByTestId('login-username').fill(username);
  await app.getByTestId('login-password').fill(PASSWORD);
  await app.getByTestId('login-submit').click();
  await expect(app.getByTestId('screen-dashboard')).toBeVisible();
}

async function openTool(app: Page, tool: string) {
  await app.getByTestId('open-arena-Aire 1').click();
  await expect(app.getByTestId('screen-arena')).toBeVisible();
  await app.getByTestId(`tool-${tool}`).click();
}

/** Barre de synchronisation de l'écran affiché (les écrans précédents restent montés dans la pile). */
function syncBar(app: Page, screen: 'dashboard' | 'sanda') {
  return app.getByTestId(`screen-${screen}`).getByTestId('sync-bar-text');
}

/**
 * Captures d'écran pour le rapport de phase, seulement si WCP_CAPTURE_DIR est
 * défini (aucun effet sur le déroulement du test).
 */
async function shot(page: Page, name: string) {
  const dir = process.env.WCP_CAPTURE_DIR;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
}

/** Téléphone de la table et tablette du juge : tailles d'écran réelles. */
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR' };
const TABLET = { viewport: { width: 1024, height: 768 }, deviceScaleFactor: 2, locale: 'fr-FR' };

async function newApp(context: BrowserContext): Promise<Page> {
  const app = await context.newPage();
  await app.goto(`${APP}/`);
  return app;
}

test.beforeAll(async ({ request }) => {
  await loginApi(request);
  const list = await json<{ items: { id: string; name: string }[] }>(await request.get('/api/competitions', { params: { search: COMPETITION } }));
  competitionId = list.items.find((c) => c.name === COMPETITION)!.id;
  arenaId = (await json<{ id: string; name: string }[]>(await request.get(`/api/competitions/${competitionId}/arenas`))).find((a) => a.name === 'Aire 1')!.id;
});

test('l’administrateur affiche un QR code d’appairage pour une aire', async ({ page }) => {
  await loginWeb(page);
  await page.goto('/appareils/');
  await page.getByRole('button', { name: /Nouveau QR code d.appairage/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Compétition (facultatif)').selectOption({ label: COMPETITION });
  await dialog.getByLabel('Aire (facultatif)').selectOption({ label: 'Aire 1' });
  await dialog.getByLabel('Nombre d’appareils').fill('2');
  await dialog.getByRole('button', { name: 'Créer le QR code' }).click();
  await expect(dialog.getByRole('img', { name: 'QR code d’appairage' })).toBeVisible();
  await expect(dialog.getByTestId('pairing-urls')).toContainText(SERVER);
  await shot(page, 'web-qr-code-appairage');
  await expect(dialog).toContainText('Aire 1');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pairing-sessions')).toContainText('0 / 2');
});

test('appareils de la table et d’un juge : saisies hors connexion sans perte ni doublon, révocation', async ({ page, browser, request }) => {
  test.setTimeout(240_000);
  await loginApi(request);
  await loginWeb(page);
  const final = (await json<{ id: string; number: number; status: string; arenaId: string | null }[]>(
    await request.get(`/api/competitions/${competitionId}/matches`),
  )).find((m) => m.arenaId === arenaId && m.status === 'READY')!;
  expect(final, 'la finale de la phase 3 doit attendre sur l’aire 1').toBeTruthy();
  const state = async () => json<MatchState>(await request.get(`/api/competitions/${competitionId}/matches/${final.id}/state`));
  const judgeEvents = async () =>
    (await state()).events
      .filter((e) => e.authorName === 'Juge Un' && e.status === 'RECORDED')
      .map((e) => `${e.type}-${e.corner}`)
      .sort();

  // --- Téléphone de la table : sans QR code, il attend l'autorisation --------
  const tableContext = await browser.newContext(PHONE);
  const table = await newApp(tableContext);
  await expect(table.getByTestId('screen-pairing')).toBeVisible();
  await table.getByLabel('Nom de l’appareil').fill('Téléphone table');
  await table.getByTestId('mode-manual').click();
  await table.getByLabel('Adresse du serveur').fill('127.0.0.1:4100');
  await table.getByTestId('register-submit').click();
  await expect(table.getByTestId('screen-waiting')).toBeVisible();
  await shot(table, 'telephone-attente-autorisation');
  await page.goto('/appareils/');
  const tableRow = page.getByTestId('device-Téléphone table');
  await expect(tableRow).toContainText('En attente');
  await expect(tableRow).toContainText('Enregistré à la main');
  await shot(page, 'web-appareil-en-attente');
  await tableRow.getByRole('button', { name: 'Autoriser' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Autoriser' }).click();
  await expect(tableRow).toContainText('Autorisé');
  // L'écran d'attente vérifie toutes les 5 secondes.
  await appLogin(table, 'officiel.table');
  await openTool(table, 'clock');
  await expect(table.getByTestId('screen-clock')).toBeVisible();
  await expect(table.getByText(`Combat ${final.number}`)).toBeVisible();

  // --- Tablette du juge 1 : appairage par QR code -----------------------------
  const created = await json<{ qr: string }>(
    await request.post('/api/devices/pairing-sessions', { data: { competitionId, arenaId, maxUses: 1, validityMinutes: 10 }, headers: CSRF }),
  );
  const judgeContext = await browser.newContext(TABLET);
  let judge = await newApp(judgeContext);
  await expect(judge.getByTestId('screen-pairing')).toBeVisible();
  await judge.getByLabel('Nom de l’appareil').fill('Tablette juge 1');
  await judge.getByTestId('kind-tablet').click();
  await judge.getByTestId('mode-paste').click();
  await judge.getByTestId('qr-text').fill(created.qr);
  await shot(judge, 'tablette-appairage');
  await judge.getByTestId('pair-submit').click();
  await expect(judge.getByTestId('login-server')).toHaveText(SERVER);
  await appLogin(judge, 'officiel.juge1');
  await expect(judge.getByText('Bonjour Juge Un')).toBeVisible();
  await expect(judge.getByText('Aire de cet appareil')).toBeVisible();
  await shot(judge, 'tablette-tableau-de-bord');
  await openTool(judge, 'judge');
  await expect(judge.getByText(`Combat ${final.number}`)).toBeVisible();
  await expect(judge.getByTestId('pad-seat')).toHaveText('Juge 1');
  await expect(judge.getByTestId('pad-live')).toHaveText('En direct');
  await expect(judge.getByTestId('pad-P2-RED')).toBeDisabled();

  // --- Combat lancé par la table : saisie en direct -----------------------------
  await table.getByTestId('clock-start').click();
  await expect(table.getByTestId('match-clock-label')).toHaveText('Round 1');
  await shot(table, 'telephone-chronometre');
  await expect(judge.getByTestId('pad-P2-RED')).toBeEnabled();
  await judge.getByTestId('pad-P2-RED').click();
  await expect(judge.getByTestId('pad-score-red')).toHaveText('2');
  await expect(syncBar(judge, 'sanda')).toContainText('tout est envoyé');
  expect(await judgeEvents()).toEqual(['P2-RED']);
  await shot(judge, 'tablette-pupitre-juge-en-direct');

  // --- Coupure réseau : saisies gardées, application fermée puis rouverte ------
  await judgeContext.setOffline(true);
  await judge.getByTestId('pad-P1-BLUE').click();
  await judge.getByTestId('pad-P1-BLUE').click();
  await expect(syncBar(judge, 'sanda')).toContainText('2 saisie(s) en attente d’envoi');
  await expect(judge.getByText('+2 en attente')).toBeVisible();
  await shot(judge, 'tablette-pupitre-juge-hors-connexion');
  expect(await judgeEvents()).toEqual(['P2-RED']);
  await judge.close();
  await judgeContext.setOffline(false);
  judge = await newApp(judgeContext);
  // Session et file d'attente retrouvées : les saisies partent toutes seules.
  await expect(judge.getByTestId('screen-dashboard')).toBeVisible();
  await expect(syncBar(judge, 'dashboard')).toContainText('tout est envoyé', { timeout: 30_000 });
  expect(await judgeEvents()).toEqual(['P1-BLUE', 'P1-BLUE', 'P2-RED']);

  // --- Saisie restée hors connexion pendant la fin du round : refusée ---------
  await openTool(judge, 'judge');
  await expect(judge.getByTestId('pad-P1-RED')).toBeEnabled();
  await judgeContext.setOffline(true);
  await judge.getByTestId('pad-P1-RED').click();
  await expect(syncBar(judge, 'sanda')).toContainText('1 saisie(s) en attente d’envoi');
  await table.getByTestId('clock-end-round').click();
  await expect(table.getByTestId('match-clock-label')).toContainText('Repos');
  await judgeContext.setOffline(false);
  await expect(judge.getByTestId('pad-problems')).toContainText('Saisie arrivée après la fin du round 1', { timeout: 30_000 });
  await shot(judge, 'tablette-saisie-non-comptee');
  expect(await judgeEvents()).toEqual(['P1-BLUE', 'P1-BLUE', 'P2-RED']);
  await judge.getByTestId('pad-problems-ack').click();
  await expect(judge.getByTestId('pad-problems')).toBeHidden();

  // Historique de l'appareil : 3 saisies enregistrées, 1 non comptée.
  await judge.goto(`${APP}/historique`);
  await expect(judge.getByTestId('history-status-APPLIED')).toHaveCount(3);
  await expect(judge.getByTestId('history-status-CONFLICT')).toHaveCount(1);
  await shot(judge, 'tablette-historique');
  await judge.goto(`${APP}/synchronisation`);
  await expect(judge.getByTestId('sync-pending')).toHaveText('0');
  await expect(judge.getByTestId('sync-confirmed')).toHaveText('3');
  await judge.getByTestId('diag-test').click();
  await expect(judge.getByTestId('diag-latency')).toContainText('ms');
  await shot(judge, 'tablette-synchronisation');

  // --- Interface web : appareils et saisies reçues -------------------------------
  await page.goto('/appareils/');
  const tabletRow = page.getByTestId('device-Tablette juge 1');
  await expect(tabletRow).toContainText('Appairé par QR code');
  await expect(tabletRow).toContainText(`${COMPETITION} · Aire 1`);
  await tabletRow.getByRole('button', { name: /Saisies/ }).click();
  const received = page.getByTestId('device-sync-events');
  await expect(received.getByText('Enregistrée', { exact: true })).toHaveCount(3);
  await expect(received.getByText('Refusée (état changé)')).toHaveCount(1);
  await expect(received).toContainText('Juge Un');
  await shot(page, 'web-saisies-recues-tablette');
  await page.keyboard.press('Escape');

  // --- Révocation de la tablette : session coupée, appairage à refaire ---------
  await tabletRow.getByRole('button', { name: 'Révoquer' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Révoquer' }).click();
  await expect(tabletRow).toContainText('Révoqué');
  await expect(judge.getByTestId('screen-login')).toBeVisible({ timeout: 15_000 });
  await expect(judge.getByTestId('login-notice')).toContainText('fermée');
  await shot(judge, 'tablette-session-fermee-revocation');
  await judge.getByTestId('login-username').fill('officiel.juge1');
  await judge.getByTestId('login-password').fill(PASSWORD);
  await judge.getByTestId('login-submit').click();
  await expect(judge.getByTestId('screen-pairing')).toBeVisible();
  await expect(judge.getByText('Cet appareil a été révoqué : appairez-le à nouveau.')).toBeVisible();

  // Le téléphone de la table n'est pas concerné.
  await expect(table.getByTestId('clock-live')).toHaveText('En direct');
  await tableContext.close();
  await judgeContext.close();
});
