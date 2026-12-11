# Rapport de fin de phase 2 — Compétitions et inscriptions

Date : 11 décembre 2026 · Branche : `phase-2-competitions` · Version : 0.2.0

## 1. Ce qui a été développé

**Moteur de règles et validation (paquets partagés)**

* Contenu d'une version de règlement : mode de calcul de l'âge, points à
  valider, catégories d'âge, catégories de poids, règles de pesée. **Aucune
  valeur réglementaire par défaut** : tout est saisi par l'organisation.
* Blocages de validation : point « à valider » restant, règles de pesée
  absentes pour le Sanda.
* Contrôles d'éligibilité : âge (bornes incluses, âge exact ou âge atteint
  dans l'année), sexe, poids (calcul en nombres décimaux exacts, tolérances et
  bornes inclusives ou non selon le règlement).
* Schémas de validation de tous les formulaires et de l'import (dates
  JJ/MM/AAAA ou AAAA-MM-JJ, sexe M/F/H/Homme/Femme, poids avec virgule).
  Messages d'erreur en français.

**Base de données** — migration `20261211150000_phase2_competitions` (sans
changement de tables) :

* codes de catégories uniques par compétition ;
* un dossard = un athlète dans une compétition ;
* cohérence compétition / catégories / pesées ;
* pesées en ajout seul (jamais modifiées ni supprimées) ;
* compétition archivée en lecture seule, y compris directement en base.

**Serveur (NestJS)** — environ 45 routes nouvelles
([API phase 2](../api/api-phase-2.md)) :

* Règlements : règlements, versions (brouillon → validée → retirée), copie,
  empreinte SHA-256 du contenu validé.
* Compétitions : création, modification, duplication (paramètres, aires,
  catégories), cycle de vie (préparation → inscriptions ouvertes → clôturées →
  en cours → terminée → archivée) avec conditions d'ouverture des inscriptions.
* Aires.
* Catégories d'âge, de poids, de compétition ; reprise depuis le règlement ;
  génération des catégories Sanda.
* Fédérations, clubs, athlètes (détection des doublons, données personnelles
  masquées sans permission, anonymisation irréversible, journal d'audit sans
  valeur personnelle).
* Inscriptions : contrôles âge / sexe bloquants, poids déclaré en
  avertissement, dossards automatiques, validation / refus / annulation /
  réactivation, changement de catégorie.
* Import d'inscriptions : contrôle à blanc avec rapport ligne par ligne,
  création des athlètes et clubs manquants, enregistrement en une seule
  transaction.
* Pesées : résultat calculé par le serveur, repesée réservée à une permission
  dédiée, état de pesée recalculé après un changement de catégorie.

**Interface de gestion**

* Menu **Compétitions** : liste, création, fiche à 5 onglets (Général, Aires,
  Catégories, Inscriptions, Pesées).
* Import CSV et Excel (.xlsx) lu dans le navigateur, colonnes reconnues par
  leur intitulé, modèle CSV, rapport d'erreurs.
* Menu **Athlètes et clubs** : athlètes, clubs, fédérations.
* Menu **Règlements** : règlements, éditeur de version (points à valider,
  catégories, pesée), validation, retrait, copie.
* **Utilisateurs** : attribution des rôles par portée (globale, compétition,
  aire).
* Tableau de bord : lien vers les compétitions, avancement mis à jour.

**Documentation** : [guide « Préparer une compétition »](../user-guides/preparer-une-competition.md),
[API phase 2](../api/api-phase-2.md), mises à jour du modèle de données, des
rôles et permissions, du plan, des premiers pas et du README.

## 2. Ce qui fonctionne réellement

Vérifié par des tests automatiques contre une vraie base PostgreSQL et dans un
vrai navigateur (Chrome), sur Linux :

* saisie d'un règlement Sanda dans l'interface, blocage tant qu'un point reste
  à valider, validation, version ensuite non modifiable ;
* création d'une compétition, d'une aire, reprise des catégories du règlement,
  génération des catégories Sanda, ouverture des inscriptions (refusée tant
  qu'il manque une condition) ;
* import d'un fichier **CSV** (3 lignes dont 1 date invalide : rapport
  d'erreurs, import refusé, puis import des 2 lignes correctes) ;
* import d'un vrai fichier **Excel .xlsx** créé avec un tableur (dates au
  format date Excel, poids numériques) : colonnes et valeurs reconnues ;
* inscription manuelle avec création de l'athlète, dossard attribué,
  validation ;
* pesées conforme et non conforme avec la raison (« Trop lourd pour « -65 kg »
  (limite 65 kg) ») ;
