# Rapport de fin de phase 3 — Sanda

Date : 11 décembre 2026 · Branche : `phase-3-sanda` · Version : 0.3.0

## 1. Ce qui a été développé

**Moteur de règles (paquet `rules-engine`)**

* **Règles de combat** dans une version de règlement Sanda : durées (et
  durées propres à une catégorie d'âge), mode de jugement (une feuille par juge
  de côté ou feuille unique de la table), types d'événements (points, à qui ils
  vont, qui les saisit, validation par l'arbitre, limite qui fait perdre le
  combat), règle de décision (aux rounds ou au total, vote des feuilles, rounds
  gagnés, rounds supplémentaires, critères de départage), 3e place. **Aucune
  valeur par défaut** ; une version Sanda ne se valide pas sans ces règles.
* **Calcul du vainqueur** (fonction pure) : feuilles de chaque juge, vainqueur
  de chaque round, fin anticipée, round supplémentaire, départages, limite
  atteinte, ou « décision requise » quand le règlement ne tranche pas.
* **Chronomètre officiel** : machine à états (prêt, en marche, arrêt, repos,
  terminé) calculée avec l'heure du serveur, correction du temps, remise à
  zéro du round, reprise après redémarrage.
* **Tirage au sort reproductible** (graine conservée), placement des têtes de
  série, exemptions, séparation des clubs au premier tour, élimination directe
  (3e place : combat, deux bronzes ou aucune), poule unique et son classement.

**Base de données** — migration `20261211180000_phase3_sanda` : chronomètre,
jury recopié et détail du calcul sur chaque combat, progression du vainqueur
et du perdant, siège des juges, journal du chronomètre (table nouvelle), et
règles de protection : événements jamais supprimés, journal du chronomètre en
ajout seul, un siège par juge et par aire, compétition archivée en lecture
seule jusque dans les combats.

**Serveur** — 22 routes nouvelles ([API phase 3](../api/api-phase-3.md)) et
temps réel :

* tableaux : tirage, nouveau tirage, échange de positions, suppression
  (tant qu'aucun combat n'a commencé), podium et classement de poule ;
* programme : combats répartis sur les aires, ordre de passage, combat actuel
  de chaque aire ;
* jury de chaque aire (arbitre central, juges de côté avec siège, table) ;
* combat : chronomètre tenu par le serveur (fin du round et du repos à l'heure
  exacte, sans action humaine), saisie des événements (sans doublon en cas de
  renvoi), validation par l'arbitre, décisions (technique, abandon,
  disqualification, forfait, décision), validation du résultat (le vainqueur
  avance dans le tableau), publication, correction motivée avec historique ;
* chaque action est contrôlée **sur l'aire du combat** et tracée (journal du
  chronomètre, journal d'audit, révisions du résultat) ;
* état complet du combat diffusé en temps réel à tous les appareils du combat.

**Interfaces**

* **Règlements** : carte « Règles de combat » dans l'éditeur de version.
* **Fiche de compétition** : onglets **Tableaux** (tirage, têtes de série,
  graine, tableau, échange, podium) et **Programme** (aires, ordre) ; bouton
  **Jury** sur chaque aire.
* **Feuille de combat** (table, arbitre, direction) : chronomètre et ses
  commandes, boutons de l'arbitre, événements à valider, feuilles de pointage,
  liste des événements, journal du chronomètre, résultat calculé, validation,
  publication, correction et historique.
* **Pupitre de juge** plein écran (tablette ou téléphone) : suit tout seul le
  combat actuel de l'aire, grands boutons rouge / bleu, sa propre feuille,
  annulation de ses dernières saisies, saisies gardées et renvoyées si le Wi-Fi
  coupe.
* Menu **Sanda** activé : mes aires (pupitre, combat en cours) et compétitions.
* Une seule connexion temps réel par onglet, partagée par tous les écrans ;
  reconnexion et rechargement automatiques.

