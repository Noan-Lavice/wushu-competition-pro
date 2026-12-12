# Rôles et permissions

> Source de vérité : `packages/shared/src/permissions.ts` et
> `packages/shared/src/roles.ts`. Les tableaux ci-dessous en sont générés.
> Le seed (`pnpm db:seed`) recopie ces définitions en base à chaque exécution.

## Principes

1. **Une permission = une action précise** (par exemple `weighins.record`,
   « enregistrer une pesée »). Les rôles sont des ensembles de permissions.
2. **Portée d'une attribution.** Un rôle est attribué à un compte :
   * **globalement** (toutes les compétitions) ;
   * pour **une compétition** ;
   * pour **une aire** d'une compétition.

   Chaque rôle système limite les portées possibles (un juge Taolu ne peut pas
   être attribué globalement, par exemple).
3. **Règle de l'aire.** Une attribution sur une aire donne ses permissions sur
   cette aire. Au niveau de la compétition, elle ne donne que les permissions de
   **lecture** (`*.read`) : un juge de l'aire 1 voit le programme, mais ne peut
   rien saisir sur l'aire 2.
4. **Pas d'escalade.** Pour attribuer un rôle, il faut :
   * détenir `roles.assign` dans la portée visée ;
   * détenir soi-même **toutes les permissions sensibles** du rôle attribué.

   Un organisateur peut donc nommer des juges et des secrétaires, mais pas un
   administrateur général.
5. **Administrateur général.** Seul un administrateur général peut créer,
   modifier ou désactiver un compte administrateur. Le dernier administrateur
   actif ne peut être ni désactivé ni privé de son rôle.
6. **Rôles système immuables.** Les 12 rôles système ne se modifient pas ; on
   peut créer des **rôles personnalisés** à partir des permissions existantes.
7. **Contrôle côté serveur.** Chaque route de l'API déclare la permission
   requise. L'interface masque les menus inutiles, mais c'est le serveur qui
   décide (test de bout en bout : un compte « Consultation seule » reçoit 403
   sur `/api/users`).

## Les 12 rôles système

### Administrateur général (`ADMIN`)

Accès complet au serveur, aux comptes, aux appareils et aux sauvegardes.

* Portées possibles : global
* Permissions : `system.admin`

### Organisateur (`ORGANIZER`)

Administre une ou plusieurs compétitions de bout en bout.

* Portées possibles : global, compétition
* Permissions : `competitions.read`, `arenas.read`, `brackets.read`, `matches.read`, `taolu.read`, `results.read`, `rules.read`, `display.read`, `users.read`, `users.manage`, `roles.read`, `roles.assign`, `audit.read`, `devices.read`, `devices.manage`, `competitions.create`, `competitions.manage`, `competitions.archive`, `clubs.read`, `clubs.manage`, `athletes.read`, `athletes.manage`, `athletes.import`, `athletes.personal_data`, `registrations.read`, `registrations.manage`, `registrations.validate`, `categories.manage`, `weighins.read`, `weighins.record`, `weighins.authorize_reweigh`, `arenas.manage`, `brackets.manage`, `brackets.draw`, `matches.manage`, `matches.result.validate`, `taolu.manage`, `taolu.scores.validate`, `results.publish`, `rankings.compute`, `display.manage`, `data.export`

### Directeur de compétition (`COMPETITION_DIRECTOR`)

Pilote le déroulement sportif : aires, tableaux, combats, passages et résultats.

* Portées possibles : compétition
* Permissions : `competitions.read`, `arenas.read`, `brackets.read`, `matches.read`, `taolu.read`, `results.read`, `rules.read`, `display.read`, `users.read`, `roles.read`, `audit.read`, `devices.read`, `competitions.manage`, `clubs.read`, `athletes.read`, `registrations.read`, `weighins.read`, `weighins.authorize_reweigh`, `arenas.manage`, `brackets.manage`, `brackets.draw`, `matches.manage`, `matches.result.validate`, `taolu.manage`, `taolu.scores.validate`, `results.publish`, `rankings.compute`

### Responsable d’aire (`ARENA_MANAGER`)

Gère les rencontres et les passages de son aire.

* Portées possibles : aire, compétition
* Permissions : `competitions.read`, `arenas.read`, `brackets.read`, `matches.read`, `taolu.read`, `results.read`, `rules.read`, `display.read`, `matches.manage`, `matches.timer.control`, `taolu.manage`, `taolu.performance.control`

### Responsable de pesée (`WEIGHIN_OFFICER`)

