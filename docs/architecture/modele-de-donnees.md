# Modèle de données

> Source de vérité : `packages/database/prisma/schema.prisma` et les migrations
> de `packages/database/prisma/migrations/`. Ce document en donne la lecture
> métier.

## Conventions

* **44 tables**, noms en `snake_case` (le code TypeScript utilise `camelCase`).
* Identifiants **UUID v7** (triables dans le temps, générables hors ligne par
  les appareils sans collision), sauf `audit_logs` (entier auto-incrémenté,
  ordre strict des événements) et les tables de liaison à clé composée.
* Dates en `timestamptz` (précision milliseconde) : le serveur et les appareils
  échangent en UTC, l'affichage se fait en heure locale.
* Poids et notes en **NUMERIC** (décimal exact), jamais en nombre à virgule
  flottante : 7,35 reste 7,35. Montants en centimes (entier).
* Suppressions : le comportement est fixé relation par relation dans le
  schéma (`RESTRICT`, `CASCADE` ou `SET NULL`). Les références d'auteur
  (« créé par », « validé par ») passent à `NULL` pour garder l'historique ;
  les résultats validés sont en plus protégés par des déclencheurs (voir
  ci-dessous). La politique de suppression d'une compétition sera revue en
  phase 2 (archivage plutôt que suppression).

## Tables par domaine

### Comptes, droits et traçabilité — utilisées dès la phase 1

| Table | Rôle |
|---|---|
| `users` | Comptes (identifiant, nom affiché, hash Argon2id, actif, changement imposé, échecs, verrouillage, anonymisation) |
| `roles` | Rôles système (12) et personnalisés |
| `permissions` | 56 permissions, marquées sensibles ou non |
| `role_permissions` | Permissions de chaque rôle |
| `user_roles` | Attribution d'un rôle à un compte, **globale**, **par compétition** ou **par aire** |
| `sessions` | Sessions ouvertes (empreinte du jeton, appareil, IP, expiration, révocation et motif) |
| `login_events` | Chaque tentative de connexion, réussie ou refusée, avec le motif |
| `audit_logs` | Journal des actions : qui, quoi, sur quoi, avant / après, depuis où |
| `system_settings` | Paramètres du serveur (identifiant serveur…) |
| `devices` | Appareils connus (mobiles, écrans) : autorisation, révocation, dernière activité |

### Référentiels et règlements — phase 2

| Table | Rôle |
|---|---|
| `federations`, `clubs` | Fédérations et clubs |
| `rule_sets`, `rule_versions` | Règlements versionnés (voir le moteur de règles) |
| `competitions`, `competition_settings` | Compétition, dates, lieu, versions de règles Taolu et Sanda utilisées, statut, archivage |
| `age_categories`, `weight_categories`, `categories` | Catégories d'âge, de poids et catégories de compétition |
| `athletes`, `athlete_documents` | Athlètes et pièces (licence, certificat…) |
| `registrations` | Inscriptions (athlète × catégorie × compétition), dossard, statut |
| `weigh_ins` | Pesées : poids mesuré, catégorie prévue / validée, tentative, autorisation de repesée |

### Aires et officiels — phases 2 et 6

| Table | Rôle |
|---|---|
| `arenas`, `arena_assignments` | Aires de compétition et jury de chaque aire (fonction, siège des juges de côté depuis la phase 3) |
| `referees`, `judges`, `judge_assignments` | Arbitres, juges et affectations (aire, catégorie, combat, siège) |

### Sanda — phase 3

| Table | Rôle |
|---|---|
| `brackets`, `bracket_entries` | Tableaux, tirage (graine conservée), positions, exempts, forfaits |
| `matches`, `match_rounds` | Combats et reprises (durée écoulée, scores). Depuis la phase 3 : état du chronomètre officiel (`clock_state`), jury recopié au début du combat (`officials`), détail du calcul (`result_details`), progression du vainqueur et du perdant (`next_match_id`, `loser_next_match_id`), combat pour la 3e place |
| `score_events` | Chaque événement de score, horodaté, avec appareil, auteur, siège du juge et `client_event_id` unique (pas de double comptage après une reconnexion) |
| `match_clock_events` | Journal du chronomètre de chaque combat (début, arrêt, reprise, correction, fin de round, repos, reprise après redémarrage) — phase 3 |
| `penalties` | Avertissements et pénalités |

### Taolu — phase 4

