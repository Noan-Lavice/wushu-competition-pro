# Module Taolu — conception (phase 4)

Ce document décrit comment le module Taolu est construit : règles de notation
configurables, ordre de passage, programme des aires, saisie des notes,
calcul, validation, classements et publication des résultats.

Principe constant : **aucune valeur réglementaire n'est écrite dans le
programme.** Structure du jury, bornes des notes, déductions, arrondis,
exclusion des notes extrêmes, pondérations, critères de départage : tout vient
de la version de règlement choisie pour la compétition, saisie et validée par
l'organisation. Les règlements ne suivent pas tous la même structure : le
logiciel ne suppose pas de groupes A, B et C, il décrit le jury par **groupes
de juges** librement définis.

## 1. Règles de notation (version de règlement)

La partie `taolu` du contenu d'une version de règlement est obligatoire pour
valider une version Taolu (avec au moins un groupe de juges). Elle se saisit
dans **Règlements → version → Règles de notation**. Aucun champ n'est
pré-rempli : un champ vide est refusé à l'enregistrement.

### Groupes de juges (`panels`)

Chaque groupe (6 au plus) décrit une partie de la note :

| Champ | Contenu |
|---|---|
| `code`, `label` | code court (ex. `A`, `B`, `C`, ou `J` pour un jury unique) et libellé |
| `judgesCount` | nombre de juges du groupe (1 à 15) ; chaque juge occupe un siège |
| `entry` | façon de saisir : `SCORE` (une note par juge), `COMPONENTS` (plusieurs composantes, additionnées), `DEDUCTIONS` (le juge relève des déductions ; sa note est la note de départ moins ses déductions) |
| `minScore`, `maxScore` | bornes de la note d'un juge ; en saisie par déductions : plancher et note de départ |
| `step` | pas de saisie (ex. 0,01) : une note doit en être un multiple |
| `components` | composantes (code, libellé, minimum, maximum), saisie `COMPONENTS` seulement |
| `deductionTypes` | déductions que les juges peuvent relever (code, libellé, valeur), saisie `DEDUCTIONS` seulement |
| `aggregation` | `AVERAGE` (moyenne des notes retenues), `MEDIAN` (médiane), `SUM` (somme des notes retenues), `AGREEMENT` (une déduction n'est retenue que si au moins `agreementMin` juges l'ont relevée) |
| `dropHighest`, `dropLowest` | nombre de notes hautes et basses écartées (moyenne et somme) |
| `agreementMin` | accord des juges : nombre de juges qui doivent relever la même déduction |
| `rounding` | arrondi de la note du groupe : nombre de décimales (0 à 3) et méthode (`HALF_UP` au plus proche, `HALF_EVEN` au pair le plus proche, `TRUNCATE` troncature) |
| `weight` | coefficient de la note du groupe dans la note finale |

Contrôles de cohérence à l'enregistrement : codes en double, maximum au moins
égal au minimum, pas et coefficient positifs, composantes dont la somme des
maximums dépasse la note maximale du groupe, déductions ou composantes qui ne
correspondent pas au mode de saisie, plus de notes écartées que de juges,
exclusion avec la médiane ou l'accord des juges, critère de départage sur un
groupe inconnu ou qui n'écarte aucune note.

### Juge-arbitre, note finale, départage

| Champ | Contenu |
|---|---|
| `headJudge.required` | un juge-arbitre doit être en place sur l'aire pour commencer un passage |
| `headDeductionTypes` | déductions du juge-arbitre (temps, tenue…), retirées de la note finale |
| `final.rounding` | arrondi de la note finale |
| `final.minimum` | plancher de la note finale (vide : aucun) |
| `ranking.tieBreakers` | critères appliqués dans l'ordre quand deux athlètes ont la même note finale |
| `ranking.unresolvedTie` | égalité qui subsiste : `SHARED` (ex æquo, même rang) ou `DECISION` (la direction de compétition tranche à la publication) |

Critères de départage disponibles :

