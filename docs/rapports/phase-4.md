# Rapport de fin de phase 4 — Taolu et résultats

Date : 12 décembre 2026 · Branche : `phase-4-taolu` · Version : 0.4.0

## 1. Ce qui a été développé

**Moteur de règles (paquet `rules-engine`)**

* **Règles de notation** dans une version de règlement Taolu : groupes de
  juges (1 à 6 : un jury unique ou A / B / C selon votre texte), nombre de
  juges, coefficient, mode de saisie (une note par juge, composantes,
  déductions relevées par les juges), bornes et pas de saisie, calcul
  (moyenne, médiane, somme, accord des juges), notes hautes et basses
  écartées, arrondis (décimales et méthode), déductions du juge-arbitre,
  arrondi et plancher de la note finale, critères de départage, égalité
  restante (ex æquo ou décision). **Aucune valeur par défaut** ; une version
  Taolu ne se valide pas sans ces règles.
* **Calcul de la note** (fonction pure) en **décimal exact** (aucune erreur de
  virgule) avec le détail en français de chaque étape.
* **Classement** : note finale, puis critères de départage, puis ex æquo ou
  décision ; médailles ; tirage de l'ordre de passage avec graine.
* **Jeux de données de référence** : format décrit et deux jeux vérifiés par
  les tests (voir les limites : ils sont fabriqués, pas officiels).

**Base de données** — migration `20261212220000_phase4_taolu` : méthode et
graine de l'ordre de passage, place au programme, jury recopié au début du
passage, groupe de juges des sièges, auteur et motif de renvoi des notes,
annulation des déductions, auteur des publications. Protections : une note
de juge ne se supprime ni ne se réécrit, une déduction s'annule une seule
fois, un classement publié ne se modifie pas (chaque publication ajoute une
version), un siège par groupe et par aire, une seule note en vigueur par
siège, compétition archivée en lecture seule jusque dans les notes.

**Serveur** — 22 routes nouvelles ([API phase 4](../api/api-phase-4.md)) et
temps réel :

* ordre de passage (tirage au sort rejouable, dossards, saisie), refait ou
  supprimé tant que rien n'a commencé ;