| Table | Rôle |
|---|---|
| `taolu_performances` | Passages : ordre dans la catégorie, place au programme de l'aire (`sequence`), statut, motif (non partant, départ annulé), jury recopié au début du passage (`officials`), version de règlement utilisée, note finale et détail du calcul |
| `judge_scores`, `score_components` | Notes de chaque juge (groupe, siège, auteur, `client_event_id` unique) et leurs composantes ; une note remplacée ou renvoyée au juge reste dans l'historique avec le motif du renvoi |
| `deductions` | Déductions du juge-arbitre ; une déduction annulée reste visible (`cancelled_at`, `cancelled_by_id`) |

Depuis la phase 4, `categories` conserve aussi la méthode de l'ordre de
passage (tirage au sort, dossards, saisie), sa graine de tirage, sa date et
son auteur ; `arena_assignments` reçoit le groupe de juges (`panel_group`) ;
`rankings` reçoit l'auteur de la publication.

### Résultats — phases 3 et 4

| Table | Rôle |
|---|---|
| `rankings` | Classements publiés, une version par publication (ajout seul) : rang, médaille, note ou résultat de chaque athlète |
| `result_revisions` | Historique de chaque correction d'un résultat (ajout seul) |

### Appareils, synchronisation, sauvegardes, affichage — phases 5 à 7

| Table | Rôle |
|---|---|
| `pairing_sessions` | QR codes d'appairage : jeton haché, compétition / aire, nombre d'utilisations, expiration, annulation (phase 5) |
| `sync_events` | Saisies reçues des appareils, une ligne par `client_event_id` (unique) : appareil, auteur, sort (`RECEIVED` pendant le traitement, puis `APPLIED`, `DUPLICATE`, `CONFLICT` ou `REJECTED`), motif (phase 5) |
| `backups` | Sauvegardes réalisées et vérifiées |
| `public_display_settings` | Écrans publics : contenu (`SANDA`, `TAOLU`, `GENERAL`), aire, réglages d'affichage (JSON), empreinte SHA-256 du jeton du lien et sa date, actif, dernière lecture et adresse, auteur (phase 6) |

La phase 5 utilise `devices`, `pairing_sessions` et `sync_events` telles
qu'elles avaient été créées en phase 1 (aucune migration nouvelle).

La migration `20261213120000_phase6_arenas_displays` (phase 6) ajoute
`arenas.planned_start_at` (heure de début prévue du programme d'une aire),
complète `public_display_settings` (`token_created_at`, `last_seen_at`,
`last_ip`, `created_by_id`) et impose qu'un écran général ne désigne aucune
aire (`CHECK`). Les durées estimées des horaires sont rangées dans
`competition_settings` (clé `planning`) ; les horaires prévus dans
`matches.scheduled_at` et `taolu_performances.scheduled_at` (colonnes de la
phase 1). La colonne `public_display_settings.device_id` n'est pas utilisée.

La table `backups` (phase 7) est **créée dès la phase 1** pour stabiliser le
schéma, mais **aucun écran ni aucune route ne l'utilise encore**.

## Règles d'intégrité garanties par PostgreSQL

Ces règles sont dans la migration `20261211120100_integrity_rules` : elles
s'appliquent même si un bug du code ou une manipulation directe de la base
tentait de les contourner. Elles sont vérifiées par les tests d'intégration
(`apps/server/test/database-integrity.e2e-spec.ts`).

| Règle | Mécanisme |
|---|---|
| Un même rôle n'est attribué qu'une fois par compte et par portée | index unique `NULLS NOT DISTINCT` (PostgreSQL ≥ 15) |
| Un athlète ne s'inscrit qu'une fois dans une catégorie | index unique `NULLS NOT DISTINCT` |
| Dates, numéros, poids, montants, compteurs cohérents | contraintes `CHECK` (fin ≥ début, poids > 0, numéro ≥ 1…) |
| Le journal d'audit et l'historique des résultats ne se modifient ni ne se suppriment | déclencheurs « ajout seul » |
| Une version de règlement validée est immuable ; seule transition : validée → retirée ; seuls les brouillons se suppriment | déclencheur `rule_versions_protect` |
| Un combat ou un passage validé / publié ne se supprime pas | déclencheurs `*_protect_validated` |
| Une aire référencée appartient bien à la même compétition | déclencheurs `*_arena_competition` (rôles, affectations, combats, passages, appareils, appairages, écrans) |
| Une catégorie référencée appartient bien à la même compétition | déclencheurs `*_category_competition` (inscriptions, combats, passages, tableaux, affectations, classements) |

La migration `20261211150000_phase2_competitions` ajoute les règles propres aux
compétitions et inscriptions (tests : `apps/server/test/competitions.e2e-spec.ts`
et `registrations.e2e-spec.ts`) :

| Règle | Mécanisme |
|---|---|
| Codes de catégories d'âge et de poids uniques dans une compétition | index uniques (`NULLS NOT DISTINCT` pour le poids sans catégorie d'âge) |
| Un dossard n'appartient qu'à un athlète dans une compétition (le même athlète garde le même dossard dans toutes ses catégories) | déclencheur `registrations_bib_number` |
| Les catégories d'âge et de poids d'une catégorie appartiennent à la même compétition | déclencheurs `categories_refs_competition`, `weight_categories_refs_competition` |
| Une pesée concerne l'athlète et la compétition de son inscription | déclencheur `weigh_ins_registration` |
| Une pesée n'est jamais modifiée ni supprimée (une erreur se corrige par une nouvelle pesée) | déclencheur « ajout seul » `weigh_ins_append_only` |
| Une compétition archivée est en lecture seule, ainsi que ses aires, catégories, inscriptions et pesées | déclencheurs `*_archived_readonly` |

