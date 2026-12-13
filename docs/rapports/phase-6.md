# Rapport de fin de phase 6 — Plusieurs aires et écrans publics

Date : 13 décembre 2026 · Branche : `phase-6-aires-ecrans` · Version : 0.6.0

> **En résumé** : la direction de compétition suit toutes les aires sur une
> seule page (en cours, suivants, retards, jury, horaires prévus), et des
> écrans publics en lecture seule (combat Sanda, passage Taolu, écran
> général) s'ouvrent sur n'importe quel navigateur du réseau de la salle avec
> un lien propre à chaque écran. Tout a été vérifié contre le vrai serveur,
> **dans un navigateur** (téléviseur simulé en 1920 × 1080) ; **aucun essai
> sur un vrai téléviseur ni sur le Wi-Fi d'une salle**. Les horaires prévus
> reposent sur des **durées estimées que vous saisissez** : ce ne sont pas des
> règles officielles.

## 1. Ce qui a été développé

**Suivi de toutes les aires (page Aires)**

* Une carte par aire : état (modifiable), combat ou passage en cours avec le
  chronomètre officiel, avancement « X / Y terminés », 3 suivants, ce qui
  empêche de lancer le suivant (repris des pupitres), jury par fonction,
  appareils autorisés, écrans connectés, alertes (aire en pause, aucun
  appareil, heure de début manquante, Sanda et Taolu sur la même aire).
* Résumé en haut : aires en cours, **aires en retard**. En bas : officiels
  placés sur **plusieurs aires** (signalés, pas interdits).
* Mise à jour en temps réel ; compétition gardée dans l'adresse de la page
  (choisie d'office s'il n'y en a qu'une en cours).

**Horaires prévus et retards**

* **Durées estimées** de la compétition (temps entre deux combats, durée
  moyenne d'un passage, seuil d'alerte) : **aucune valeur par défaut**, rien
  n'est calculé sans elles.
* **Début prévu** de chaque aire ; **Calculer les horaires prévus** (plan
  d'origine) et **Recaler sur l'avancement** (seulement ce qui n'a pas
  commencé). Durée d'un combat = rounds et repos de son règlement + temps
  entre deux combats.
* Fin estimée et retard de chaque aire, recalculés en continu.
* Journal d'audit : durées, début prévu, calcul des horaires.

**Écrans publics (page Écrans publics, rôle « Responsable du tableau public »)**

* Création d'un écran : nom, contenu (Sanda d'une aire, Taolu d'une aire,
  écran général), informations affichées, pages et durée de rotation de
  l'écran général, thème sombre ou clair.
* **Lien propre à chaque écran**, avec QR code, **montré une seule fois** :
  le serveur n'en garde qu'une empreinte. **Nouveau lien** (l'ancien cesse
  aussitôt), **Désactiver / Réactiver**, **Supprimer**, nombre de
  téléviseurs connectés en ce moment, dernière lecture et son adresse.
  Journal d'audit de chaque action.
* Un écran n'a ni compte ni session : son lien ne donne accès **qu'à sa
  propre vue publique** et à ses canaux temps réel ; aucune autre page, aucune
  saisie. Jamais de nom de juge (numéro de siège seulement), aucune donnée
  personnelle autre que nom, dossard, club / pays selon vos choix.
* Liens refusés limités à 30 par minute et par adresse.

**Application d'affichage (`/ecran`, nouvelle application `apps/public-display`)**

