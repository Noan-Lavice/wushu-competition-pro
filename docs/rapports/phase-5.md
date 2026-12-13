# Rapport de fin de phase 5 — Application mobile des officiels

Date : 13 décembre 2026 · Branche : `phase-5-mobile` · Version : 0.5.0

> **En résumé** : l'application Expo (Android / iOS) est écrite et ses
> parcours ont été vérifiés contre le vrai serveur, **dans un navigateur**
> (même code, base et stockage du navigateur à la place de SQLite et
> SecureStore). Les paquets Android et iOS se compilent et les projets
> natifs se génèrent, mais **aucun fichier installable (APK, IPA) n'a été
> produit** et **aucun essai n'a eu lieu sur un vrai téléphone ou une vraie
> tablette**. Ces deux étapes sont indispensables avant toute utilisation en
> compétition.

## 1. Ce qui a été développé

**Serveur : appareils et synchronisation**

* **QR code d'appairage** temporaire : jeton aléatoire stocké haché, de 1 à
  240 minutes, pour 1 à 50 appareils (y compris en simultané, sans
  dépassement), annulable, éventuellement lié à une compétition et une aire.
  Le QR code contient l'identifiant du serveur et toutes ses adresses sur le
  réseau local.
* **Enregistrement sans QR code** (adresse saisie à la main) : l'appareil
  attend l'**autorisation** d'un administrateur.
* **Secret d'appareil** remis une seule fois, stocké haché. La connexion d'un
  officiel sur un appareil exige ce secret : appareil en attente ou révoqué
  refusé, session liée à l'appareil.
* **Révocation** d'un appareil : sessions fermées, connexion temps réel
  coupée, secret inutilisable.
* **Réception des saisies hors connexion** (`POST /api/sync/events`) : points
  et sanctions Sanda, notes et déductions Taolu, contrôlés saisie par saisie
  par les mêmes services que la saisie en direct. Réponses `APPLIED`,
  `DUPLICATE` (renvoi), `CONFLICT` (état officiel changé), `REJECTED`,
  `RETRY`. Chaque saisie est journalisée une seule fois (`sync_events`).
* **Une saisie Sanda porte son round** : arrivée après la fin de ce round,
  elle est refusée (« Saisie arrivée après la fin du round N : elle n'est pas
  comptée. ») au lieu d'être comptée dans le round suivant. Cela répond à
  l'exigence « pas d'états officiels contradictoires ».

**Interface web : page Appareils**

* Bouton **Nouveau QR code d'appairage** (compétition et aire facultatives,
  nombre d'appareils, validité) ; liste des QR codes récents avec leurs
  utilisations et **Annuler**.
* Liste des appareils : mode d'appairage, type, plateforme, version, état,
  compétition et aire, dernière activité ; **Autoriser**, **Révoquer**,
  **Saisies** (saisies reçues de l'appareil et leur sort).

**File d'attente partagée (nouveau paquet `@wcp/sync`)**

* File SQLite : chaque saisie reçoit un identifiant unique et est écrite
  **avant** tout envoi ; elle ne quitte la file qu'après la réponse du
  serveur.
* Envoi par lots, isolement d'une saisie invalide, délais croissants (1 s à
  30 s), envoi immédiat au retour du réseau, un seul envoi à la fois,
  historique et journal, nettoyage après 30 jours (jamais des saisies en
  attente ou des refus non vus).
* Lecture du QR code, choix de l'adresse qui répond, vérification de
  l'identifiant du serveur.
* Sans React Native : le même code est testé avec la base SQLite de Node et
  contre le vrai serveur.

**Application mobile (`apps/mobile`, Expo SDK 58, React Native 0.88)**

