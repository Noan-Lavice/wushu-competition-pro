# Rapport de fin de phase 1 — Fondations

Date : 11 décembre 2026 · Branche : `phase-1-fondations` · Version : 0.1.0

## 1. Ce qui a été développé

**Socle technique**

* Monorepo pnpm + Turborepo, TypeScript strict, modules ESM, 6 paquets
  partagés et 2 applications (serveur, interface de gestion).
* Schéma PostgreSQL complet de **44 tables** couvrant les 7 phases (comptes,
  règlements, compétitions, athlètes, inscriptions, pesées, aires, officiels,
  Sanda, Taolu, résultats, appareils, synchronisation, sauvegardes,
  affichage), avec 2 migrations versionnées.
* Règles d'intégrité dans la base : contraintes, unicités, 18 déclencheurs
  (journal en ajout seul, règlements validés immuables, résultats validés non
  supprimables, cohérence aire / catégorie / compétition).
* Seed idempotent : 56 permissions, 12 rôles système, compte administrateur
  initial. Aucune donnée sportive fictive.

**Serveur (NestJS)**

* Connexion, sessions (cookie httpOnly pour le web, jeton pour les
  appareils), Argon2id, verrouillage après échecs, limitation par adresse IP,
  changement de mot de passe imposé, expiration et révocation des sessions,
  protection CSRF.
* Comptes : création, modification, activation / désactivation,
  réinitialisation du mot de passe, déverrouillage, sessions d'un compte.
* Rôles et permissions par portée (globale, compétition, aire), règles
  anti-escalade, protection du dernier administrateur, rôles personnalisés.
* Journal d'audit (écrit dans la même transaction que l'action) et journal
  des connexions.
* Appareils : liste, autorisation, révocation (sessions et temps réel coupés).
* Temps réel Socket.IO authentifié, synchronisation d'horloge, coupure
  immédiate d'une session révoquée.
* Santé, heure serveur, informations système et adresses réseau.

**Interface de gestion (Next.js, servie par le serveur)**

* Connexion, changement de mot de passe imposé, tableau de bord filtré selon
  les permissions, utilisateurs, rôles et matrice des permissions, journaux
  (actions et connexions), appareils, serveur et réseau, mon compte, thème
  clair / sombre, indicateur temps réel. Les modules futurs apparaissent
  grisés avec leur phase.

**Documentation (français)** : architecture, modèle de données, rôles et
permissions, risques techniques, plan par phases, installation Windows, réseau
local, API, premiers pas.

## 2. Ce qui fonctionne réellement

Vérifié par des tests automatiques ou par une exécution réelle :

* installation depuis un clone propre en suivant la documentation
  (`pnpm install`, `build`, `db:migrate`, `db:seed`, `start`) avec un
  utilisateur PostgreSQL **non super-utilisateur**, puis première connexion,
  blocage avant changement du mot de passe et accès après ;
* le mode développement (`pnpm dev`) : interface sur le port 3000, API sur le
  port 4000 ;
* tous les parcours listés en section 3 ;
* sauvegarde et restauration manuelles avec `pg_dump` / `pg_restore`.

## 3. Tests effectués

| Niveau | Nombre | Résultat |
|---|---|---|
| Unitaires (permissions, rôles, validation, moteur de règles, mots de passe, interface, serveur) | 48 | 48 réussis |
| Intégration : serveur réel + PostgreSQL réel (base temporaire créée et supprimée) | 35 | 35 réussis |
| Navigateur (Playwright, Chrome) contre le serveur de production | 7 | 7 réussis |
| Vérification des types (tout le monorepo) | 9 paquets | sans erreur |

Parcours navigateur : mauvais mot de passe refusé avec un message clair ;
première connexion de l'administrateur avec changement imposé (et contrôle
de la longueur) ; création d'un compte d'officiel et attribution d'un rôle ;
l'officiel ne voit pas l'administration et l'API lui répond 403 ; le journal
montre les actions et les connexions ; page réseau ; déconnexion.

Tests d'intégration notables : verrouillage après 5 échecs puis
déverrouillage ; message identique pour un compte inconnu ou un mauvais mot de
passe ; CSRF ; organisateur limité à sa compétition ; aire d'une autre
compétition refusée ; dernier administrateur protégé ; sessions coupées à la
désactivation ; socket déconnecté à la révocation ; journal d'audit
non modifiable ; version de règlement validée immuable ; combat validé non
supprimable.

Commandes : `pnpm typecheck`, `pnpm test`, `pnpm test:integration`,
`pnpm test:e2e`.

## 4. Problèmes et limites

* **Rien n'a encore tourné sous Windows.** Tout a été exécuté sous Linux
  (mêmes commandes). La procédure d'installation Windows et les scripts
  `demarrer-serveur.cmd` / `.ps1` sont écrits mais **pas testés sur un
  poste Windows**.
* **HTTP seulement** sur le réseau local (HTTPS local prévu en phase 7) :
  utiliser un Wi-Fi protégé, réservé à l'organisation.
* **Attribution des rôles par compétition ou par aire** : fonctionne et est
  testée côté serveur (API), mais l'interface ne propose que l'attribution
  globale, puisque les compétitions et les aires ne se créent qu'en phase 2.
* **Appareils** : la page fonctionne, mais aucun appareil ne peut encore
  s'enregistrer (appairage QR en phase 5) ; elle reste donc vide en usage
  réel. Autorisation et révocation sont testées en intégration.
* Les tables des phases 2 à 7 existent mais ne sont utilisées par aucun écran ;
  elles pourront être ajustées par migration au début de chaque phase.
* Le limiteur de tentatives par adresse IP est en mémoire : il repart à zéro
  au redémarrage du serveur (le verrouillage des comptes, lui, est en base).
* Pas encore d'analyse de code (ESLint) ni d'intégration continue ; Prettier
  est configuré.
* Le fichier Docker de développement est validé syntaxiquement mais n'a pas
  été lancé (pas de Docker disponible dans l'environnement de travail).
* Création du dépôt GitHub impossible depuis l'outil : dépôt créé à la main.

## 5. Ce qui reste à développer

* **Phase 2** : compétitions, saisie et validation des règlements, clubs,
  athlètes, catégories, inscriptions, import, pesées, attribution des rôles
  par compétition / aire dans l'interface.
* **Phase 3** : Sanda (tableaux, tirage, chronomètre serveur, saisies, calcul,
  résultats).
* **Phase 4** : Taolu (jurys, notes, déductions, calcul, classements).
* **Phase 5** : application mobile Expo hors connexion et appairage QR.
* **Phase 6** : multi-aires et écrans publics.
* **Phase 7** : installateur Windows, HTTPS local, sauvegardes, exports.

## 6. Points à valider avant la phase 2

1. Les choix techniques (en particulier : une seule application serveur qui
   sert aussi l'interface, sur un seul port).
2. La liste des 12 rôles et la répartition par défaut des permissions
   (voir `docs/architecture/roles-et-permissions.md`).
3. Le règlement de référence que l'organisation fournira pour la phase 2
   (catégories d'âge et de poids, règle de calcul de l'âge) : aucune valeur
   ne sera inventée.
