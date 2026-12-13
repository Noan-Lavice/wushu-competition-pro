import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { HTTPS_PORT } from '../playwright.config';

/**
 * Parcours réels de la phase 7, dans un navigateur, contre le vrai serveur :
 *
 *  - page publique /certificat/ : empreinte de l'autorité locale, procédures
 *    par système, fichier de l'autorité téléchargeable ;
 *  - page Serveur et réseau : adresses avec QR codes, carte HTTPS (même
 *    empreinte), pare-feu (sans objet hors Windows) ;
 *  - interface servie en HTTPS (port 4143) : connexion et navigation ;
 *  - page Sauvegardes : sauvegarde immédiate, vérification avec restauration
 *    d'essai, restauration réelle (sessions fermées, données d'avant
 *    retrouvées).
 *
 * Lancé en dernier : la restauration remet la base dans l'état de la
 * sauvegarde faite au début du parcours.
 */
test.describe.configure({ mode: 'serial' });

const ADMIN_PASSWORD = 'AdminDefinitif2026';
const CSRF = { 'x-wcp-request': '1' };
const CLUB_AFTER_BACKUP = 'Club créé après la sauvegarde e2e';

async function json<T>(response: Awaited<ReturnType<APIRequestContext['get']>>): Promise<T> {
  expect(response.ok(), `${response.url()} → ${response.status()} ${await response.text()}`).toBeTruthy();
  return (await response.json()) as T;
}

async function loginApi(request: APIRequestContext) {
  await json(await request.post('/api/auth/login', { data: { username: 'admin', password: ADMIN_PASSWORD }, headers: CSRF }));
}

async function loginWeb(page: Page, base = '') {
  await page.goto(`${base}/login/`);
  await page.getByLabel('Identifiant').fill('admin');
  await page.getByLabel('Mot de passe').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { name: /Bonjour/ })).toBeVisible();
}

// Fenêtre ouverte (dialogue) : capture de la partie visible seulement, la
// capture pleine page décale la barre latérale fixe.
async function shot(page: Page, name: string, fullPage = true) {
  const dir = process.env.WCP_CAPTURE_DIR;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png`, fullPage });
}

let fingerprint = '';

test('page publique Certificat : empreinte, procédures et fichier de l’autorité', async ({ browser, request }) => {
  const info = await json<{ enabled: boolean; caFingerprint: string; httpsPort: number }>(await request.get('/api/system/certificat'));
  expect(info.enabled).toBe(true);
  expect(info.httpsPort).toBe(HTTPS_PORT);
  expect(info.caFingerprint).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  fingerprint = info.caFingerprint;

  // Téléphone, sans connexion : la page est publique.
  const context = await browser.newContext({ viewport: { width: 400, height: 860 }, locale: 'fr-FR' });
  const phone = await context.newPage();
  await phone.goto('/certificat/');
  await expect(phone.getByTestId('ca-fingerprint')).toHaveText(fingerprint);
  await expect(phone.getByText('Certificat CA', { exact: false }).first()).toBeVisible();
  await expect(phone.getByTestId('ca-download')).toHaveAttribute('href', '/api/system/certificat/wushu-competition-pro-ac.crt');
  await shot(phone, 'phase7-certificat-android');
  await phone.getByRole('tab', { name: 'iPhone / iPad' }).click();
  await expect(phone.getByText('Réglages des certificats', { exact: false })).toBeVisible();
  await phone.getByRole('tab', { name: 'Windows' }).click();
  await expect(phone.getByTestId('ca-download')).toHaveAttribute('href', '/api/system/certificat/wushu-competition-pro-ac.cer');
  await phone.getByRole('tab', { name: 'Téléviseur' }).click();
  await expect(phone.getByTestId('ca-download')).toHaveCount(0);
  await context.close();

  const pem = await request.get('/api/system/certificat/wushu-competition-pro-ac.crt');
  expect(pem.ok()).toBeTruthy();
  expect(pem.headers()['content-type']).toContain('application/x-x509-ca-cert');
  expect(await pem.text()).toMatch(/^-----BEGIN CERTIFICATE-----/);
});

test('page Serveur et réseau : adresses, QR codes, HTTPS et pare-feu', async ({ page }) => {
  await loginWeb(page);
  await page.goto('/systeme/');
  await expect(page.getByTestId('system-ca-fingerprint')).toHaveText(fingerprint);
  await expect(page.getByText(`Actif, port ${HTTPS_PORT}`)).toBeVisible();
  await expect(page.getByTestId('firewall-message')).toHaveText('Vérification disponible sous Windows uniquement.');
  // QR code de la procédure (et des adresses du réseau local s'il y en a).
  await expect(page.getByTestId('qr-code').first().locator('svg')).toBeVisible();
  await expect(page.getByText('sera généré ici en phase 5')).toHaveCount(0);
  await shot(page, 'phase7-systeme');
});

test('interface servie en HTTPS : connexion et navigation', async ({ browser }) => {
  // L'autorité locale n'est pas installée dans ce navigateur de test : l'alerte de
  // certificat est ignorée ici ; la chaîne de confiance est vérifiée par les
  // tests d'intégration (autorité fournie au client) et sur le runner Windows.
  const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'fr-FR' });
  const page = await context.newPage();
  const base = `https://localhost:${HTTPS_PORT}`;
  await loginWeb(page, base);
  const cookies = await context.cookies(base);
  const session = cookies.find((c) => c.httpOnly);
  expect(session?.secure, 'cookie de session Secure en HTTPS').toBe(true);
  await page.goto(`${base}/sauvegardes/`);
  await expect(page.getByRole('heading', { name: 'Sauvegardes' })).toBeVisible();
  await context.close();
});