Enregistre les pesées officielles Sanda.

* Portées possibles : compétition
* Permissions : `competitions.read`, `athletes.read`, `clubs.read`, `registrations.read`, `weighins.read`, `weighins.record`

### Arbitre central (`CENTRAL_REFEREE`)

Valide les événements des combats Sanda ; juge-arbitre en Taolu (déductions, contrôle des notes).

* Portées possibles : aire, compétition
* Permissions : `competitions.read`, `arenas.read`, `brackets.read`, `matches.read`, `taolu.read`, `results.read`, `rules.read`, `display.read`, `matches.events.record`, `matches.events.validate`, `taolu.deductions.record`, `taolu.scores.review`

### Juge Taolu (`TAOLU_JUDGE`)

Saisit ses notes, uniquement sur les passages de son affectation.

* Portées possibles : aire, compétition
* Permissions : `competitions.read`, `arenas.read`, `taolu.read`, `taolu.scores.submit`

### Juge Sanda (`SANDA_JUDGE`)

Saisit ses décisions, uniquement sur les combats de son affectation.

* Portées possibles : aire, compétition
* Permissions : `competitions.read`, `arenas.read`, `matches.read`, `matches.judge.decision`

### Secrétaire de table (`TABLE_SECRETARY`)

Tient le chronomètre et la feuille de match, ou conduit les passages Taolu, sur son aire.

* Portées possibles : aire, compétition
* Permissions : `competitions.read`, `arenas.read`, `brackets.read`, `matches.read`, `taolu.read`, `results.read`, `rules.read`, `display.read`, `matches.timer.control`, `matches.events.record`, `taolu.performance.control`, `taolu.deductions.record`

### Responsable des résultats (`RESULTS_MANAGER`)

Contrôle, publie et exporte les résultats et classements.

* Portées possibles : global, compétition
* Permissions : `competitions.read`, `arenas.read`, `brackets.read`, `matches.read`, `taolu.read`, `results.read`, `rules.read`, `display.read`, `clubs.read`, `athletes.read`, `registrations.read`, `results.publish`, `rankings.compute`, `data.export`

### Responsable du tableau public (`DISPLAY_MANAGER`)

Configure les écrans publics.

* Portées possibles : global, compétition
* Permissions : `competitions.read`, `arenas.read`, `results.read`, `display.read`, `display.manage`

### Consultation seule (`VIEWER`)

Consulte les informations sans rien modifier.

* Portées possibles : global, compétition, aire
* Permissions : `competitions.read`, `arenas.read`, `brackets.read`, `matches.read`, `taolu.read`, `results.read`, `rules.read`, `display.read`

## Liste des permissions

Une permission **sensible** ne peut être transmise que par quelqu'un qui la
détient lui-même.