La migration `20261211180000_phase3_sanda` ajoute les colonnes et la table
ci-dessus et les règles du module Sanda (tests : `apps/server/test/sanda.e2e-spec.ts`) :

| Règle | Mécanisme |
|---|---|
| Un siège de juge n'est occupé qu'une fois par aire ; seuls les juges de côté ont un siège | index unique partiel `arena_assignments_seat_key`, contrainte `CHECK` |
| Une personne n'a qu'une fois la même fonction sur une aire | index unique |
| Un événement de score ne se supprime pas ; seuls son état, son validateur et son motif changent | déclencheur `wcp_protect_score_event` |
| Le journal du chronomètre ne se modifie ni ne se supprime | déclencheur « ajout seul » |
| Un combat ne mène pas à lui-même ; siège et numéro de round positifs | contraintes `CHECK` |
| Une compétition archivée est en lecture seule, y compris ses tableaux, combats, rounds, événements et journal du chronomètre | déclencheurs `*_archived_readonly` et `wcp_protect_archived_via_parent` |

La migration `20261212220000_phase4_taolu` ajoute les colonnes ci-dessus et les
règles du module Taolu (tests : `apps/server/test/taolu.e2e-spec.ts`) :

| Règle | Mécanisme |
|---|---|
| Un siège n'est occupé qu'une fois par fonction et par groupe de juges sur une aire | index unique partiel `arena_assignments_seat_key` (redéfini) |
| Une seule note en vigueur par siège et par passage | index unique partiel `judge_scores_active_seat_key` |
| Une note de juge ne se supprime pas et ne se réécrit pas : seul son statut change, et une note remplacée ou refusée ne change plus | déclencheur `wcp_protect_judge_score` |
| Les composantes d'une note ne se modifient pas | déclencheur « ajout seul » |
| Une déduction ne se supprime pas ; elle s'annule une seule fois | déclencheur `wcp_protect_deduction` |
| Un classement publié ne se modifie pas : chaque publication ajoute une version | déclencheur « ajout seul » `rankings_append_only` |
| Note, déduction, siège et place au programme positifs | contraintes `CHECK` |
| Une compétition archivée est en lecture seule, y compris ses passages, notes, déductions et classements | déclencheurs `*_archived_readonly` |

Le serveur applique en plus des règles métier qui dépendent du règlement
(âge, sexe, poids) : elles sont décrites dans le
[guide de préparation d'une compétition](../user-guides/preparer-une-competition.md).

## Migrations

* `20261211120000_init` : création des 44 tables, des types énumérés, des index
  et des clés étrangères (générée par Prisma depuis le schéma).
* `20261211120100_integrity_rules` : règles de la phase 1 ci-dessus (SQL écrit à la main).
* `20261211150000_phase2_competitions` : règles de la phase 2 ci-dessus (SQL écrit
  à la main, sans changement de tables).
* `20261211180000_phase3_sanda` : colonnes et table du module Sanda (générées
  par Prisma) et règles de la phase 3 ci-dessus (SQL écrit à la main).
* `20261212220000_phase4_taolu` : colonnes du module Taolu (générées par
  Prisma) et règles de la phase 4 ci-dessus (SQL écrit à la main).

Commandes :

```bash
pnpm db:migrate        # applique les migrations en attente (production)
pnpm db:migrate:dev    # crée une nouvelle migration après modification du schéma (développement)
pnpm db:seed           # permissions, rôles système, compte administrateur initial
```

Le seed est **idempotent** : il peut être relancé sans risque. Il ne crée
**aucune donnée sportive fictive** (ni athlète, ni club, ni compétition).