test('sauvegarde, vérification, puis restauration réelle depuis la page Sauvegardes', async ({ page, request }) => {
  test.setTimeout(180_000);
  await loginWeb(page);
  await page.goto('/sauvegardes/');
  await expect(page.getByRole('heading', { name: 'Sauvegardes' })).toBeVisible();
  const created = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/backups');
  await page.getByTestId('backup-now').click();
  const backup = (await (await created).json()) as { fileName: string; status: string };
  expect(backup.status).toBe('SUCCEEDED');
  // La ligne de cette sauvegarde (repérée par son nom de fichier, unique).
  const first = page.getByTestId('backup-row').filter({ hasText: backup.fileName });
  await expect(first.getByText('Manuelle', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(first.getByText('Réussie', { exact: true })).toBeVisible();

  // Vérification : empreinte et restauration d'essai dans une base temporaire.
  await first.getByRole('button', { name: 'Vérifier' }).click();
  await page.getByTestId('verify-run').click();
  await expect(page.getByTestId('verify-result').getByText('Sauvegarde intacte')).toBeVisible({ timeout: 90_000 });
  await shot(page, 'phase7-verification', false);
  await page.keyboard.press('Escape');
  await expect(first.getByText('Vérifiée', { exact: true })).toBeVisible();

  // Une donnée créée après la sauvegarde…
  await loginApi(request);
  await json(await request.post('/api/clubs', { data: { name: CLUB_AFTER_BACKUP }, headers: CSRF }));

  // … disparaît à la restauration.
  await first.getByTestId('backup-restore').click();
  const confirm = page.getByTestId('restore-confirm');
  await expect(confirm).toBeDisabled();
  await page.getByLabel('Pour confirmer, recopiez le mot RESTAURER').fill('RESTAURER');
  await confirm.click();
  await expect(page.getByTestId('restore-done')).toBeVisible({ timeout: 120_000 });
  await shot(page, 'phase7-restauration', false);
  await page.getByRole('button', { name: 'Se reconnecter' }).click();
  await expect(page).toHaveURL(/\/login\/$/);

  // Toutes les sessions ont été fermées, y compris celle de l'API.
  expect((await request.get('/api/auth/me')).status()).toBe(401);
  await loginApi(request);
  const clubs = await json<{ items: { name: string }[] }>(await request.get(`/api/clubs?search=${encodeURIComponent(CLUB_AFTER_BACKUP)}`));
  expect(clubs.items.map((c) => c.name)).not.toContain(CLUB_AFTER_BACKUP);

  // Une sauvegarde « Avant restauration » permet de revenir en arrière.
  await loginWeb(page);
  await page.goto('/sauvegardes/');
  await expect(page.getByTestId('backup-row').first().getByText('Avant restauration', { exact: true })).toBeVisible();
});