| Code | Module | Permission | Sensible |
|---|---|---|---|
| `system.admin` | system | Administration générale | oui |
| `system.settings` | system | Paramètres du serveur | oui |
| `users.read` | users | Consulter les comptes |  |
| `users.manage` | users | Gérer les comptes | oui |
| `roles.read` | users | Consulter les rôles |  |
| `roles.manage` | users | Gérer les rôles personnalisés | oui |
| `roles.assign` | users | Attribuer des rôles | oui |
| `sessions.manage` | users | Gérer les sessions | oui |
| `audit.read` | users | Consulter les journaux | oui |
| `devices.read` | devices | Consulter les appareils |  |
| `devices.manage` | devices | Gérer les appareils | oui |
| `competitions.read` | competitions | Consulter les compétitions |  |
| `competitions.create` | competitions | Créer des compétitions |  |
| `competitions.manage` | competitions | Administrer une compétition |  |
| `competitions.archive` | competitions | Clôturer et archiver | oui |
| `clubs.read` | athletes | Consulter clubs et fédérations |  |
| `clubs.manage` | athletes | Gérer clubs et fédérations |  |
| `athletes.read` | athletes | Consulter les athlètes |  |
| `athletes.manage` | athletes | Gérer les athlètes | oui |
| `athletes.import` | athletes | Importer des athlètes | oui |
| `athletes.personal_data` | athletes | Données personnelles | oui |
| `athletes.anonymize` | athletes | Anonymiser | oui |
| `registrations.read` | registrations | Consulter les inscriptions |  |
| `registrations.manage` | registrations | Gérer les inscriptions |  |
| `registrations.validate` | registrations | Valider les inscriptions |  |
| `categories.manage` | registrations | Gérer les catégories |  |
| `weighins.read` | registrations | Consulter les pesées |  |
| `weighins.record` | registrations | Enregistrer les pesées |  |
| `weighins.authorize_reweigh` | registrations | Autoriser une nouvelle pesée |  |
| `arenas.read` | arenas | Consulter les aires |  |
| `arenas.manage` | arenas | Gérer les aires |  |
| `brackets.read` | arenas | Consulter les tableaux |  |
| `brackets.manage` | arenas | Gérer les tableaux |  |
| `brackets.draw` | arenas | Effectuer les tirages |  |
| `matches.read` | sanda | Consulter les combats |  |
| `matches.manage` | sanda | Gérer les combats |  |
| `matches.timer.control` | sanda | Piloter le chronomètre |  |
| `matches.events.record` | sanda | Saisir les événements |  |
| `matches.events.validate` | sanda | Valider les événements |  |
| `matches.judge.decision` | sanda | Décision de juge |  |
| `matches.result.validate` | sanda | Valider un résultat | oui |
| `taolu.read` | taolu | Consulter les passages |  |
| `taolu.manage` | taolu | Gérer les passages |  |
| `taolu.scores.submit` | taolu | Saisir une note |  |
| `taolu.scores.validate` | taolu | Valider les notes | oui |
| `taolu.performance.control` | taolu | Conduire les passages |  |
| `taolu.deductions.record` | taolu | Saisir les déductions du juge-arbitre |  |
| `taolu.scores.review` | taolu | Contrôler les notes des juges | oui |
| `results.read` | results | Consulter les résultats |  |
| `results.publish` | results | Publier les résultats | oui |
| `rankings.compute` | results | Calculer les classements |  |
| `rules.read` | rules | Consulter les règlements |  |
| `rules.manage` | rules | Gérer les règlements | oui |
| `rules.validate` | rules | Valider un règlement | oui |
| `display.read` | display | Consulter l’affichage |  |
| `display.manage` | display | Gérer l’affichage |  |
| `backups.manage` | data | Gérer les sauvegardes | oui |
| `backups.restore` | data | Restaurer une sauvegarde | oui |
| `data.export` | data | Exporter les données | oui |

Les permissions des modules compétitions, athlètes, clubs, inscriptions,
catégories, pesées, aires et règlements sont utilisées depuis la phase 2, celles
du module Sanda depuis la phase 3, celles des modules Taolu et résultats depuis
la phase 4. Celles des modules affichage et données sont **déjà définies et
attribuées** aux rôles ; leurs écrans et routes arrivent dans les phases 6 et 7.

### Précisions apportées par la phase 2

* **Attribution depuis l'interface** : la fiche d'un compte permet de choisir la
  portée (globale, une compétition, une aire), puis le rôle (seuls les rôles
  autorisés pour cette portée sont proposés), la compétition et l'aire.
* **Données personnelles des athlètes** (`athletes.personal_data`) : date de
  naissance complète, licence, nationalité et notes. Sans cette permission,
  seule l'année de naissance est transmise par le serveur. La permission
  limitée à une compétition ne vaut que pour les athlètes inscrits à cette
  compétition.
* **Annuaire des athlètes** : un compte qui ne fait que consulter les athlètes
  (`athletes.read`) dans une compétition ne voit que les athlètes inscrits à
  cette compétition. Un compte qui peut gérer des athlètes (`athletes.manage`)
  voit tout l'annuaire, pour retrouver un athlète existant au lieu d'en créer un
  doublon, mais toujours sans les données personnelles s'il n'en a pas la
  permission.
* **Coordonnées des clubs** : le nom, l'e-mail et le téléphone du contact d'un
  club ne sont transmis qu'aux comptes qui ont `clubs.manage`.
* **Règlements** : par défaut, seul l'administrateur général a `rules.manage`
  (saisir une version) et `rules.validate` (la valider ou la retirer).
  L'organisateur n'a que `rules.read`. Si l'organisateur doit saisir les
  règlements, créez un rôle personnalisé ou attribuez ces permissions.
* **Clôture et archivage** d'une compétition (`competitions.archive`) : permission
  distincte de `competitions.manage`.
* **Repesée** (`weighins.authorize_reweigh`) : un responsable de pesée enregistre
  la première pesée ; une nouvelle pesée du même athlète doit être faite par une
  personne qui a cette permission (directeur de compétition, organisateur,
  administrateur par défaut).

### Précisions apportées par la phase 3 (Sanda)

Chaque action d'un combat est contrôlée **sur l'aire du combat** : un rôle
attribué pour une aire ne vaut que sur cette aire ; un rôle de compétition vaut
sur toutes ses aires.

