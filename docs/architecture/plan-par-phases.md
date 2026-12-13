# Plan de développement par phases

Chaque phase se termine par un rapport (ce qui est fait, ce qui fonctionne,
tests, problèmes, reste à faire) et **attend la validation de l'organisation
avant la suivante**.

## Phase 1 — Fondations ✅ (fusionnée, PR #1)

* Monorepo, outillage, conventions.
* Schéma PostgreSQL complet (44 tables), migrations, règles d'intégrité.
* Serveur : connexion, sessions, verrouillage, changement de mot de passe
  imposé, comptes, rôles et permissions par portée, journal d'audit et des
  connexions, appareils (autorisation / révocation), temps réel authentifié,
  heure serveur, santé, informations réseau.
* Interface de gestion : connexion, tableau de bord, utilisateurs, rôles,
  journaux, appareils, serveur et réseau, mon compte.
* Tests unitaires, d'intégration (PostgreSQL réel) et navigateur.

Rapport : [../rapports/phase-1.md](../rapports/phase-1.md).

## Phase 2 — Compétitions et inscriptions

* Compétitions : création, duplication, clôture, archivage.
* Saisie et validation des règlements (versions, sources, points à valider).
* Fédérations, clubs, athlètes (avec données personnelles protégées).
* Catégories d'âge, de poids, de compétition ; calcul d'âge selon la règle
  choisie.
* Inscriptions, dossards, validation.
* Import CSV / Excel avec contrôle et rapport d'erreurs.
* Pesées : enregistrement, changement de catégorie, repesée autorisée.
* Attribution des rôles par compétition et par aire depuis l'interface.

Rapport : [../rapports/phase-2.md](../rapports/phase-2.md) — fusionnée (PR #2).

## Phase 3 — Sanda

* Tableaux et tirage (graine conservée, rejouable).
* Programme des combats par aire.
* Chronomètre piloté par le serveur.
* Saisie des événements par les juges et la table, validation par l'arbitre.
* Calcul du vainqueur selon la version de règlement de la compétition.
* Résultats, corrections tracées, publication.

Rapport : [../rapports/phase-3.md](../rapports/phase-3.md) — fusionnée (PR #3).
Conception : [module-sanda.md](module-sanda.md).

## Phase 4 — Taolu

* Ordre de passage, jurys et sièges.
* Notes des juges, composantes, déductions.
* Calcul de la note finale selon le règlement (méthode et arrondis
  paramétrés), détail du calcul conservé.
* Classements, égalités, publication.

Rapport : [../rapports/phase-4.md](../rapports/phase-4.md) — fusionnée (PR #4).
Conception : [module-taolu.md](module-taolu.md).

## Phase 5 — Application mobile

* Application Expo (Android, iOS) : juges, arbitres, table, pesée.
* Appairage par QR code, jeton d'appareil dans SecureStore.
* Fonctionnement hors connexion : file SQLite, renvoi automatique, aucune
  saisie perdue ni comptée deux fois.

Rapport : [../rapports/phase-5.md](../rapports/phase-5.md) — fusionnée (PR #5).
Conception : [module-mobile.md](module-mobile.md). La pesée sur mobile et les
essais sur de vrais appareils restent à faire.

## Phase 6 — Multi-aires et écrans publics

* Pilotage de plusieurs aires en parallèle.
* Écrans publics par aire et écran général (programme, combat en cours,
  scores, résultats), en lecture seule.
* Tests de charge avec le nombre d'appareils visé.

Rapport : [../rapports/phase-6.md](../rapports/phase-6.md) — développée et testée dans un navigateur, en attente de validation.
Conception : [module-aires-et-ecrans.md](module-aires-et-ecrans.md). Essais
sur de vrais téléviseurs et charge sur le Wi-Fi d'une salle restant à faire.

## Phase 7 — Mise en production

* Installateur Windows (Node.js et PostgreSQL embarqués, raccourcis
  Démarrer / Arrêter / État, pare-feu), **sans service Windows**.
* HTTPS local (autorité propre à l'installation, procédure pour les appareils).
* Sauvegardes automatiques et manuelles, copie, vérification, restauration
  réelle, export d'une compétition.
* Diagnostic réseau (adresses, QR codes, pare-feu, catégorie des réseaux).
* Guide d'utilisation complet en 18 sujets, installé en HTML.
* Non fait : exports PDF et Excel des résultats (impression par le
  navigateur depuis la phase 4).