**Documentation** : [conception du module](../architecture/module-sanda.md),
[API phase 3](../api/api-phase-3.md), guide
[Utiliser le module Sanda](../user-guides/utiliser-le-module-sanda.md), mises à
jour du modèle de données, des rôles et permissions, du plan et du README.

## 2. Ce qui fonctionne réellement

Vérifié par des tests automatiques contre une vraie base PostgreSQL et dans un
vrai navigateur (Chrome), sur Linux :

* saisie des règles de combat dans l'interface : un champ vide est refusé, la
  version se valide une fois complète ;
* tirage d'un tableau de 3 athlètes avec une tête de série (exemptée au premier
  tour), graine affichée ; côté serveur, un tirage rejoué avec la même graine
  donne exactement le même tableau ;
* programme de l'aire, composition du jury (siège déjà occupé refusé) ;
* **un combat complet joué sur six navigateurs en même temps** (table, arbitre,
  trois juges sur leur pupitre, direction de compétition) :
  * démarrage refusé tant que la compétition n'est pas « en cours » ;
  * chronomètre identique sur tous les écrans ;
  * pointage des trois juges, chacun sur sa feuille ;
  * avertissement saisi par la table, compté seulement après validation par
    l'arbitre, sur toutes les feuilles ;
  * fin du repos déclenchée par le serveur ;
  * **coupure réseau** du pupitre du juge 1 : saisie mise en attente, renvoyée
    au retour du réseau, enregistrée une seule fois ;
  * fin du combat aux rounds gagnés, validation, publication ;
  * les pupitres passent d'eux-mêmes au combat suivant ;
  * correction motivée : nouvelle révision, finale mise à jour ;
* côté serveur : fin de round à l'heure exacte sans action de la table,
  chronomètre remis à l'arrêt et signalé après un redémarrage du serveur,
  limite d'événements qui termine le combat, départage au poids, décision
  motivée obligatoire, saisie refusée à un juge sans siège ou hors de son aire,
  événement non supprimable même en SQL direct, tirage refusé avant la clôture
  des inscriptions, nouveau tirage refusé une fois un combat commencé.

Les écrans ont été vérifiés visuellement (captures jointes : tableau,
programme, feuille de combat, pupitre sur tablette ; pupitre aussi vérifié au
format téléphone).

## 3. Tests effectués

| Suite | Commande | Résultat |
|---|---|---|
| Typage de tout le monorepo | `pnpm typecheck` | OK (17 tâches) |
| Tests unitaires | `pnpm test` | **113 réussis** (73 en phase 2) |
| Tests d'intégration (serveur + PostgreSQL 16) | `pnpm test:integration` | **69 réussis** (53 en phase 2) |
| Parcours navigateur (Playwright, Chrome) | `pnpm test:e2e` | **17 réussis** (7 phase 1 + 7 phase 2 + 3 phase 3) |
| Build de production (export statique) | `pnpm build` | OK |

Nouveaux tests unitaires : calcul du vainqueur (rounds, total, départages,
limites, rounds supplémentaires), chronomètre, tirage et tableaux, formulaire
des règles de combat, affichage du chronomètre, schémas des requêtes Sanda.

Les règles utilisées dans les tests (2 rounds de 30 s, 3 juges, points,
avertissement, départage au poids) sont des **valeurs de test**, pas des
règles officielles.

## 4. Problèmes et limites

* **Pas testé sur de vrais appareils ni sous Windows.** Le cahier des charges
  demande de tester le module sur de vrais appareils : ce n'est pas fait. Les
  tests ont tourné sous Linux, dans Chrome, avec plusieurs navigateurs
  simulés et des tailles d'écran de tablette et de téléphone. Un essai sur la
  vraie installation (PC Windows, routeur, tablettes et téléphones des juges)
  reste indispensable avant une compétition.
* **Formats de tableau** : élimination directe et poule unique seulement. Pas
  de poules suivies d'élimination, de phases qualificatives, de repêchage ni
  de plusieurs poules dans une catégorie.
* **Séparation des clubs** limitée au premier tour : un athlète exempté peut
  retrouver un athlète de son club au deuxième tour.