* `PANEL_HIGHER` : meilleure note d'un groupe ;
* `EXCLUDED_AVERAGE_HIGHER` : meilleure moyenne des notes écartées d'un groupe ;
* `EXCLUDED_LOWEST_HIGHER` / `EXCLUDED_HIGHEST_HIGHER` : meilleure note basse
  (ou haute) écartée ;
* `ALL_SCORES_AVERAGE_HIGHER` : meilleure moyenne de toutes les notes du
  groupe, écartées comprises ;
* `FEWER_HEAD_DEDUCTIONS` : moins de déductions du juge-arbitre.

## 2. Calcul d'une note (`computeTaoluScore`)

Fonction pure du paquet `rules-engine`, utilisée par le serveur, l'interface
(contrôle de la saisie sur le pupitre) et les tests :

1. Pour chaque juge, contrôle de sa saisie (bornes, pas, codes connus) et
   calcul de sa note (note saisie, somme des composantes, ou note de départ
   moins ses déductions, sans descendre sous le plancher).
2. Pour chaque groupe : notes écartées (les plus hautes et les plus basses),
   puis moyenne, médiane, somme, ou déductions retenues par accord des juges ;
   arrondi du groupe ; multiplication par le coefficient.
3. Somme des groupes, moins les déductions du juge-arbitre (non annulées),
   arrondi final, plancher éventuel.
4. Le résultat garde le détail en français de chaque étape (affiché sur la
   fiche du passage) et les valeurs qui servent au départage.

