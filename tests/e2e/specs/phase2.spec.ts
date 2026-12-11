import { resolve } from 'node:path';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';

/**
 * Parcours réels de la phase 2 dans un navigateur : règlement, compétition,
 * catégories, import, inscriptions, pesées, rôle limité à une compétition.
 *
 * Les valeurs du règlement (âges, poids, tolérances) sont des valeurs de TEST,
 * pas des règles officielles.
 */
test.describe.configure({ mode: 'serial' });

const ADMIN_INITIAL = 'AdminInitial2026';
const ADMIN_FINAL = 'AdminDefinitif2026';
const RULE_SET = 'Règlement Sanda de test';
const COMPETITION = 'Open de test Sanda 2026';
const WEIGHER = { username: 'pesee.test', displayName: 'Pesée Test', password: 'PeseeTest2026' };
const CSRF = { 'x-wcp-request': '1' };

/** Le mot de passe de l'administrateur a été changé par la phase 1 ; sinon on le change ici. */
async function ensureAdminPassword(request: APIRequestContext) {
  const ok = await request.post('/api/auth/login', { data: { username: 'admin', password: ADMIN_FINAL }, headers: CSRF });
  if (ok.ok()) return;
  const first = await request.post('/api/auth/login', { data: { username: 'admin', password: ADMIN_INITIAL }, headers: CSRF });
  expect(first.ok()).toBeTruthy();
  const changed = await request.post('/api/auth/change-password', {
    data: { currentPassword: ADMIN_INITIAL, newPassword: ADMIN_FINAL },
    headers: CSRF,
  });
  expect(changed.ok()).toBeTruthy();
}

async function login(page: Page, username: string, password: string) {
  await page.goto('/login/');
  await page.getByLabel('Identifiant').fill(username);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { name: /Bonjour/ })).toBeVisible();
}

async function openCompetition(page: Page) {
  await page.getByRole('link', { name: 'Compétitions', exact: true }).click();
  await page.getByRole('cell', { name: new RegExp(COMPETITION) }).click();
  await expect(page.getByRole('heading', { name: COMPETITION })).toBeVisible();
}

/**
 * Règles de combat de TEST (aucune n'est officielle) : 2 rounds de 30 s, 3 juges,
 * victoire aux rounds (2 gagnés), départage au poids.
 */
async function fillSandaRules(page: Page) {
  await page.getByLabel('Nombre de rounds').fill('2');
  await page.getByLabel("Durée d'un round (s)").fill('30');
  await page.getByLabel('Repos entre rounds (s)').fill('3');
  await page.getByLabel('Feuilles de jugement').selectOption('JUDGES');
  await page.getByLabel('Nombre de juges de côté').fill('3');
  const events: [string, string, string, string, string, string, boolean][] = [
    ['P1', 'Coup 1', 'SCORE', 'JUDGE', '1', 'SELF', false],
    ['P2', 'Coup 2', 'SCORE', 'JUDGE', '2', 'SELF', false],
    ['CHUTE', 'Chute', 'COUNT', 'REFEREE', '2', 'OPPONENT', false],
    ['AVERT', 'Avertissement', 'PENALTY', 'REFEREE', '1', 'OPPONENT', true],
  ];
  for (const [index, [code, label, kind, enteredBy, points, beneficiary, validation]] of events.entries()) {
    await page.getByRole('button', { name: "Ajouter un type d'événement" }).click();
    const card = page.getByTestId(`sanda-event-${index}`);
    await card.getByLabel('Code', { exact: true }).fill(code);
    await card.getByLabel('Libellé (affiché sur les boutons)').fill(label);
    await card.getByLabel('Nature').selectOption(kind);
    await card.getByLabel('Saisi par').selectOption(enteredBy);
    await card.getByLabel('Points', { exact: true }).fill(points);
    await card.getByLabel('Points attribués').selectOption(beneficiary);
    if (validation) await card.getByLabel("Compte seulement après validation par l'arbitre central").check();
  }
  await page.getByLabel('Le combat se gagne').selectOption('ROUND');
  await page.getByLabel('Règle de vote des feuilles').selectOption('PLURALITY');
  await page.getByLabel('Rounds gagnés pour la victoire').fill('2');
  await page.getByLabel('Rounds supplémentaires possibles').fill('1');
  await page.getByLabel(/le round supplémentaire passe avant/).check();
  await page.getByRole('button', { name: 'Ajouter un critère' }).nth(1).click();
  await page.getByLabel('Départage du combat 1', { exact: true }).selectOption('LIGHTER_WEIGHT');
  await page.getByLabel('Troisième place (élimination directe)').selectOption('SHARED');
}