* programme des passages par aire, changement d'ordre, passage actuel ;
* jury par **groupe et siège** selon le règlement ;
* passage : appel, début (bloqué si la compétition n'est pas « en cours »,
  si le jury est incomplet ou si un autre passage est en cours sur l'aire),
  notes simultanées des juges sans doublon, fin, calcul automatique quand
  toutes les notes sont là, déductions et renvoi de note par le juge-arbitre,
  non-partant, validation, publication, réouverture motivée avec historique
  des révisions ;
* **confidentialité** : un juge ne reçoit que sa propre note tant que le
  passage n'est pas noté ; le temps réel ne transporte aucune note ;
* **classements** Taolu et Sanda : calcul, obstacles à la publication,
  décision d'égalité, publication en versions, classement « plus à jour »
  signalé, podiums, médailles par club, résultats par athlète.

**Interfaces**

* **Règlements** : carte « Règles de notation » dans l'éditeur de version.
* **Fiche de compétition** : onglets **Ordre de passage**, **Programme
  Taolu** et **Résultats** ; groupe de juges et siège dans la fenêtre **Jury**.
* **Fiche du passage** (table, juge-arbitre, direction) : état, obstacles au
  départ, notes de chaque juge (écartées, remplacées, renvoyées), calcul
  détaillé, déductions, jury, validation, publication, réouverture,
  historique.
* **Pupitre de notation** plein écran (tablette ou téléphone) : pavé
  numérique, contrôle de la saisie avant envoi, confirmation « Note reçue »,
  envoi gardé et renvoyé si le Wi-Fi coupe, renvoi du juge-arbitre affiché
  avec son motif. Il reste sur le passage noté jusqu'à l'appel du suivant.
* Menus **Taolu** (mes aires, pupitre, passage en cours) et **Résultats**
  (par catégorie, podiums, médailles par club, athlètes ; filtres discipline
  et sexe ; **mise en page d'impression**).

**Documentation** : [conception du module](../architecture/module-taolu.md),
[API phase 4](../api/api-phase-4.md), guide
[Utiliser le module Taolu et les résultats](../user-guides/utiliser-le-module-taolu.md),
mises à jour du modèle de données, des rôles et permissions, du plan et du
README.

## 2. Ce qui fonctionne réellement

Vérifié par des tests automatiques contre une vraie base PostgreSQL et dans un
vrai navigateur (Chrome), sur Linux :

* saisie des règles de notation dans l'interface (jury de 3 juges, note sur
  10 au centième, note haute et note basse écartées, déduction de temps,
  départage), puis validation de la version ;
* ordre de passage tiré au sort dans l'interface, graine affichée ; côté
  serveur, la même graine redonne le même ordre ;
* programme de l'aire et jury par groupe (juge déjà placé refusé) ;
* **un passage complet noté sur six navigateurs en même temps** (direction,
  table, juge-arbitre, trois juges sur leur pupitre) :
  * départ refusé tant que la compétition n'est pas « en cours » ;
  * trois notes envoyées en même temps (8,50, 8,70, 8,60) : note calculée
    automatiquement à 8,60, notes écartées signalées ;
  * déduction de temps du juge-arbitre : 8,50 ;
  * note du juge 3 renvoyée avec un motif, corrigée sur son pupitre : 8,45 ;
  * validation, révision enregistrée ; plus de déduction possible ensuite ;
  * les pupitres restent sur le passage noté, puis suivent l'appel du passage
    suivant ;
* non-partant déclaré dans l'interface, classement publié en version 1,
  médailles par club, podiums, impression sans les menus ;
* côté serveur : renvoi d'une note sans doublon, notes des autres juges
  cachées à un juge, égalité tranchée par décision à la publication,
  classement signalé « plus à jour » après une correction puis republié en
  version 2, notes et classements non modifiables même en SQL direct,
  compétition archivée en lecture seule.

Les écrans ont été vérifiés visuellement (captures jointes : pupitre sur
tablette et téléphone, pupitre après envoi, fiche d'un passage en cours et
validé, ordre de passage, programme, résultats, aperçu d'impression, règles
de notation).

## 3. Tests effectués

| Suite | Commande | Résultat |
|---|---|---|
| Typage de tout le monorepo | `pnpm typecheck` | OK (17 tâches) |
| Tests unitaires | `pnpm test` | **155 réussis** (113 en phase 3) |
| Tests d'intégration (serveur + PostgreSQL 16) | `pnpm test:integration` | **82 réussis** (69 en phase 3) |
| Parcours navigateur (Playwright, Chrome) | `pnpm test:e2e` | **22 réussis** (7 phase 1 + 7 phase 2 + 3 phase 3 + 5 phase 4) |
| Build de production (export statique) | `pnpm build` | OK |

Nouveaux tests unitaires : calcul des notes (chaque mode de saisie et de
calcul, arrondis exacts, plancher), départages et égalités, jeux de données
de référence, formulaire des règles de notation, saisie au pavé numérique,
affichage des notes.

Les règles et les notes utilisées dans les tests sont des **valeurs de
test**, pas des règles officielles.

## 4. Problèmes et limites

* **Pas testé sur de vrais appareils ni sous Windows.** Comme pour le Sanda,
  un essai sur la vraie installation (PC Windows, routeur, tablettes et
  téléphones des juges) reste indispensable avant une compétition.
* **Jeux de données de référence non officiels.** Le cahier des charges
  demande de tester les formules avec des jeux validés. Les deux jeux
  présents sont fabriqués à la main ; aucun ne vient d'une feuille de
  résultats réelle ou d'un exemple du règlement (voir point à valider 2).
* **Modes de saisie** : le parcours navigateur couvre la saisie « une note
  par juge ». Les saisies par composantes et par déductions sont couvertes
  par les tests du moteur et du serveur, mais leurs formulaires sur le
  pupitre n'ont pas de test navigateur.
* **Un seul tour par catégorie** : pas de qualifications suivies d'une
  finale.
* **Épreuves individuelles seulement** : pas de duilian ni d'épreuve par
  équipe (une inscription = un athlète).
* **Classement général** toutes catégories (combiné) non fait : sa règle
  n'est pas définie. Les vues existantes : par catégorie, podiums, médailles
  par club, résultats par athlète, avec filtres discipline et sexe.
* **Impression** par le navigateur (qui permet d'enregistrer en PDF) ; pas
  d'export PDF, CSV ou Excel généré par le logiciel.
* **Pupitre** : page web en attendant l'application mobile (phase 5). Les
  notes en attente sont perdues si l'on ferme la page. Le pupitre utilise la
  session du juge, pas encore l'appairage d'appareil.
* **Problèmes trouvés et corrigés pendant la phase** : le pupitre du dernier
  juge à noter passait au passage suivant avant d'afficher « Note reçue »
  (il reste désormais sur le passage noté) ; notes affichées sans leurs
  décimales ; la suite navigateur complète dépassait la limite de connexions
  par minute (tous les appareils simulés ont la même adresse) : la limite est
  relevée **pour les tests seulement**.
* **Volumétrie** : non mesurée au-delà d'une aire et de quelques passages.
* Toujours pas d'ESLint ni d'intégration continue ; HTTP seulement sur le
  réseau local (limites de la phase 1).

## 5. Ce qui reste à développer

* Phase 5 — application mobile : juges, arbitres, table, pesée ; appairage
  par QR code ; fonctionnement hors connexion (remplacera les pupitres web).
* Phases 6 et 7 : multi-aires et écrans publics, installateur Windows,
  sauvegardes.
* Selon vos réponses ci-dessous : tours multiples, épreuves par équipe,
  classement général, exports PDF / Excel.

## 6. Points à valider avant la phase 5

**Nouveaux (Taolu et résultats)**

1. **Règles de notation réelles** : le logiciel n'en contient aucune.
   Combien de groupes de juges (jury unique ou A / B / C), combien de juges,
   quel mode de saisie, quelles notes écartées, quels arrondis, quelles
   déductions du juge-arbitre, quels départages ? Si vous me transmettez le
   texte, je prépare la saisie et liste les points ambigus.
2. **Jeu de données de référence officiel** : pouvez-vous fournir une
   feuille de notes d'une compétition passée (notes de chaque juge et
   résultat publié) ? Elle sera ajoutée aux tests pour vérifier le calcul.
3. **Validation et publication** : la direction de compétition valide la
   note d'un passage ; le responsable des résultats (ou la direction) publie.
   Une double validation est-elle nécessaire ?
4. **Égalités** : après les critères de départage, ex æquo ou décision de la
   direction ? (Réglable par version de règlement.)
5. **Médailles par club** : tri par or, puis argent, puis bronze. Est-ce
   votre usage, ou un barème de points ?
6. **Moment de la notation** : les juges peuvent noter dès le début du
   passage. Faut-il attendre « Fin du passage » ?
7. **Déductions du juge-arbitre** : la table peut aussi les saisir (sur
   indication du juge-arbitre). Faut-il le réserver au juge-arbitre ?
8. **Pupitre après la notation** : il reste sur le passage noté jusqu'à
   l'appel du suivant (en Sanda, il passe tout de suite au combat suivant :
   voir le point 15). Faut-il harmoniser ?
