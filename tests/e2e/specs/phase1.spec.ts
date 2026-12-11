import { expect, type Page, test } from '@playwright/test';

/**
 * Parcours réels de la phase 1, dans un navigateur, contre le serveur de
 * production (API + interface exportée) et une base PostgreSQL dédiée.
 * Les tests s'enchaînent : ils partagent l'état de la base.
 */
test.describe.configure({ mode: 'serial' });

const ADMIN_INITIAL = 'AdminInitial2026';
const ADMIN_FINAL = 'AdminDefinitif2026';
const OFFICIAL = { username: 'juge.aire1', displayName: 'Juge Aire 1', initial: 'Provisoire2026', final: 'JugeAire1Definitif' };

async function login(page: Page, username: string, password: string) {
  await page.goto('/login/');
  await page.getByLabel('Identifiant').fill(username);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
}

async function changePassword(page: Page, current: string, next: string) {
  await expect(page.getByRole('heading', { name: 'Choisissez votre mot de passe' })).toBeVisible();
  await page.getByLabel('Mot de passe actuel').fill(current);
  await page.getByLabel('Nouveau mot de passe').fill(next);
  await page.getByLabel('Confirmation').fill(next);
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
}

test('refuse un mauvais mot de passe avec un message clair', async ({ page }) => {
  await login(page, 'admin', 'MauvaisMotDePasse1');
  await expect(page.getByRole('alert').filter({ hasText: 'Connexion refusée' })).toContainText(
    'Identifiant ou mot de passe incorrect',
  );
  await expect(page).toHaveURL(/\/login\/$/);
});

test("première connexion de l'administrateur : changement de mot de passe imposé", async ({ page }) => {
  await login(page, 'admin', ADMIN_INITIAL);
  await expect(page).toHaveURL(/\/changer-mot-de-passe\/$/);

  // Validation côté interface (mêmes règles que le serveur).
  await page.getByLabel('Mot de passe actuel').fill(ADMIN_INITIAL);
  await page.getByLabel('Nouveau mot de passe').fill('court');
  await page.getByLabel('Confirmation').fill('court');
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(page.getByText('au moins 10 caractères')).toBeVisible();

  await page.getByLabel('Nouveau mot de passe').fill(ADMIN_FINAL);
  await page.getByLabel('Confirmation').fill(ADMIN_FINAL);
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click();

  await expect(page.getByRole('heading', { name: /Bonjour Administrateur/ })).toBeVisible();
  await expect(page.getByText('Base de données')).toBeVisible();
  await expect(page.getByText('En ligne')).toBeVisible();
  // Connexion temps réel Socket.IO établie avec synchronisation d'horloge.
  await expect(page.getByTestId('realtime-status')).toContainText('Temps réel', { timeout: 15_000 });
});

test("l'administrateur crée un compte d'officiel et lui attribue un rôle", async ({ page }) => {
  await login(page, 'admin', ADMIN_FINAL);
  await page.getByRole('link', { name: 'Utilisateurs' }).click();
  await expect(page.getByRole('heading', { name: 'Utilisateurs' })).toBeVisible();

  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Identifiant de connexion').fill(OFFICIAL.username);
  await dialog.getByLabel('Nom affiché').fill(OFFICIAL.displayName);
  await dialog.getByLabel('Mot de passe initial').fill(OFFICIAL.initial);
  await dialog.getByRole('button', { name: 'Créer le compte' }).click();
  await expect(page.getByText(`Compte « ${OFFICIAL.username} » créé`)).toBeVisible();

  await page.getByRole('cell', { name: new RegExp(OFFICIAL.displayName) }).click();
  const userDialog = page.getByRole('dialog');
  await userDialog.getByLabel('Rôle à attribuer').selectOption({ label: 'Consultation seule' });
  await userDialog.getByRole('button', { name: 'Attribuer' }).click();
  await expect(page.getByText('Rôle attribué')).toBeVisible();
  await expect(userDialog.locator('ul').getByText('Consultation seule')).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(page.getByRole('row', { name: new RegExp(OFFICIAL.displayName) })).toContainText('Consultation seule');
});

test("l'officiel ne voit que ce que son rôle autorise", async ({ page }) => {
  await login(page, OFFICIAL.username, OFFICIAL.initial);
  await changePassword(page, OFFICIAL.initial, OFFICIAL.final);
  await expect(page.getByRole('heading', { name: /Bonjour Juge Aire 1/ })).toBeVisible();
  await expect(page.getByText('Consultation seule').first()).toBeVisible();

  // Pas de menu d'administration pour ce rôle.
  await expect(page.getByRole('link', { name: 'Utilisateurs' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Journaux' })).toHaveCount(0);

  // Et le serveur refuse l'accès direct à l'API.
  const status = await page.evaluate(async () => (await fetch('/api/users')).status);
  expect(status).toBe(403);
});

test("le journal d'audit trace les actions et les connexions", async ({ page }) => {
  await login(page, 'admin', ADMIN_FINAL);
  await page.getByRole('link', { name: 'Journaux' }).click();
  await expect(page.getByRole('cell', { name: 'user.create' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'user.role_assign' })).toBeVisible();

  await page.getByRole('tab', { name: 'Connexions' }).click();
  await expect(page.getByRole('cell', { name: 'Mot de passe incorrect', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Réussie', exact: true }).first()).toBeVisible();
});

test('la page réseau affiche les informations de connexion des appareils', async ({ page }) => {
  await login(page, 'admin', ADMIN_FINAL);
  await page.getByRole('link', { name: 'Serveur et réseau' }).click();
  await expect(page.getByRole('heading', { name: 'Serveur et réseau' })).toBeVisible();
  await expect(page.getByText('Connectée')).toBeVisible();
  await expect(page.getByText('Isolation des clients Wi-Fi')).toBeVisible();
});

test('la déconnexion ferme la session', async ({ page }) => {
  await login(page, 'admin', ADMIN_FINAL);
  await page.getByTestId('user-menu').click();
  await page.getByRole('menuitem', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/login\/$/);
  const status = await page.evaluate(async () => (await fetch('/api/auth/me')).status);
  expect(status).toBe(401);
});