**Calcul exact** : toutes les opérations se font en décimal exact (entiers
mis à l'échelle de 10⁻⁶), avec un arrondi exact des moyennes. Mêmes notes,
même résultat, sans erreur de virgule flottante (par exemple 2,675 arrondi à
2 décimales donne bien 2,68 au plus proche).

**Jeux de données de référence** : `packages/rules-engine/fixtures/taolu/`
contient des jeux de notes avec le résultat attendu, calculé à la main et
vérifié par les tests (`taolu-fixtures.test.ts`). Ce sont des **jeux de test
fabriqués** (`"officiel": false`) : il n'existe pas encore de jeu officiel
validé. Le format est décrit dans le `README.md` du dossier : un jeu officiel
(feuille de notes d'une vraie compétition et résultat publié) pourra y être
ajouté tel quel.

## 3. Ordre de passage et programme

* Un passage par inscription validée de la catégorie, créé quand l'ordre de
  passage est établi (compétition « inscriptions clôturées » ou « en cours »).
* Trois méthodes : **tirage au sort** (graine conservée : la même graine
  redonne le même ordre), **ordre des dossards**, **ordre saisi** à la main.
* L'ordre peut être refait ou supprimé tant qu'aucun passage n'a commencé
  (journalisé avec l'ancienne et la nouvelle méthode et graine).
* Les passages sont placés sur les aires (en fin de programme, dans l'ordre de
  passage), puis réordonnés ; un passage commencé ne change plus d'aire.
* Le passage **actuel** d'une aire est celui en cours ou en notation, sinon le
  prochain à appeler : c'est lui que suivent les pupitres des juges. Après la
  notation, un pupitre **reste sur le passage noté** (le juge voit sa note
  reçue, ou le renvoi du juge-arbitre) jusqu'à ce que la table appelle ou
  commence le passage suivant ; le juge peut aussi afficher le suivant
  lui-même (« Passage suivant »).

## 4. Déroulement d'un passage

| État | Signification | Actions |
|---|---|---|
| `SCHEDULED` | programmé | appeler, commencer, non partant |
| `CALLED` | athlète appelé | commencer, non partant |
| `IN_PROGRESS` | en cours | fin du passage, annuler le départ (tant qu'aucune note ni déduction n'est saisie) ; les juges peuvent déjà noter |
| `SCORING` | notation | les juges notent ; le juge-arbitre peut renvoyer une note |
| `SCORED` | noté | toutes les notes attendues sont arrivées : la note finale est calculée automatiquement ; validation |
| `VALIDATED` | validé | publication, réouverture motivée |
| `PUBLISHED` | publié | réouverture motivée |
| `DID_NOT_START` | non partant (motif) | rétablir (motif) |

* **Commencer** demande : compétition « en cours », pas d'autre passage en
  cours sur l'aire, jury complet (chaque siège de chaque groupe, et le
  juge-arbitre si le règlement l'exige). Le jury de l'aire est alors **recopié**
  dans le passage, avec la version de règlement : il ne change plus.
* **Notes des juges** : chaque juge note depuis son siège (groupe + numéro).
  Une nouvelle note remplace la précédente (l'ancienne reste, « remplacée »).
  Un renvoi avec le même identifiant d'envoi (`clientEventId`) n'est enregistré
  qu'une fois. Les saisies simultanées sont traitées une par une, sans perte.
* **Renvoi au juge** : le juge-arbitre renvoie une note (motif obligatoire) ;
  le passage repasse en notation jusqu'à la nouvelle note.
* **Déductions du juge-arbitre** : ajoutées ou annulées jusqu'à la validation ;
  une déduction annulée reste visible.
* **Validation** (direction de compétition) : les notes en vigueur deviennent
  « retenues », la note finale et le détail du calcul sont figés, une
  révision du résultat est créée.
* **Réouverture** (motif d'au moins 5 caractères) : retour à « noté » ; après
  correction, la nouvelle validation crée une nouvelle révision. L'historique
  garde chaque révision, son auteur, son motif et sa note.

**Confidentialité des notes** : le temps réel ne transporte **aucune note**,
seulement « ce passage a changé » ; chaque écran relit l'état avec ses
propres droits. Un juge ne reçoit que sa propre note tant que le passage n'est
pas noté (le juge-arbitre, la table et la direction voient tout).

## 5. Classements

* **Taolu** : note finale décroissante, puis critères de départage du
  règlement. Les égalités restantes sont ex æquo ou attendent une décision de
  la direction de compétition, donnée au moment de la publication (ordre des
  athlètes à égalité) et tracée avec son motif. Non partants et passages non
  validés ne sont pas classés.
* **Sanda** : d'après le tableau (podium de l'élimination directe, classement
  de la poule ; égalité de poule à trancher à la publication).
* **Publication** : chaque publication enregistre une **nouvelle version** du
  classement (ajout seul ; les versions précédentes restent), avec révision et
  journal. Un classement publié qui ne correspond plus aux résultats (après
  une correction) est signalé « plus à jour ».
* **Médailles** : 1er or, 2e argent, 3e bronze ; les ex æquo partagent la
  médaille. Le tableau des médailles par club est calculé sur les dernières
  versions publiées, trié par or, puis argent, puis bronze (usage courant, à
  confirmer).
* **Vues** : par catégorie (officiel et provisoire), podiums, médailles par
  club, résultats par athlète ; filtres par discipline et par sexe. Page
  imprimable (mise en page d'impression dédiée).

## 6. Protections en base de données

Migration `20261212220000_phase4_taolu` :

* une note de juge n'est jamais supprimée ni réécrite : seuls son statut et le
  motif du renvoi changent, et une note remplacée ou renvoyée ne change plus ;
* une seule note en vigueur par siège et par passage (index unique partiel) ;
* composantes de note et classements publiés : ajout seul ;
* une déduction n'est jamais supprimée : elle peut seulement être annulée, une
  fois ;
* compétition archivée : passages, notes, déductions et classements en
  lecture seule ;
* un siège par groupe et par aire (`arena_id, function, panel_group, seat`).

## 7. Fichiers principaux

| Rôle | Fichier |
|---|---|
| Règles, calcul, classement, tirage | `packages/rules-engine/src/taolu.ts`, `rankings.ts` |
| Jeux de référence | `packages/rules-engine/fixtures/taolu/` |
| Schémas des requêtes | `packages/validation/src/taolu.ts` |
| Types de réponse | `packages/types/src/phase4.ts` |
| Ordre de passage, programme | `apps/server/src/taolu/taolu-programme.service.ts` |
| Passage en direct | `apps/server/src/taolu/performance-live.service.ts` |
| Classements | `apps/server/src/rankings/` |
| Écrans | `apps/web/src/components/taolu/`, `components/results/`, `components/rules/taolu-rules-editor.tsx` |