9. **Tours, épreuves par équipe, classement général** : en avez-vous besoin,
   et selon quelles règles ?

**Toujours ouverts depuis la phase 3 (Sanda)**

10. Règles de combat réelles à saisir.
11. Validation des résultats par le directeur de compétition et
    l'organisateur, publication par le responsable des résultats : cela
    correspond-il à votre organisation ?
12. Feuilles des autres juges : faut-il empêcher techniquement un juge de les
    recevoir (aujourd'hui seulement masquées à l'écran) ?
13. Séparation des clubs : le premier tour suffit-il ?
14. Égalités en poule : quels critères après la confrontation directe ?
15. Démarrage d'un combat seulement quand la compétition est « en cours » et
    le jury complet : est-ce voulu ? Et le pupitre qui passe au combat
    suivant dès la fin du combat ?

**Toujours ouverts depuis la phase 2** (sans réponse à ce jour)

16. Valeurs des règlements réels (IWUF ou fédéraux) à saisir dans
    **Règlements**.
17. Calcul de l'âge : âge exact à la date de référence, ou âge atteint dans
    l'année ?
18. Pesée : tolérances et caractère inclusif des bornes de votre texte.
19. Changement de catégorie après une pesée non conforme : autorisé par votre
    règlement ?
20. Qui saisit les règlements : l'administrateur seulement, ou aussi
    l'organisateur ?
21. Dossards : numérotation unique par compétition, la même pour un athlète
    dans plusieurs catégories. Cela vous convient-il ?
