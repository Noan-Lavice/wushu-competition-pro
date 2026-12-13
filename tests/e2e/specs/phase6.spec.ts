import { type APIRequestContext, type Browser, expect, type Page, test } from '@playwright/test';

/**
 * Parcours réels de la phase 6, dans un navigateur, contre le vrai serveur :
 *
 *  - tableau de suivi de toutes les aires : durées estimées, heure de début,
 *    horaires prévus, retard signalé ;
 *  - écrans publics : création depuis l'interface, lien et QR code, écran
 *    ouvert sur un « téléviseur » (1920 × 1080) qui suit le combat en direct
 *    (chronomètre officiel du serveur, arrêt, réglages modifiés à distance) ;
 *  - écran Taolu et écran général ;
 *  - écran désactivé (pause, reprise seule à la réactivation), puis nouveau
 *    lien : le téléviseur oublie l’ancien.
 *
 * S'appuie sur les compétitions de TEST des phases 3 à 5 (le combat 2 de
 * l'Open Sanda est resté en cours, prêt pour le round 2).
 */
test.describe.configure({ mode: 'serial' });

const ADMIN_PASSWORD = 'AdminDefinitif2026';
const SANDA = 'Open de test Sanda 2026';
const TAOLU = 'Open de test Taolu 2026';
const CSRF = { 'x-wcp-request': '1' };
const TV = { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, locale: 'fr-FR' };

let sandaId = '';
let taoluId = '';
let sandaArena = '';
let taoluArena = '';
let tvLink = '';

async function json<T>(response: Awaited<ReturnType<APIRequestContext['get']>>): Promise<T> {
  expect(response.ok(), `${response.url()} → ${response.status()} ${await response.text()}`).toBeTruthy();
  return (await response.json()) as T;
}

/** Le contexte `request` de Playwright est propre à chaque test : on s'y connecte à chaque fois. */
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

async function shot(page: Page, name: string) {
  const dir = process.env.WCP_CAPTURE_DIR;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
}

async function openTv(browser: Browser, link: string) {
  const context = await browser.newContext(TV);
  const tv = await context.newPage();
  await tv.goto(link);
  await expect(tv.getByTestId('display-connection')).toHaveAttribute('data-connected', 'true');
  return tv;
}

test.beforeAll(async ({ request }) => {
  await loginApi(request);
  const list = await json<{ items: { id: string; name: string }[] }>(await request.get('/api/competitions', { params: { pageSize: 100 } }));
  sandaId = list.items.find((c) => c.name === SANDA)!.id;
  taoluId = list.items.find((c) => c.name === TAOLU)!.id;
  sandaArena = (await json<{ id: string }[]>(await request.get(`/api/competitions/${sandaId}/arenas`)))[0]!.id;
  taoluArena = (await json<{ id: string }[]>(await request.get(`/api/competitions/${taoluId}/arenas`)))[0]!.id;
});