* 16 écrans : Appairage (caméra, texte du QR code, adresse à la main),
  Autorisation, Connexion, Nouveau mot de passe, Tableau de bord,
  Compétitions, Aires, Aire (outils selon la fonction), **Arbitrage Sanda**
  (pupitre de juge ; saisies de l'arbitre et de la table), **Chronomètre**,
  **Validation** (événements et résultat), **Notation Taolu** (pavé
  numérique, composantes, déductions), **Juge-arbitre Taolu**, Historique,
  Synchronisation, Paramètres.
* Barre de synchronisation sur chaque écran : connecté / hors connexion,
  saisies en attente, refus à voir.
* Hors connexion : seules les saisies des officiels sont gardées ; le
  chronomètre, les validations, le rejet d'une note et l'annulation exigent
  la connexion. Le chronomètre affiché est calculé avec l'heure du serveur
  (décalage mesuré) et signalé comme estimation hors connexion.
* Secret et jeton dans SecureStore (Keychain / Keystore), file dans
  expo-sqlite ; écran maintenu allumé et vibration sur les pupitres.
* Retour automatique à l'écran de connexion, avec un message, quand le
  serveur ferme la session (appareil révoqué, session expirée).
* iOS : message d'autorisation « réseau local », `NSAllowsLocalNetworking`,
  caméra seulement (micro exclu). Android : trafic HTTP local autorisé,
  caméra, état du réseau, vibration ; micro bloqué.

**Documentation** : [API phase 5](../api/api-phase-5.md),
[conception de l'application](../architecture/module-mobile.md),
[guide d'utilisation](../user-guides/utiliser-l-application-mobile.md),
[construction Android / iOS](../../apps/mobile/README.md), section appareils
du [guide réseau](../network/reseau-local.md), risques et modèle de données
mis à jour.

## 2. Ce qui fonctionne réellement

Vérifié de bout en bout, **dans un navigateur** aux tailles d'un téléphone
(table) et d'une tablette (juge), contre le vrai serveur et PostgreSQL :

* Téléphone de la table enregistré à la main → « En attente » dans
  Appareils → autorisé depuis l'interface web → l'application passe seule à
  la connexion → chronomètre de l'aire.
* Tablette du juge appairée avec le texte du QR code → connexion du juge →
  « Aire de cet appareil » → pupitre de juge, siège « Juge 1 ».
* Saisie en direct comptée ; Wi-Fi coupé : deux saisies gardées (« +2 en
  attente »), **application fermée**, réseau rétabli, application rouverte
  → session et file retrouvées, saisies envoyées **une seule fois**.
* Saisie faite hors connexion pendant que la table termine le round →
  refusée par le serveur, affichée « saisie non comptée » avec le motif,
  jamais ajoutée au round suivant.
* Historique (3 enregistrées, 1 refusée), écran Synchronisation, test réseau.
* Page web Appareils : QR code, appareils, saisies reçues par appareil.
* Révocation de la tablette → retour immédiat à la connexion avec un message ;
  nouvelle connexion refusée, retour à l'appairage. Le téléphone de la table
  n'est pas affecté.

Vérifié **sans installation** : compilation des paquets Android (3,9 Mo
Hermes, 1 429 modules) et iOS (3,9 Mo, 1 435 modules) ; projets natifs
générés par `expo prebuild` : autorisations Android et `Info.plist` iOS
contrôlés.

**Non vérifié** : lecture du QR code par la caméra, SQLite et SecureStore
natifs, comportement réseau d'Android et d'iOS (veille, changement de
Wi-Fi), notation Taolu et juge-arbitre dans l'application (le serveur et la
synchronisation Taolu sont testés, les écrans ne sont pas parcourus par un
test navigateur).

Captures : `/mnt/project-files/phase5/` (pupitre en direct et hors
connexion, saisie non comptée, chronomètre sur téléphone, historique,
synchronisation, appareils et saisies reçues dans l'interface web).

## 3. Tests effectués

| Suite | Commande | Résultat |
|---|---|---|
| Typage de tout le monorepo | `pnpm typecheck` | OK (10 paquets, dont l'application mobile) |
| Tests unitaires | `pnpm test` | **211 réussis** (155 en phase 4) |
| Tests d'intégration (serveur + PostgreSQL 16) | `pnpm test:integration` | **91 réussis** (82 en phase 4) |
| Parcours navigateur (Playwright, Chrome) | `pnpm test:e2e` | **24 réussis** (22 + 2 phase 5) |
| Build de production | `pnpm build` | OK |
| Paquets Android / iOS | `expo export --platform android / ios` | OK |
| Projets natifs | `expo prebuild --clean` | OK, sans avertissement |

Nouveaux tests :

* **`@wcp/sync` (42)** : file SQLite (identifiant unique, aucune suppression
  avant confirmation, doublons, refus gardés jusqu'à lecture), envoi par
  lots, réponse perdue, délai dépassé, erreurs 401 / 403 / 400 / 500, saisie
  invalide isolée, délais croissants, lecture du QR code et choix d'adresse.
* **Application (14)** : pavé numérique, formats, chronomètre, client REST
  (en-tête anti-CSRF, fin de session, hors connexion).
* **Intégration (9)** : QR code (création, usage unique, expiration,
  annulation, partage sans dépassement en simultané), connexion liée à un
  appareil autorisé, révocation, droits ; synchronisation Sanda (doublon,
  round terminé) et Taolu ; **un appareil simulé** utilisant la vraie file
  SQLite contre le vrai serveur, avec requêtes et réponses perdues : 6
  saisies, chacune enregistrée exactement une fois.
* **Navigateur (2)** : QR code dans l'interface web ; parcours complet table
  + juge décrit au point 2.

Deux défauts trouvés par ces tests et corrigés : le pupitre de juge Sanda
n'apparaissait pas (mauvaise permission vérifiée dans l'application), et la
fermeture de session par le serveur ne ramenait pas à la connexion depuis
les écrans Historique et Synchronisation.

## 4. Problèmes et limites

* **Pas d'application installable** : le kit Android ne peut pas être
  téléchargé dans l'environnement de développement de cette phase (accès
  bloqué). Un environnement qui l'autorise a été créé ; l'APK doit y être
  construit, ou sur votre PC (procédure dans `apps/mobile/README.md`).
  iOS exige un Mac avec Xcode (ou le service EAS) et un compte développeur
  Apple.
* **Aucun essai sur de vrais appareils**, ni sur le Wi-Fi d'une salle : le
  cahier des charges le demande, il reste à faire.
* **iOS et HTTP** : d'après la documentation d'Apple, l'accès HTTP par
  adresse IP est autorisé ; un comportement différent est signalé sur
  iOS 17. À vérifier sur un vrai iPhone (sinon : HTTPS, prévu en phase 7).
* **Signature Android** : la version « release » générée est signée avec la
  clé de débogage d'Expo, suffisante pour des essais seulement.
* **Pesée sur mobile** non faite (le cahier des charges cite la pesée parmi
  les usages mobiles) ; elle reste dans l'interface web.
* Correction du temps et remise à zéro d'un round : interface web seulement.
* Pas de détection automatique du serveur (facultative) : QR code ou
  adresse saisie.
* Un officiel qui se déconnecte avec des saisies en attente : elles restent
  sur l'appareil et partent à sa prochaine connexion sur ce même appareil
  (l'application prévient avant la déconnexion).
* Toujours vrai : jamais exécuté sous Windows ; pas d'intégration continue
  ni d'ESLint ; HTTP seulement.

## 5. Ce qui reste à développer

* Construire l'APK et l'installer sur au moins un téléphone et une tablette
  Android ; construire l'application iOS si des iPhone / iPad sont prévus.
* Répétition sur place : plusieurs appareils, coupures Wi-Fi réelles, mise
  en veille, changement d'adresse du PC.
* Phase 6 : pilotage de plusieurs aires en parallèle, écrans publics, tests
  de charge avec le nombre d'appareils visé.
* Phase 7 : HTTPS local (certificat installé sur les appareils), installateur
  Windows, sauvegardes, exports.

## 6. Points à valider avant la phase 6

**Nouveaux (application mobile)**

1. **Construction de l'application** : APK construit dans l'environnement
   prévu à cet effet, par le service EAS, ou sur votre PC ? (Question
   posée séparément.)
2. **iPhone / iPad** : en avez-vous besoin ? Si oui : qui détient le compte
   développeur Apple, et diffusion par TestFlight (Internet à
   l'installation) ou ad hoc (appareils déclarés) ?
3. **Identifiants de l'application** : nom « Wushu Competition Pro »,
   identifiant `com.wushucompetitionpro.officiels`. À confirmer ou
   remplacer (ils ne changent plus après une publication).
4. **Clé de signature Android** : qui la crée et la conserve ?
5. **Saisie arrivée après la fin de son round** : refusée et signalée. Votre
   règlement préfère-t-il la compter dans son round tant que le résultat
   n'est pas validé ?
6. **Appareil lié à une aire** : le QR code d'une aire est aujourd'hui une
   indication ; ce sont les fonctions de l'officiel qui décident. Faut-il
   interdire à un appareil de saisir sur une autre aire ?
7. **Déconnexion avec saisies en attente** : avertissement seulement. Faut-il
   l'interdire ?
8. **Pesée sur mobile** : nécessaire ? Si oui, en quelle phase ?
9. **Essais sur appareils réels** : quels modèles de téléphones et
   tablettes, et quand pouvez-vous organiser une répétition ?

**Toujours ouverts depuis la phase 4 (Taolu)**

10. Règles de notation réelles (groupes, juges, modes, arrondis,
    déductions, départages).
11. Jeu de données de référence officiel pour vérifier le calcul.
12. Double validation de la note d'un passage ?
13. Égalités après départage : ex æquo ou décision ?
14. Médailles par club : tri or / argent / bronze ou barème de points ?
15. Notation dès le début du passage ou après « Fin du passage » ?
16. Déductions du juge-arbitre aussi saisissables par la table ?
17. Pupitre Taolu qui reste sur le passage noté (Sanda passe au suivant) :
    harmoniser ?
18. Tours, épreuves par équipe, classement général : besoin et règles ?

**Toujours ouverts depuis la phase 3 (Sanda)**

19. Règles de combat réelles à saisir.
20. Validation par le directeur de compétition et l'organisateur,
    publication par le responsable des résultats : conforme ?
21. Feuilles des autres juges : les bloquer techniquement ?
22. Séparation des clubs : le premier tour suffit-il ?
23. Égalités en poule : critères après la confrontation directe ?
24. Démarrage seulement si la compétition est « en cours » et le jury
    complet ; pupitre qui passe au combat suivant : voulu ?

**Toujours ouverts depuis la phase 2**

25. Valeurs des règlements réels à saisir dans **Règlements**.
26. Calcul de l'âge : âge exact à la date de référence ou âge dans l'année ?
27. Pesée : tolérances et bornes incluses ou non.
28. Changement de catégorie après une pesée non conforme : autorisé ?
29. Qui saisit les règlements : administrateur seulement, ou organisateur ?
30. Dossards : numérotation unique par compétition : convient-elle ?
