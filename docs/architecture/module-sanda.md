# Module Sanda — conception (phase 3)

Ce document décrit comment le module Sanda est construit : règlement
configurable, tableaux et tirages, combats, chronomètre officiel, saisie des
événements, calcul et validation des résultats.

Principe constant : **aucune valeur réglementaire n'est écrite dans le
programme.** Durées, nombre de rounds, points, pénalités, limites, critères de
départage : tout vient de la version de règlement choisie pour la compétition,
saisie et validée par l'organisation.

## 1. Règlement Sanda (version de règlement)

La partie `sanda` du contenu d'une version de règlement est obligatoire pour
valider une version Sanda. Elle contient :

| Élément | Contenu |
|---|---|
| `timing` | nombre de rounds, durée d'un round, durée du repos (secondes) |
| `timingOverrides` | durées ou nombre de rounds différents pour une catégorie d'âge (ex. jeunes) |
| `judging.mode` | `JUDGES` : chaque juge de côté tient sa propre feuille ; `TABLE` : une seule feuille tenue par la table |
| `judging.judgesCount` | nombre de juges de côté (mode `JUDGES`) |
| `eventTypes` | événements saisissables (code, libellé, nature, qui le saisit, points, bénéficiaire, validation par l'arbitre, limite) |
| `decision.unit` | `ROUND` : le combat se gagne aux rounds ; `MATCH` : au total des points du combat |
| `decision.roundsToWin` | rounds gagnés qui donnent la victoire (fin anticipée), mode `ROUND` |
| `decision.extraRounds` | rounds supplémentaires possibles en cas d'égalité |
| `decision.roundTieBreakers` / `decision.matchTieBreakers` | critères de départage, dans l'ordre |
| `decision.extraRoundBeforeTieBreakers` | en cas d'égalité, round supplémentaire avant (ou après) les critères du combat |
| `bracket.thirdPlace` | `MATCH` : combat pour la 3e place ; `SHARED` : deux médailles de bronze ; `NONE` : pas de 3e place |

Ces règles se saisissent dans **Règlements → version → Règles de combat**.
Aucun champ n'est pré-rempli : un champ vide est refusé à l'enregistrement.

Nature d'un événement (`kind`) :

* `SCORE` : action qui rapporte des points (au bénéficiaire choisi) ;
* `PENALTY` : avertissement, faute… (points en général donnés à l'adversaire) ;
* `COUNT` : comptage, chute… (points éventuels) ;
* `INFO` : événement noté sans effet sur le score.

Qui saisit (`enteredBy`) : `JUDGE` (juge de côté, compté sur sa seule feuille)
ou `REFEREE` (arbitre central ou table, compté sur toutes les feuilles).

Limite (`limit`) : « au-delà de N par round / par combat, l'athlète perd le
combat (victoire technique ou disqualification de l'adversaire) ».
Exemple d'usage possible : nombre de comptages. La valeur et la conséquence
sont celles de votre règlement.

Critères de départage disponibles :

* `FEWER_EVENTS` (code d'événement) : avantage à celui qui en a le moins ;
* `MORE_EVENTS` (code d'événement) : avantage à celui qui en a le plus ;
* `MORE_POINTS` : avantage au plus grand total de points ;
* `LIGHTER_WEIGHT` : avantage au plus léger à la pesée officielle.

Si tous les critères laissent l'égalité, le résultat est **« décision
requise »** : la personne qui valide le résultat choisit le vainqueur
(victoire par décision), avec un motif obligatoire.

## 2. Calcul du vainqueur

Mode `TABLE` : une seule feuille. Mode `JUDGES` : une feuille par juge, qui
reçoit ses propres événements `JUDGE` et tous les événements `REFEREE`.

* Unité `ROUND` : à la fin de chaque round, chaque feuille désigne rouge,
  bleu ou égalité ; le round revient au coin qui a le plus de voix (mode
  `TABLE` : une seule voix). Égalité de voix : critères de départage du round,
  sinon round nul. Le combat s'arrête dès qu'un coin atteint `roundsToWin`.
  Après les rounds prévus, le coin qui a gagné le plus de rounds l'emporte ;
  sinon round supplémentaire (si prévu), puis critères du combat, puis
  décision requise.
* Unité `MATCH` : chaque feuille compare les totaux du combat ; même suite.
* Une limite atteinte termine le combat immédiatement.
* Décisions manuelles (arbitre ou direction) : victoire technique, abandon,
  disqualification, forfait, décision — toujours avec motif.

Seuls les événements actifs comptent : enregistrés (si l'événement ne demande
pas de validation) ou validés. Un événement annulé ou refusé reste dans
l'historique.

## 3. Chronomètre officiel

Le temps est calculé **uniquement par le serveur**. L'état (phase, round,
temps écoulé accumulé, instant de démarrage serveur) est enregistré en base à
chaque action et diffusé à tous les appareils du combat. Chaque appareil
affiche le temps à partir de cet état et de son décalage d'horloge mesuré avec
le serveur ; il ne compte jamais seul.

Phases : `READY` (prêt pour le round) → `RUNNING` / `PAUSED` (round) →
`REST` (repos) → `READY` (round suivant)… → `ENDED`.

Actions : démarrer, pause (avec motif libre facultatif), reprendre,
fin de round anticipée, corriger le temps, réinitialiser le round. La fin de
round et la fin du repos sont déclenchées par le serveur à l'heure exacte.
Chaque action est inscrite dans la chronologie du combat.

Redémarrage du serveur : un chronomètre qui tournait est remis **en pause**,
avec le temps estimé jusqu'au redémarrage, et signalé « à vérifier » à la
table.

## 4. Tableaux et tirage au sort

* Formats développés : **élimination directe** (avec ou sans combat pour la
  3e place, ou deux médailles de bronze) et **poule unique** (chacun contre
  chacun). Les formats combinés (poules puis élimination) et phases
  qualificatives ne sont pas encore développés.
* Participants : inscriptions validées de la catégorie ; pour le Sanda, pesée
  conforme exigée (option).
* Tirage : graine aléatoire conservée avec le tableau. Le même tirage peut être
  rejoué à l'identique à partir de la graine et de la liste des participants.
* Têtes de série : placées aux positions standard (1 en haut, 2 en bas, 3 et 4
  dans les quarts opposés…). Les exemptions vont aux têtes de série.
* Séparation des clubs (option) : le tirage évite, si possible, deux athlètes
  du même club dans un même combat du premier tour. Limite : un athlète
  exempté au premier tour peut retrouver au deuxième tour un athlète de son
  club (la séparation ne regarde pas au-delà du premier tour).
* Modification manuelle : échange de deux positions tant qu'aucun combat du
  tableau n'a commencé ; chaque modification est journalisée.
* Nouveau tirage possible tant qu'aucun combat n'a commencé.

## 5. Combats, jury et programme

* Numéro unique dans la compétition, attribué à la création du tableau.
* Programme : chaque combat est placé sur une aire, dans un ordre modifiable.
* Jury d'une aire : arbitre central, juges de côté (sièges 1 à N), secrétaire
  de table. Ce sont des comptes utilisateurs ; il faut aussi leur attribuer le
  rôle correspondant sur l'aire ou la compétition. Au démarrage d'un combat, le
  jury de l'aire est recopié sur le combat (il ne change plus ensuite).
* Un juge ne peut saisir que sur les combats où il occupe un siège.
* Statuts : programmé → prêt → en cours → terminé → validé → publié (ou
  annulé).
* Validation du résultat : le vainqueur passe au combat suivant (et le perdant
  d'une demi-finale au combat pour la 3e place s'il existe). Une révision
  immuable du résultat est enregistrée.
* Correction d'un résultat validé : motif obligatoire, nouvelle révision,
  journal d'audit ; refusée si le combat suivant a déjà commencé.

* Combat en cours d'une aire : le combat « en cours » ou, à défaut, le premier
  combat « prêt » dans l'ordre du programme. Les pupitres des juges le suivent
  automatiquement.
* Classement : calculé à la demande à partir des combats validés (podium d'un
  tableau à élimination, classement d'une poule par victoires puis
  confrontation directe entre deux athlètes). Il n'est pas encore enregistré
  dans la table des classements (prévu avec les résultats en phase 4). Une
  égalité de poule que ces critères ne tranchent pas est signalée et laissée à
  l'organisateur.

## 6. Écrans

* **Feuille de combat** (`/combats/fiche/`) pour la table, l'arbitre et la
  direction : chronomètre et ses commandes, saisie des événements de
  l'arbitre ou de la table, validation des événements, feuilles de pointage,
  liste des événements, journal du chronomètre, décision manuelle, validation,
  publication et correction du résultat. Chaque bouton n'apparaît qu'avec la
  permission correspondante sur l'aire.
* **Pupitre de juge** (`/pupitre/`), plein écran, pour tablette ou
  téléphone : gros boutons rouge / bleu des événements « juge » du règlement,
  points de sa propre feuille pour le round en cours, annulation de ses
  dernières saisies. Une saisie qui n'atteint pas le serveur (Wi-Fi coupé)
  reste en file et est renvoyée avec le même identifiant ; la file est perdue
  si l'on ferme la page. Il remplace provisoirement l'application mobile
  (phase 5).
* Fiche de compétition : onglets **Tableaux** (tirage, échange de positions,
  tableau, podium) et **Programme** (répartition sur les aires, ordre de
  passage) ; bouton **Jury** sur chaque aire.

## 7. Temps réel

Canal Socket.IO existant (`/realtime`). Un appareil rejoint un combat
(`match:join`) ou une aire (`arena:join`) après contrôle de ses droits ; il
reçoit l'état complet (`match:state`) à chaque changement. Les commandes
(chronomètre, événements, résultats) passent par l'API REST, ce qui garde les
contrôles de droits et l'audit au même endroit ; chaque événement porte un
identifiant unique côté client pour que l'envoi soit idempotent.

Les écrans de tableaux et de programme rejoignent le salon de la compétition
(`competition:join`) et se rechargent à chaque `matches:changed`. Après une
coupure, l'appareil rejoint à nouveau ses salons et recharge l'état complet.

Tous les appareils d'un combat reçoivent l'état complet, y compris les
feuilles des autres juges ; le pupitre n'affiche que la feuille du juge. Si
votre règlement exige que les juges ne puissent pas voir les autres feuilles
même techniquement, l'état envoyé aux juges devra être filtré (point à
valider).