* **Poules** : égalité non tranchée par les victoires et la confrontation
  directe signalée, mais à régler par l'organisateur (pas d'écran pour fixer
  le classement à la main).
* **Classements** calculés à l'affichage, pas encore enregistrés ni
  exportables (prévu avec les résultats en phase 4) ; pas d'impression ni
  d'export PDF des tableaux et feuilles de combat.
* **Athlète absent** : se traite combat par combat (décision « forfait ») ;
  pas de retrait d'un athlète du tableau en une action.
* **Pupitre de juge** : page web en attendant l'application mobile
  (phase 5). Les saisies en attente sont perdues si l'on ferme la page. Le
  pupitre utilise la session du juge, pas encore l'appairage d'appareil.
* **Confidentialité des feuilles** : les appareils d'un combat reçoivent
  l'état complet, y compris les feuilles des autres juges ; le pupitre
  n'affiche que celle du juge (voir point à valider 3).
* **Pas de signal sonore** de fin de round, pas de chronomètre de soins ou de
  comptage séparé (l'arrêt avec motif en tient lieu).
* **Écran public / tableau d'affichage** pour les spectateurs : phase 6.
* **Précision** : l'heure d'un arrêt est celle de la réception par le serveur
  (quelques millisecondes après l'appui sur un réseau local sain) ;
  non mesurée sur un vrai Wi-Fi chargé.
* **Volumétrie** : non mesurée au-delà d'une aire et de quelques combats.
* Toujours pas d'ESLint ni d'intégration continue ; HTTP seulement sur le
  réseau local (limites de la phase 1).

## 5. Ce qui reste à développer

* Phase 4 — Taolu : jurys, notes, déductions, calculs, classements (et
  enregistrement des classements Sanda).
* Phases 5 à 7 : application mobile (remplacera le pupitre web), multi-aires
  et écrans publics, installateur Windows, sauvegardes.
* Améliorations possibles du Sanda (non demandées) : formats combinés,
  retrait d'un athlète, signal sonore, impression des feuilles et tableaux.

## 6. Points à valider avant la phase 4

**Nouveaux (Sanda)**

1. **Règles de combat réelles** : le logiciel n'en contient aucune. Il faut
   saisir celles de votre texte (durées, événements et points, avertissements,
   limites, départages, 3e place). Si vous me transmettez le texte, je peux
   préparer la saisie et lister les points ambigus.
2. **Validation des résultats** : par défaut, le directeur de compétition (et
   l'organisateur) valide les résultats ; le responsable des résultats publie.
   Cela correspond-il à votre organisation ?
3. **Feuilles des autres juges** : faut-il empêcher techniquement un juge de
   recevoir les feuilles des autres juges (aujourd'hui seulement masquées à
   l'écran) ?
4. **Séparation des clubs** : le premier tour suffit-il, ou faut-il l'étendre
   aux tours suivants ?
5. **Égalités en poule** : quels critères après la confrontation directe
   (points marqués, avertissements, poids, tirage) ? Ils pourront devenir des
   critères configurables.
6. **Démarrage d'un combat** : seulement quand la compétition est « en cours »
   et le jury de l'aire complet. Est-ce bien le fonctionnement voulu ?
7. **Pupitre après le combat** : il passe au combat suivant dès la fin du
   combat, sans attendre la validation du résultat. Est-ce bien voulu ?

**Toujours ouverts depuis la phase 2** (sans réponse à ce jour)

8. Valeurs des règlements réels (IWUF ou fédéraux) à saisir dans
   **Règlements**.
9. Calcul de l'âge : âge exact à la date de référence, ou âge atteint dans
   l'année ?
10. Pesée : tolérances et caractère inclusif des bornes de votre texte.
11. Changement de catégorie après une pesée non conforme : autorisé par votre
    règlement ?
12. Qui saisit les règlements : l'administrateur seulement, ou aussi
    l'organisateur ?
13. Dossards : numérotation unique par compétition, la même pour un athlète
    dans plusieurs catégories. Cela vous convient-il ?