* **Sanda** : coins rouge / bleu, chronomètre officiel (temps restant calculé
  sur l'heure du serveur, arrêt affiché), rounds gagnés, chutes et
  avertissements, points des juges si autorisés, résultat une fois validé,
  combats suivants.
* **Taolu** : athlète, notes par groupe et par siège (notes écartées
  barrées), déductions, note finale avec **les décimales du règlement**
  (« 9,00 »), classement provisoire ou publié de la catégorie, passages
  suivants.
* **Général** : pages tournantes — aires (en cours, chronomètre, suivants),
  derniers résultats, podiums et tableau des médailles **publiés**.
* Plein écran, indicateur de connexion, bandeau si le serveur ne répond plus
  (le dernier affichage reste), lien gardé sur l'appareil et retiré de
  l'adresse affichée, reprise seule après une coupure.
* **Écran désactivé** : « Écran en pause », il garde son lien et **reprend
  seul** à la réactivation. **Nouveau lien ou suppression** : il oublie
  l'ancien lien. Changement d'aire ou de réglages : mise à jour sans
  rechargement.

**Serveur et données**

* Migration `20261213120000_phase6_arenas_displays` : heure de début prévue
  des aires ; suivi des écrans (date du lien, dernière lecture, adresse,
  auteur) ; un écran général ne désigne aucune aire (contrainte PostgreSQL).
* Temps réel : salles par écran, compétition et aire ; événements réduits à
  des identifiants ; lectures simultanées d'un même écran regroupées.
* Documentation : [API phase 6](../api/api-phase-6.md),
  [conception](../architecture/module-aires-et-ecrans.md),
  [guide d'utilisation](../user-guides/suivre-les-aires-et-les-ecrans-publics.md).

## 2. Ce qui fonctionne réellement

Vérifié de bout en bout dans Chrome contre le vrai serveur et PostgreSQL
(captures dans `/mnt/project-files/phase6/`) :

1. **Suivi des aires** : durées saisies, début prévu il y a 15 minutes,
   horaires calculés → l'aire 1 est signalée « 13 min de retard », « en
   retard : Aire 1 » dans le résumé, « 1 / 2 terminés ».
2. **Création d'un écran** depuis l'interface : lien et QR code affichés une
   fois, adresses du serveur sur le réseau.
3. **Téléviseur Sanda** : ouvert avec le lien, il affiche le combat 2 ;
   départ du chronomètre → le temps défile (0:29…), arrêt « Soins » → temps
   figé et « arrêt » ; aire mise en pause puis relancée → l'en-tête suit ;
   l'interface compte « 1 connecté(s) ».
4. **Téléviseur Taolu** : note validée « 9,00 », classement provisoire.
   **Écran général** : combat en cours avec son chronomètre arrêté, puis page
   des derniers résultats après la rotation.
5. **Désactivation** depuis l'interface : le téléviseur passe en « Écran en
   pause » tout de suite, puis reprend seul à la réactivation ; **nouveau
   lien** : le téléviseur est coupé et ne rouvre plus rien après
   rechargement.

Vérifié par les tests d'intégration : contenu filtré selon chaque réglage
(feuilles des juges, notes avant validation, publiés seulement, clubs),
aucun nom de juge dans les vues, refus de tout autre canal temps réel, écran
changé d'aire qui suit la nouvelle aire et plus l'ancienne, droits par rôle,
journal d'audit, **40 téléviseurs** prévenus en même temps qui relisent leur
vue en 150 ms (médiane), 204 ms au plus (machine de développement).

## 3. Tests effectués

| Suite | Commande | Résultat |
|---|---|---|
| Typage de tout le monorepo | `pnpm typecheck` | OK (11 paquets, dont l'application d'affichage) |
| Tests unitaires | `pnpm test` | **233 réussis** (211 en phase 5) |
| Tests d'intégration (serveur + PostgreSQL 16) | `pnpm test:integration` | **105 réussis** (91 en phase 5) |
| Parcours navigateur (Playwright, Chrome) | `pnpm test:e2e` | **29 réussis** (24 + 5 phase 6) |
| Build de production | `pnpm build` | OK (serveur, interface web, application d'affichage) |

Nouveaux tests :

* **Unitaires (22)** : calcul des horaires (enchaînement, élément en cours,
  retard, avance, aire vide), schémas de validation (durées, écrans, aire
  obligatoire sauf écran général), mise en forme du suivi (retard, heures,
  champs date), chronomètre public (étapes, dixièmes sous 10 s), notes à la
  française avec décimales.
* **Intégration (14)** : vue d'ensemble, officiels sur plusieurs aires,
  horaires des deux modes, droits, gestion des écrans, lien haché et
  remplacé, contenu de chaque vue selon les réglages, temps réel, pause et
  reprise, charge à 40 écrans.
* **Navigateur (5)** : les 5 parcours du point 2.

Défauts trouvés par ces essais ou à la relecture, et corrigés pendant la phase : vue d’écran
parfois en retard d'un événement (cache remplacé par un regroupement des
lectures), écran resté sur l'ancienne aire après un changement d'aire, note
finale Taolu « 9 » au lieu de « 9,00 », écran général qui affichait « En
cours » sans dire que le chronomètre était arrêté, écran désactivé qui
perdait son lien (il fallait en créer un nouveau pour le relancer).

## 4. Application installable (APK Android et iPhone)

Construites sur GitHub Actions (serveurs Linux et Mac de GitHub), branche
`mobile-builds`, fichiers publiés dans une pré-version du dépôt :

* **1re construction** : APK Android construit, installé et lancé sur un
  émulateur Android (écran d'appairage affiché). Application iOS construite,
  mais au lancement sur le simulateur iPhone elle affichait **« Démarrage
  impossible »** : construite sans signature, elle n'avait pas le droit
  d'utiliser le trousseau (stockage sécurisé). Corrigé (construction pour
  simulateur signée localement), et l'essai automatique vérifie maintenant que
  l'application confirme son démarrage.
* **2e construction** : voir l'état à jour dans le message de fin de phase.

Limites : l'APK est signé avec la clé de débogage (essais seulement) ; le
fichier iPhone n'est **pas signé** (aucun compte développeur Apple connu) :
il s'installe avec un outil comme Sideloadly et votre identifiant Apple,
et doit être réinstallé tous les 7 jours avec un identifiant gratuit.
**Aucun essai sur un vrai téléphone ou une vraie tablette.**

## 5. Problèmes et limites

* **Jamais essayé sur un vrai téléviseur** (navigateurs intégrés parfois
  anciens) ni sur le Wi-Fi d'une salle ; la mesure de charge vient de la
  machine de développement.
* **Horaires estimés** : un combat gagné avant la limite rend l'estimation
  prudente ; une aire mixte Sanda + Taolu a deux programmes estimés
  séparément.
* Le lien d'un écran est en `http://` : sur un réseau partagé, il peut être
  intercepté (même limite que le reste de l'application, HTTPS en phase 7).
* La colonne « appareil » des écrans n'est pas utilisée : un écran est
  identifié par son lien, pas par un appareil appairé.
* Toujours vrai : jamais exécuté sous Windows ; pas d'ESLint ; intégration
  continue limitée à la construction de l'application mobile.

## 6. Ce qui reste à développer

* Essais sur place : un téléviseur par aire et un écran général, le PC
  organisateur réel, le Wi-Fi de la salle, des coupures.
* Installer l'APK sur au moins un téléphone et une tablette Android, et
  l'application iOS sur un iPhone / iPad si vous en utilisez.
* Phase 7 : installateur Windows, HTTPS local, sauvegardes, exports.

## 7. Points à valider avant la phase 7

**Nouveaux (aires et écrans publics)**

1. **Résultats sur les écrans** : affichés dès leur **validation** par
   défaut (réglable écran par écran : publication seulement). Lequel voulez-vous
   par défaut ?
2. **Points de chaque juge pendant un combat Sanda** : masqués par défaut.
   Votre règlement autorise-t-il à les montrer au public ?
3. **Notes Taolu avant validation** : masquées par défaut. Les montrer dès
   le calcul ?
4. **Lien montré une seule fois** (sécurité) : convient-il, ou préférez-vous
   pouvoir le réafficher ?
5. **Durées estimées** : quelles valeurs pour votre compétition (temps entre
   deux combats, durée d'un passage, seuil d'alerte) ?
6. **Aires mixtes Sanda + Taolu** : est-ce prévu ? Si oui, faut-il un
   programme unique qui alterne les disciplines ?
7. **Officiels sur plusieurs aires** : signalés seulement. Faut-il
   l'interdire ?
8. **Téléviseurs** : quels modèles (ou ordinateurs / boîtiers reliés) et
   combien d'écrans par aire ?
9. **Compte développeur Apple** : en avez-vous un (pour signer l'application
   iPhone et éviter la réinstallation tous les 7 jours) ?

**Toujours ouverts depuis la phase 5 (application mobile)**

10. Identifiants de l'application : nom « Wushu Competition Pro »,
    identifiant `com.wushucompetitionpro.officiels`.
11. Clé de signature Android : qui la crée et la conserve ?
12. Saisie arrivée après la fin de son round : refusée et signalée ; la
    compter tant que le résultat n'est pas validé ?
13. Appareil lié à une aire : interdire de saisir sur une autre aire ?
14. Déconnexion avec saisies en attente : avertissement seulement, ou
    interdiction ?
15. Pesée sur mobile : nécessaire ? Si oui, en quelle phase ?
16. Essais sur appareils réels : quels modèles, et quand organiser une
    répétition ?

**Toujours ouverts depuis la phase 4 (Taolu)**

17. Règles de notation réelles (groupes, juges, modes, arrondis,
    déductions, départages).
18. Jeu de données de référence officiel pour vérifier le calcul.
19. Double validation de la note d'un passage ?
20. Égalités après départage : ex æquo ou décision ?
21. Médailles par club : tri or / argent / bronze ou barème de points ?
22. Notation dès le début du passage ou après « Fin du passage » ?
23. Déductions du juge-arbitre aussi saisissables par la table ?
24. Pupitre Taolu qui reste sur le passage noté (Sanda passe au suivant) :
    harmoniser ?
25. Tours, épreuves par équipe, classement général : besoin et règles ?

**Toujours ouverts depuis la phase 3 (Sanda)**

26. Règles de combat réelles à saisir.
27. Validation par le directeur de compétition et l'organisateur,
    publication par le responsable des résultats : conforme ?
28. Feuilles des autres juges : les bloquer techniquement ?
29. Séparation des clubs : le premier tour suffit-il ?
30. Égalités en poule : critères après la confrontation directe ?
31. Démarrage seulement si la compétition est « en cours » et le jury
    complet ; pupitre qui passe au combat suivant : voulu ?

**Toujours ouverts depuis la phase 2**

32. Valeurs des règlements réels à saisir dans **Règlements**.
33. Calcul de l'âge : âge exact à la date de référence ou âge dans l'année ?
34. Pesée : tolérances et bornes incluses ou non.
35. Changement de catégorie après une pesée non conforme : autorisé ?
36. Qui saisit les règlements : administrateur seulement, ou organisateur ?
37. Dossards : numérotation unique par compétition : convient-elle ?