| Action | Permission | Rôles qui l'ont par défaut |
|---|---|---|
| Voir les tableaux | `brackets.read` | tous les rôles qui consultent la compétition |
| Tirer au sort, refaire un tirage | `brackets.draw` | directeur de compétition, organisateur, administrateur |
| Échanger deux positions, supprimer un tableau | `brackets.manage` | idem |
| Voir les combats, suivre un combat en direct | `matches.read` | tous les officiels, consultation seule |
| Programmer les combats, changer l'ordre | `matches.manage` | responsable d'aire, directeur, organisateur |
| Piloter le chronomètre | `matches.timer.control` | secrétaire de table, responsable d'aire |
| Saisir les événements de l'arbitre ou de la table | `matches.events.record` | secrétaire de table, arbitre central |
| Valider, refuser ou annuler un événement ; arrêter le combat sur décision | `matches.events.validate` | arbitre central |
| Saisir comme juge de côté (sur sa seule feuille) | `matches.judge.decision` + siège dans le jury du combat | juge Sanda |
| Valider ou corriger un résultat ; arrêter le combat sur décision | `matches.result.validate` | directeur de compétition, organisateur |
| Publier un résultat validé | `results.publish` | responsable des résultats, directeur, organisateur |
| Composer le jury d'une aire | `arenas.manage` | directeur, organisateur |

L'administrateur général a toutes les permissions. La liste des comptes
proposée dans la fenêtre « Jury » demande `users.read` (directeur,
organisateur, administrateur).

Un compte placé dans le jury d'une aire doit aussi avoir le rôle
correspondant (sinon la fenêtre « Jury » l'indique « rôle manquant »). Un
juge ne peut saisir que s'il occupe un siège dans le jury **recopié au début
du combat**. Chacun peut annuler sa propre saisie tant qu'elle n'a pas été
traitée par l'arbitre.

### Précisions apportées par la phase 4 (Taolu et résultats)

Comme en Sanda, chaque action d'un passage est contrôlée **sur l'aire du
passage**.

| Action | Permission | Rôles qui l'ont par défaut |
|---|---|---|
| Voir les passages, la fiche d'un passage, le programme | `taolu.read` | tous les rôles qui consultent la compétition |
| Établir l'ordre de passage, placer les passages au programme, changer leur ordre | `taolu.manage` | responsable d'aire, directeur, organisateur |
| Appeler, commencer, terminer un passage ; déclarer un non-partant ; annuler un départ | `taolu.performance.control` | secrétaire de table, responsable d'aire |
| Saisir une note (sur son seul siège) | `taolu.scores.submit` + siège dans le jury du passage | juge Taolu |
| Appliquer ou annuler une déduction du juge-arbitre | `taolu.deductions.record` | arbitre central (juge-arbitre), secrétaire de table |
| Renvoyer la note d'un juge pour une nouvelle saisie | `taolu.scores.review` | arbitre central (juge-arbitre) |
| Valider la note d'un passage, la rouvrir pour correction | `taolu.scores.validate` | directeur de compétition, organisateur |
| Publier la note d'un passage, publier un classement | `results.publish` | responsable des résultats, directeur, organisateur |
| Consulter les résultats et classements | `results.read` | tous les rôles qui consultent la compétition |
| Composer le jury d'une aire (groupe de juges et siège) | `arenas.manage` | directeur, organisateur |

Un juge ne voit que sa propre note tant que le passage n'est pas noté : les
notes des autres juges et le calcul lui sont cachés par le serveur. Le
juge-arbitre du jury d'une aire est placé avec la fonction « Juge-arbitre
Taolu » ; le compte doit avoir le rôle « Arbitre central ».

## Points à valider avec l'organisation

* La répartition exacte des droits entre « Arbitre central », « Juge Sanda » et
  « Secrétaire de table » dépend de l'organisation réelle des aires. Elle est
  modifiable : créez un rôle personnalisé si la répartition par défaut ne
  convient pas.
* Le rôle « Responsable des résultats » peut publier les résultats
  (`results.publish`). Selon votre règlement, cette publication peut exiger une
  double validation : toujours à confirmer. En phase 4, la note d'un passage
  doit d'abord être validée par la direction de compétition avant d'être
  publiée.
* La table peut saisir les déductions du juge-arbitre (sur son indication).
  Si seul le juge-arbitre doit pouvoir le faire, retirez
  `taolu.deductions.record` du rôle « Secrétaire de table ».