test.beforeAll(async ({ request }) => {
  await ensureAdminPassword(request);
});

test("l'administrateur saisit et valide un règlement Sanda", async ({ page }) => {
  await login(page, 'admin', ADMIN_FINAL);
  await page.getByRole('link', { name: 'Règlements' }).click();
  await expect(page.getByText("Aucune règle officielle n'est préremplie")).toBeVisible();

  await page.getByRole('button', { name: 'Nouveau règlement' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Code').fill('TEST-SANDA');
  await dialog.getByLabel('Discipline').selectOption('SANDA');
  await dialog.getByLabel('Nom', { exact: true }).fill(RULE_SET);
  await dialog.getByRole('button', { name: 'Créer' }).click();
  await expect(page.getByText(`Règlement « ${RULE_SET} » créé`)).toBeVisible();

  await page.getByRole('button', { name: 'Version' }).click();
  dialog = page.getByRole('dialog');
  // Aucun mode de calcul de l'âge n'est proposé par défaut.
  await dialog.getByLabel('Numéro de version').fill('2026');
  await dialog.getByLabel('Titre du texte officiel').fill('Texte de test (valeurs fictives)');
  await dialog.getByRole('button', { name: 'Créer la version' }).click();
  await expect(dialog.getByText('Choisissez le mode prévu par le texte')).toBeVisible();
  await dialog.getByLabel("Calcul de l'âge").selectOption('EXACT_DATE');
  await dialog.getByRole('button', { name: 'Créer la version' }).click();

  await expect(page.getByRole('heading', { name: `${RULE_SET} — version 2026` })).toBeVisible();
  await expect(page.getByText('Les règles de pesée (tolérance et bornes) doivent être renseignées')).toBeVisible();

  await page.getByPlaceholder('Nouveau point à vérifier dans le texte').fill('Vérifier la tolérance de pesée');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();

  await page.getByRole('button', { name: "Ajouter une catégorie d'âge" }).click();
  await page.getByLabel('Code âge 1').fill('JUN');
  await page.getByLabel('Nom âge 1').fill('Juniors');
  await page.getByLabel('Âge minimum 1').fill('15');
  await page.getByLabel('Âge maximum 1').fill('17');

  await page.getByRole('button', { name: 'Ajouter une catégorie de poids' }).click();
  await page.getByLabel('Code poids 1').fill('M60');
  await page.getByLabel('Nom poids 1').fill('-60 kg');
  await page.getByLabel('Âge poids 1').selectOption('JUN');
  await page.getByLabel('Poids maximum 1').fill('60');
  await page.getByRole('button', { name: 'Ajouter une catégorie de poids' }).click();
  // La borne basse reprend la borne haute précédente.
  await expect(page.getByLabel('Poids minimum 2')).toHaveValue('60');
  await page.getByLabel('Code poids 2').fill('M65');
  await page.getByLabel('Nom poids 2').fill('-65 kg');
  await page.getByLabel('Poids maximum 2').fill('65');

  await page.getByLabel('Les règles de pesée de ce texte sont renseignées').check();
  await page.getByLabel('Tolérance au-dessus du maximum (kg)').fill('0');
  await page.getByLabel('Tolérance en dessous du minimum (kg)').fill('0');

  // Règles de combat (phase 3) : rien n'est pré-rempli, un champ vide est refusé.
  await page.getByLabel('Les règles de combat de ce texte sont renseignées').check();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Sanda — nombre de rounds : nombre requis')).toBeVisible();
  await fillSandaRules(page);

  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Version enregistrée')).toBeVisible();
  // Reste bloquée par le point à valider.
  await expect(page.getByText('Point à valider : Vérifier la tolérance de pesée')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Valider' })).toBeDisabled();

  await page.getByRole('button', { name: 'Confirmé' }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText("Validation impossible pour l'instant")).toBeHidden();
  await page.getByRole('button', { name: 'Valider' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Valider la version' }).click();
  await expect(page.getByText('Version validée — non modifiable')).toBeVisible();
  await expect(page.getByLabel('Code âge 1')).toBeDisabled();
});

test("création d'une compétition Sanda, de ses aires et catégories, ouverture des inscriptions", async ({ page }) => {
  await login(page, 'admin', ADMIN_FINAL);
  await page.getByRole('link', { name: 'Compétitions', exact: true }).click();
  await page.getByRole('button', { name: 'Nouvelle compétition' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nom de la compétition').fill(COMPETITION);
  await dialog.getByLabel('Organisateur').fill('Club organisateur de test');
  await dialog.getByLabel('Ville').fill('Lyon');
  await dialog.getByLabel('Début').fill('2026-06-13');
  await dialog.getByLabel('Fin').fill('2026-06-14');
  await dialog.getByLabel("Date de référence pour l'âge").fill('2026-06-13');
  await dialog.getByLabel('Taolu', { exact: true }).uncheck();
  await dialog.getByLabel('Règlement Sanda').selectOption({ label: `${RULE_SET} — version 2026` });
  await dialog.getByRole('button', { name: 'Créer la compétition' }).click();

  await expect(page.getByRole('heading', { name: COMPETITION })).toBeVisible();
  await expect(page.getByText('aucune catégorie Sanda')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ouvrir les inscriptions' })).toBeDisabled();

  await page.getByRole('tab', { name: 'Aires' }).click();
  await page.getByRole('button', { name: 'Ajouter une aire' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Aire ajoutée')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Aire 1', exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Catégories' }).click();
  await page.getByRole('button', { name: 'Reprendre les catégories du règlement Sanda' }).click();
  await expect(page.getByText("Repris du règlement : 1 catégorie(s) d'âge, 2 catégorie(s) de poids")).toBeVisible();
  await page.getByRole('button', { name: 'Générer les catégories Sanda' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Créer 2 catégorie(s)' }).click();
  await expect(page.getByText('2 catégorie(s) Sanda créée(s)')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'S_JUN_M_M60' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'S_JUN_M_M65' })).toBeVisible();

  await page.getByRole('tab', { name: 'Général' }).click();
  await page.getByRole('button', { name: 'Ouvrir les inscriptions' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ouvrir les inscriptions' }).click();
  await expect(page.getByText('Nouvel état : Inscriptions ouvertes')).toBeVisible();
});

test('import CSV : contrôle à blanc, rapport d’erreurs, puis import des lignes correctes', async ({ page }) => {
  await login(page, 'admin', ADMIN_FINAL);
  await openCompetition(page);
  await page.getByRole('tab', { name: 'Inscriptions' }).click();
  await page.getByRole('button', { name: 'Importer' }).click();
  const dialog = page.getByRole('dialog');

  const csv = [
    'Nom;Prénom;Date de naissance;Sexe;Club;Catégorie;Poids déclaré',
    'Dupont;Jean;03/05/2010;M;Club Test;S_JUN_M_M60;59,5',
    'Martin;Paul;12/11/2009;M;Club Test;S_JUN_M_M65;63',
    'Erreur;Date;31/02/2010;M;Club Test;S_JUN_M_M60;',
  ].join('\r\n');
  await dialog.getByTestId('import-file').setInputFiles({ name: 'inscriptions.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
  await expect(dialog.getByText('inscriptions.csv · 3 ligne(s)')).toBeVisible();

  await dialog.getByRole('button', { name: 'Contrôler le fichier' }).click();
  await expect(dialog.getByText('2 ligne(s) correcte(s) sur 3, 1 en erreur')).toBeVisible();
  await expect(dialog.getByText('Date de naissance illisible')).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Importer/ })).toBeDisabled();

  await dialog.getByLabel(/Importer les lignes correctes/).check();
  await dialog.getByRole('button', { name: 'Contrôler le fichier' }).click();
  await dialog.getByRole('button', { name: 'Importer 2 ligne(s)' }).click();
  await expect(dialog.getByText('Import enregistré')).toBeVisible();
  await expect(dialog.getByText('2 inscription(s), 2 nouvel(s) athlète(s), 1 nouveau(x) club(s)')).toBeVisible();
  await dialog.getByRole('button', { name: 'Terminer' }).click();

  await expect(page.getByRole('cell', { name: /DUPONT Jean/ })).toBeVisible();
  await expect(page.getByRole('cell', { name: /MARTIN Paul/ })).toBeVisible();
});

test('import Excel (.xlsx) : dates et nombres reconnus, contrôle à blanc sans enregistrement', async ({ page }) => {
  await login(page, 'admin', ADMIN_FINAL);
  await openCompetition(page);
  await page.getByRole('tab', { name: 'Inscriptions' }).click();
  await page.getByRole('button', { name: 'Importer' }).click();
  const dialog = page.getByRole('dialog');
  // Fichier créé avec un tableur : dates au format date Excel, poids numériques.
  await dialog.getByTestId('import-file').setInputFiles(resolve(import.meta.dirname, '../fixtures/inscriptions.xlsx'));
  await expect(dialog.getByText('inscriptions.xlsx · 2 ligne(s)')).toBeVisible();
  await expect(dialog.getByText('Colonnes ignorées : Remarque')).toBeVisible();
  await dialog.getByRole('button', { name: 'Contrôler le fichier' }).click();
  await expect(dialog.getByText('2 ligne(s) correcte(s) sur 2, 0 en erreur')).toBeVisible();
  await expect(dialog.getByText('À créer : 2 athlète(s), 1 club(s)')).toBeVisible();
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  // Rien n'a été enregistré.
  await expect(page.getByRole('cell', { name: /BERNARD Luc/ })).toHaveCount(0);
});

test('inscription manuelle avec création de l’athlète, puis validation', async ({ page }) => {
  await login(page, 'admin', ADMIN_FINAL);
  await openCompetition(page);
  await page.getByRole('tab', { name: 'Inscriptions' }).click();
  await page.getByRole('button', { name: 'Inscrire' }).click();
  const dialog = page.getByRole('dialog').first();
  await dialog.getByRole('button', { name: 'Nouvel athlète' }).click();

  const athleteDialog = page.getByRole('dialog').filter({ hasText: 'Nouvel athlète' });
  await athleteDialog.getByLabel('Nom', { exact: true }).fill('Leclerc');
  await athleteDialog.getByLabel('Prénom').fill('Hugo');
  await athleteDialog.getByLabel('Date de naissance').fill('2010-02-01');
  await athleteDialog.getByLabel('Sexe').selectOption('MALE');
  await athleteDialog.getByRole('button', { name: "Ajouter l'athlète" }).click();
  await expect(page.getByText('Athlète « Hugo Leclerc » ajouté')).toBeVisible();

  const registrationDialog = page.getByRole('dialog').filter({ hasText: 'Nouvelle inscription' });
  await expect(registrationDialog.getByText('LECLERC Hugo')).toBeVisible();
  await registrationDialog.getByLabel('Catégorie').selectOption({ label: 'Sanda · S_JUN_M_M65 — Juniors · Hommes · -65 kg' });
  await registrationDialog.getByRole('button', { name: 'Inscrire' }).click();
  await expect(page.getByText('LECLERC Hugo inscrit(e) en S_JUN_M_M65 — dossard 3')).toBeVisible();

  await page.getByRole('cell', { name: /LECLERC Hugo/ }).click();
  const detail = page.getByRole('dialog');
  await detail.getByRole('button', { name: 'Valider' }).click();
  await expect(page.getByText('Inscription : validée')).toBeVisible();
  await expect(detail.getByText('Validée le')).toBeVisible();
});

test('pesées : conforme, non conforme, historique', async ({ page }) => {
  await login(page, 'admin', ADMIN_FINAL);
  await openCompetition(page);
  await page.getByRole('tab', { name: 'Pesées' }).click();

  await page.getByRole('row', { name: /DUPONT Jean/ }).getByRole('button', { name: 'Peser' }).click();
  await page.getByRole('dialog').getByLabel('Poids mesuré (kg)').fill('59,8');
  await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer la pesée' }).click();
  await expect(page.getByText('DUPONT Jean : 59,8 kg, pesée conforme')).toBeVisible();

  await page.getByRole('row', { name: /MARTIN Paul/ }).getByRole('button', { name: 'Peser' }).click();
  await page.getByRole('dialog').getByLabel('Poids mesuré (kg)').fill('65,4');
  await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer la pesée' }).click();
  await expect(page.getByText(/MARTIN Paul : pesée non conforme/)).toBeVisible();

  await page.getByLabel('Filtrer par pesée').selectOption('FAILED');
  await expect(page.getByRole('row', { name: /MARTIN Paul/ })).toContainText('Pesée non conforme');
  await expect(page.getByRole('row', { name: /MARTIN Paul/ }).getByRole('button', { name: 'Repeser' })).toBeVisible();
});

test("rôle limité à la compétition : le responsable de pesée ne voit que ce qu'il doit faire", async ({ page }) => {
  await login(page, 'admin', ADMIN_FINAL);
  await page.getByRole('link', { name: 'Utilisateurs' }).click();
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Identifiant de connexion').fill(WEIGHER.username);
  await dialog.getByLabel('Nom affiché').fill(WEIGHER.displayName);
  await dialog.getByLabel('Mot de passe initial').fill(WEIGHER.password);
  await dialog.getByLabel('Imposer le changement à la première connexion').uncheck();
  await dialog.getByRole('button', { name: 'Créer le compte' }).click();
  await expect(page.getByText(`Compte « ${WEIGHER.username} » créé`)).toBeVisible();

  await page.getByRole('cell', { name: new RegExp(WEIGHER.displayName) }).click();
  const userDialog = page.getByRole('dialog');
  await userDialog.getByLabel('Portée du rôle').selectOption('COMPETITION');
  await userDialog.getByLabel('Rôle à attribuer').selectOption({ label: 'Responsable de pesée' });
  await userDialog.getByLabel('Compétition').selectOption({ label: COMPETITION });
  await userDialog.getByRole('button', { name: 'Attribuer' }).click();
  await expect(page.getByText('Rôle attribué')).toBeVisible();
  await expect(userDialog.getByText(new RegExp(`${COMPETITION} · \\d+ permission`))).toBeVisible();

  // Connexion avec ce compte.
  await page.context().clearCookies();
  await login(page, WEIGHER.username, WEIGHER.password);
  await expect(page.getByRole('link', { name: 'Utilisateurs' })).toHaveCount(0);
  await openCompetition(page);
  await expect(page.getByRole('tab', { name: 'Pesées' })).toBeVisible();
  await page.getByRole('tab', { name: 'Catégories' }).click();
  await expect(page.getByRole('cell', { name: 'S_JUN_M_M60' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ajouter' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Pesées' }).click();
  await page.getByLabel('Filtrer par pesée').selectOption('');
  // Une repesée demande une autorisation que ce rôle n'a pas.
  await expect(page.getByRole('row', { name: /MARTIN Paul/ }).getByRole('button', { name: 'Repeser' })).toHaveCount(0);
  await expect(page.getByRole('row', { name: /LECLERC Hugo/ }).getByRole('button', { name: 'Peser' })).toBeVisible();
});