test('le tableau de suivi montre les aires, calcule les horaires et signale le retard', async ({ page }) => {
  await loginWeb(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Aires' }).click();
  await page.getByLabel('Compétition').selectOption({ label: SANDA });
  const arena = page.getByTestId('board-arena-1');
  await expect(arena).toContainText('Aire 1');
  await expect(arena.getByTestId('board-sanda')).toContainText('En cours');
  await expect(arena.getByTestId('board-sanda').getByTestId('board-delay')).toHaveCount(0);
  await expect(page.getByTestId('board-summary')).toContainText('1 en cours');

  await page.getByRole('button', { name: 'Durées estimées' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Ce ne sont pas des valeurs du');
  await dialog.getByLabel('Temps entre deux combats Sanda (secondes)').fill('60');
  await dialog.getByLabel(/Durée moyenne d.un passage Taolu/).fill('240');
  await dialog.getByLabel(/Signaler une aire à partir de/).fill('5');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog).toBeHidden();

  // Début prévu il y a 15 minutes : l'aire est en retard.
  const start = new Date(Date.now() - 15 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const local = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}T${pad(start.getHours())}:${pad(start.getMinutes())}`;
  await arena.getByLabel('Début prévu').fill(local);
  await arena.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Heure de début de Aire 1 enregistrée')).toBeVisible();
  await page.getByRole('button', { name: 'Calculer les horaires prévus' }).click();
  await expect(page.getByText(/horaire\(s\) prévu\(s\) mis à jour/)).toBeVisible();
  await expect(arena.getByTestId('board-delay')).toContainText('min de retard');
  await expect(page.getByTestId('board-summary')).toContainText('en retard : Aire 1');
  await expect(arena.getByTestId('board-progress')).toContainText('1 / 2 terminés');
  await shot(page, 'web-aires-suivi');
});

test('le responsable crée un écran public et obtient son lien', async ({ page }) => {
  await loginWeb(page);
  await page.goto('/affichage/');
  await page.getByLabel('Compétition').selectOption({ label: SANDA });
  await page.getByRole('button', { name: 'Nouvel écran' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Nom de l.écran/).fill('Téléviseur aire 1');
  await dialog.getByLabel('Contenu').selectOption({ label: 'Aire Sanda' });
  await dialog.getByLabel('Aire', { exact: true }).selectOption({ label: 'Aire 1' });
  await expect(dialog.getByTestId('option-showLiveSheets')).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Créer et afficher le lien' }).click();
  const access = page.getByRole('dialog');
  await expect(access.getByRole('img', { name: 'QR code du lien de l’écran' })).toBeVisible();
  await expect(access.getByTestId('display-urls')).toContainText('http://127.0.0.1:4100/ecran/?t=');
  tvLink = (await access.getByTestId('display-open-local').getAttribute('href'))!;
  expect(tvLink).toMatch(/\/ecran\/\?t=[A-Za-z0-9_-]{43}$/);
  await shot(page, 'web-ecran-lien');
  await access.getByRole('button', { name: 'Fermer' }).first().click();
  await expect(page.getByTestId('display-row-Téléviseur aire 1')).toContainText('Non connecté');
});

test('le téléviseur suit le combat en direct sur l’heure du serveur', async ({ browser, request, page }) => {
  const tv = await openTv(browser, tvLink);
  // Le jeton est gardé sur l'appareil et retiré de l'adresse affichée.
  expect(tv.url()).not.toContain('t=');
  await expect(tv.getByTestId('display-title')).toHaveText('Aire 1');
  await expect(tv.getByTestId('sanda-screen')).toContainText('Combat 2');
  await expect(tv.getByTestId('sanda-clock')).toContainText('Round 2');

  await loginApi(request);
  const matches = await json<{ id: string; number: number }[]>(await request.get(`/api/competitions/${sandaId}/matches`));
  const match = matches.find((m) => m.number === 2)!;
  await json(await request.post(`/api/competitions/${sandaId}/matches/${match.id}/clock`, { data: { action: 'START' }, headers: CSRF }));
  const clock = tv.getByTestId('sanda-clock');
  await expect(clock).toContainText(/0:2\d/);
  await expect(clock).not.toContainText('0:30');
  await shot(tv, 'ecran-sanda-en-direct');
  await json(await request.post(`/api/competitions/${sandaId}/matches/${match.id}/clock`, { data: { action: 'PAUSE', reason: 'Soins' }, headers: CSRF }));
  await expect(clock).toContainText('arrêt');
  const frozen = await clock.locator('div').first().textContent();
  await tv.waitForTimeout(1500);
  expect(await clock.locator('div').first().textContent()).toBe(frozen);

  // Réglage modifié depuis l'interface : l'écran se met à jour seul.
  const displays = await json<{ id: string; name: string }[]>(await request.get(`/api/competitions/${sandaId}/displays`));
  const display = displays.find((d) => d.name === 'Téléviseur aire 1')!;
  await json(await request.patch(`/api/competitions/${sandaId}/displays/${display.id}`, { data: { config: { showClubs: false } }, headers: CSRF }));
  await json(await request.patch(`/api/competitions/${sandaId}/arenas/${sandaArena}`, { data: { status: 'PAUSED' }, headers: CSRF }));
  await expect(tv.getByTestId('display-title')).toContainText('Aire en pause');
  await json(await request.patch(`/api/competitions/${sandaId}/arenas/${sandaArena}`, { data: { status: 'ACTIVE' }, headers: CSRF }));
  await expect(tv.getByTestId('display-title')).not.toContainText('Aire en pause');

  // Le tableau de suivi compte l'écran connecté.
  await loginWeb(page);
  await page.goto(`/affichage/?competition=${sandaId}`);
  await expect(page.getByTestId('display-row-Téléviseur aire 1').getByTestId('display-connected')).toHaveText('1 connecté(s)');
  await tv.context().close();
});

test('écran Taolu (note validée, classement) et écran général', async ({ browser, request }) => {
  await loginApi(request);
  const taolu = await json<{ token: string }>(
    await request.post(`/api/competitions/${taoluId}/displays`, { data: { name: 'TV Taolu', mode: 'TAOLU', arenaId: taoluArena }, headers: CSRF }),
  );
  const tv = await openTv(browser, `/ecran/?t=${taolu.token}`);
  await expect(tv.getByTestId('taolu-screen')).toBeVisible();
  await expect(tv.getByTestId('taolu-final')).toBeVisible();
  await expect(tv.getByTestId('taolu-ranking')).toContainText('Classement');
  await shot(tv, 'ecran-taolu');
  await tv.context().close();

  const hall = await json<{ token: string }>(
    await request.post(`/api/competitions/${sandaId}/displays`, {
      data: { name: 'Hall', mode: 'GENERAL', config: { generalPages: ['ARENAS', 'RESULTS'], rotateSeconds: 5 } },
      headers: CSRF,
    }),
  );
  const screen = await openTv(browser, `/ecran/?t=${hall.token}`);
  await expect(screen.getByTestId('general-screen')).toHaveAttribute('data-page', 'ARENAS');
  await expect(screen.getByTestId('general-arenas')).toContainText('Combat 2');
  await expect(screen.getByTestId('general-arenas')).toContainText('Round 2 · arrêt');
  await shot(screen, 'ecran-general-aires');
  await expect(screen.getByTestId('general-screen')).toHaveAttribute('data-page', 'RESULTS', { timeout: 8000 });
  await expect(screen.getByTestId('general-results')).toContainText('Combat 1');
  await shot(screen, 'ecran-general-resultats');
  await screen.context().close();
});

test('un écran désactivé se met en pause et reprend seul ; un nouveau lien coupe l’ancien', async ({ browser, page }) => {
  const tv = await openTv(browser, tvLink);
  await expect(tv.getByTestId('sanda-screen')).toBeVisible();
  await loginWeb(page);
  await page.goto(`/affichage/?competition=${sandaId}`);
  const row = page.getByTestId('display-row-Téléviseur aire 1');

  // Désactivé : le téléviseur est coupé tout de suite mais garde son lien.
  await page.getByRole('button', { name: 'Désactiver Téléviseur aire 1' }).click();
  await expect(row).toContainText('Désactivé');
  await expect(tv.getByTestId('display-message')).toContainText('Écran en pause');
  await shot(tv, 'ecran-en-pause');
  await page.getByRole('button', { name: 'Réactiver Téléviseur aire 1' }).click();
  await expect(tv.getByTestId('sanda-screen')).toBeVisible({ timeout: 20_000 });
  await expect(tv.getByTestId('display-connection')).toHaveAttribute('data-connected', 'true');

  // Nouveau lien : l'ancien ne vaut plus rien, le téléviseur l'oublie.
  await page.getByRole('button', { name: 'Nouveau lien pour Téléviseur aire 1' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Nouveau lien', exact: true }).click();
  await expect(page.getByTestId('display-urls')).toBeVisible();
  await expect(tv.getByTestId('display-message')).toContainText('Écran déconnecté');
  await tv.reload();
  await expect(tv.getByTestId('display-message')).toContainText('Ouvrez le lien de cet écran');
  await tv.context().close();
});