* un compte « Responsable de pesée » limité à une compétition voit cette
  compétition, peut peser, ne peut ni modifier les catégories ni repeser ;
* côté serveur : âges limites (veille d'anniversaire), dossard identique pour un
  même athlète, données personnelles masquées, correction refusée si elle
  invalide une inscription, repesée et changement de catégorie, import
  « tout ou rien », anonymisation sans trace dans le journal, inscriptions
  refusées après clôture, compétition archivée non modifiable même en SQL
  direct, coordonnées des clubs réservées aux gestionnaires.

Les écrans ont aussi été vérifiés visuellement (captures sur grand écran et
sur téléphone).

## 3. Tests effectués

| Suite | Commande | Résultat |
|---|---|---|
| Typage de tout le monorepo | `pnpm typecheck` | OK (17 tâches) |
| Tests unitaires | `pnpm test` | **73 réussis** (48 en phase 1) |
| Tests d'intégration (serveur + PostgreSQL 16) | `pnpm test:integration` | **53 réussis** (35 en phase 1) |
| Parcours navigateur (Playwright, Chrome) | `pnpm test:e2e` | **14 réussis** (7 phase 1 + 7 phase 2) |
| Build de production (export statique) | `pnpm build` | OK |

Nouveaux tests unitaires : moteur de règles (âge, poids, blocages), schémas
d'import (dates, sexe, intitulés de colonnes), lecture CSV / Excel dans le
navigateur (encodage Windows-1252, en-têtes en double, lignes vides),
libellés.

Les valeurs utilisées dans les tests (âges, poids, tolérances) sont des
valeurs de test, pas des règles officielles.

## 4. Problèmes et limites

* **Windows non testé.** Tout a été exécuté sous Linux. L'installation et
  l'utilisation sous Windows 10 / 11 restent à vérifier.
* **Règlements** : par défaut, seul l'administrateur général peut saisir et
  valider un règlement (l'organisateur le consulte seulement). À ajuster si
  l'organisateur doit le faire.
* **Pas de mise à jour en direct** des écrans de la phase 2 : les listes se
  rafraîchissent après chaque action et au retour sur la page ; les dernières
  pesées se rafraîchissent toutes les 15 secondes. Deux personnes qui
  travaillent en même temps voient les changements de l'autre avec un léger
  délai.
* **Import** : première feuille seulement pour Excel, ancien format .xls non
  lu, 5 000 lignes maximum par import, pas d'annulation d'un import en un clic
  (les inscriptions se suppriment une à une par annulation).
* **Pièces justificatives et photos** des athlètes : la table existe, mais ni
  l'envoi ni la consultation ne sont développés.
* **Pas d'export** des listes (inscriptions, pesées) en CSV ou PDF.
* **Frais d'inscription** saisis en centimes, sans gestion des paiements
  au-delà d'un état (à payer, payé, exonéré…).
* **Listes déroulantes de clubs** limitées aux 200 premiers clubs (par nom).
* **Volumétrie** : non mesurée au-delà de quelques dizaines d'inscriptions.
* Toujours pas d'ESLint ni d'intégration continue (limite de la phase 1).

## 5. Ce qui reste à développer

* Phase 3 — Sanda : tableaux, tirage, programme des combats par aire,
  chronomètre serveur, saisie des juges, résultats.
* Phase 4 — Taolu : jurys, notes, déductions, calculs, classements.
* Phases 5 à 7 : application mobile, multi-aires et écrans publics,
  installateur Windows, sauvegardes.
* Améliorations possibles de la phase 2 (non demandées) : exports, pièces
  justificatives, mise à jour en direct des listes.

## 6. Points à valider avant la phase 3

1. **Valeurs des règlements** : saisir vos versions réelles (IWUF ou
   fédérales) dans **Règlements** ; le logiciel n'en contient aucune.
2. **Calcul de l'âge** : âge exact à la date de référence, ou âge atteint dans
   l'année ? (choix par version de règlement)
3. **Pesée** : tolérances et caractère inclusif des bornes de votre texte.
4. **Changement de catégorie après une pesée non conforme** : autorisé par
   votre règlement ? Le logiciel le permet (décision de l'organisation, tracée
   au journal).
5. **Qui saisit les règlements** : l'administrateur seulement (actuel) ou aussi
   l'organisateur ?
6. **Dossards** : numérotation 1, 2, 3… par compétition, toutes disciplines
   confondues, le même pour un athlète dans plusieurs catégories. Cela vous
   convient-il ?
