# Application mobile — conception (phase 5)

L'application mobile (Android, iOS) remplace les pupitres web pour les
officiels d'une aire : juges Sanda et Taolu, arbitre central / juge-arbitre,
table. Elle parle **uniquement au serveur local** de la compétition, par le
Wi-Fi de la salle, sans Internet.

Principe constant : **le serveur reste l'autorité.** Le chronomètre officiel,
la validation des événements, les décisions et les résultats ne se font
qu'en ligne. Hors connexion, l'application ne garde que les **saisies des
officiels** (événements de combat, notes, déductions), dans une file locale,
et les envoie au retour du réseau ; le serveur les accepte ou les refuse
selon l'état officiel à ce moment, et l'application affiche la réponse.

## 1. Appairage et authentification des appareils

```
Interface web (Appareils)            Serveur                         Application
  « Nouveau QR code »  ───────────▶  session d'appairage
                                     (jeton haché, durée, nombre
                                      d'utilisations, compétition / aire)
  QR code affiché  ◀── charge utile : version, identifiant du serveur,
                       adresses (IP:port), jeton, expiration
                                                         scan ──▶ test de connexion
                                     ◀── POST /devices/pair (jeton, nom, plateforme)
                                     appareil AUTORISÉ, secret d'appareil ──▶ SecureStore
                                     ◀── POST /auth/login (client device + secret)
                                     session liée à l'appareil ──▶ SecureStore
```

* **QR code** : `wcp1:` suivi d'un JSON compact `{ s: identifiant du serveur,
  u: [adresses], t: jeton, e: expiration }`. Le jeton est aléatoire
  (256 bits), stocké haché, valable de 1 minute à 4 heures, pour 1 à 50
  appareils, révocable. Le QR code d'une aire limite l'appareil à cette aire
  (information affichée ; les droits viennent des rôles du compte).
* **Saisie manuelle** de l'adresse et du port, sans QR code : l'appareil est
  enregistré **en attente** ; un administrateur l'autorise dans
  **Appareils**.
* **Secret d'appareil** : 256 bits, montré une seule fois à l'application,
  stocké haché côté serveur, gardé dans SecureStore (Keychain iOS, Keystore
  Android).
* **Connexion d'un officiel** sur l'appareil : nom d'utilisateur et mot de
  passe, plus le secret de l'appareil. Le serveur refuse un appareil en
  attente ou révoqué. La session (jeton Bearer) est liée à l'appareil ; la
  **révocation** de l'appareil coupe ses sessions et sa connexion temps réel.
* **Identifiant du serveur** : l'application vérifie, à chaque test de
  connexion, qu'elle parle bien au serveur appairé (route publique
  `/system/health`).

## 2. File d'attente locale et synchronisation

* Chaque saisie reçoit un **identifiant unique** (UUID) au moment de l'appui
  et est écrite dans la file SQLite **avant** tout envoi.
* L'envoi se fait par lots à `POST /sync/events`. Pour chaque saisie, le
  serveur répond :

  | Réponse | Sens | Dans l'application |
  |---|---|---|
  | `APPLIED` | enregistrée | marquée « reçue », retirée de la file |
  | `DUPLICATE` | déjà reçue (renvoi après une réponse perdue) | marquée « reçue », retirée de la file |
  | `CONFLICT` | refusée car l'état officiel a changé (round terminé, passage clos…) | gardée dans l'historique avec le motif, retirée de la file |
  | `REJECTED` | refusée (droits, siège, valeur invalide) | gardée dans l'historique avec le motif, retirée de la file |
  | `RETRY` | erreur passagère du serveur | reste dans la file |

* Une saisie ne quitte la file **qu'après la réponse du serveur**. Sans
  réponse (coupure, délai dépassé), elle reste et repart, avec des délais
  croissants (1 s, 2 s, 4 s… jusqu'à 30 s) et immédiatement au retour du
  réseau.
* **Aucun doublon** : le serveur journalise chaque saisie reçue dans
  `sync_events` (identifiant unique) et les tables métier ont leur propre
  unicité sur cet identifiant. Une saisie renvoyée par un autre appareil avec
  le même identifiant est refusée.
* **Pas d'état officiel contradictoire** : une saisie de combat porte le
  round dans lequel elle a été faite ; arrivée après la fin de ce round, elle
  est refusée (`CONFLICT`) au lieu d'être comptée dans le round suivant.

## 3. Écrans

| Écran | Contenu |
|---|---|
| Appairage | nom et type de l'appareil ; scan du QR code (caméra), texte du QR code collé, ou adresse et port saisis à la main ; test de connexion |
| Autorisation | appareil enregistré à la main : attente de l'autorisation d'un administrateur (vérifiée toutes les 5 s) |
| Connexion | compte de l'officiel ; message quand la session a été fermée ou l'appareil révoqué |
| Nouveau mot de passe | changement imposé à la première connexion |
| Tableau de bord | aires où l'officiel a une fonction (l'aire du QR code est signalée), accès à l'historique, à la synchronisation et aux paramètres ; avertissement si des saisies attendent encore à la déconnexion |
| Compétitions, Aires | choix d'une autre compétition ou aire parmi celles de ses affectations |
| Aire | les outils de la fonction de l'officiel sur cette aire, avec la mention « hors connexion possible » ou « en ligne seulement » |
| Arbitrage Sanda | pupitre de juge (points du siège) ou saisies de l'arbitre et de la table (chutes, avertissements, pénalités) ; score de la feuille, saisies en attente, saisies refusées à voir |
| Chronomètre | temps officiel calculé avec l'heure du serveur ; démarrer, arrêter, reprendre, fin de round, fin du repos (en ligne seulement) |
| Validation | événements du combat à valider ou annuler, validation du résultat (en ligne seulement) |
| Notation Taolu | pavé numérique (note ou composantes), déductions, envoi de la note |
| Juge-arbitre Taolu | notes reçues, rejet d'une note, déductions du juge-arbitre, validation du passage |
| Historique | toutes les saisies de l'appareil et leur sort (enregistrée, doublon ignoré, refusée, en attente) |
| Synchronisation | file d'attente, connexion temps réel, écart d'horloge, dernier envoi, prochain essai, « Envoyer maintenant », diagnostic réseau, journal |
| Paramètres | état de l'appareil, changement d'adresse du même serveur (identifiant vérifié), oubli du serveur |

**Hors connexion**, seules les saisies des officiels (points, notes,
déductions) sont gardées dans la file. Le chronomètre, la validation, le
rejet d'une note et l'annulation d'une saisie exigent la connexion : ces
boutons sont grisés ou masqués hors connexion.

## 4. Choix techniques

* **Expo SDK 58** (React Native 0.88), **expo-router**, **expo-sqlite**
  (file d'attente, mode WAL), **expo-secure-store** (secret d'appareil, jeton
  de session : Keychain iOS, Keystore Android, accessibles après le premier
  déverrouillage et jamais sauvegardés hors de l'appareil),
  **expo-camera** (lecture du QR code), **socket.io-client** (temps réel),
  **expo-network** (retour du réseau), **expo-keep-awake** (écran allumé
  sur les pupitres), **expo-haptics** (vibration à chaque saisie).
* La logique de synchronisation (file, lots, réponses, délais) est dans le
  paquet `@wcp/sync`, sans dépendance à React Native : il est testé avec la
  vraie base SQLite de Node et contre le vrai serveur, coupures réseau et
  réponses perdues comprises.
* Les règles d'accès (`@wcp/shared`) sont les mêmes que sur le serveur :
  l'application n'affiche que les outils permis, et le serveur revérifie
  chaque saisie.
* Réseau local en **HTTP** (comme l'interface web) : Android autorise le
  trafic en clair (`usesCleartextTraffic`), iOS l'accès au réseau local
  (`NSAllowsLocalNetworking`, message d'autorisation « réseau local »). Le
  chiffrement HTTPS avec un certificat propre à l'installation reste prévu en
  phase 7.
* Une version web de l'application sert **uniquement aux tests
  automatiques** (même code ; SQLite remplacé par sql.js et SecureStore par
  le stockage du navigateur). Elle n'est pas un mode d'utilisation.
* Identifiants de l'application : `com.wushucompetitionpro.officiels`
  (Android et iOS), schéma de lien `wushucp://`. À confirmer avant toute
  publication.

## 5. Construire l'application

Voir [apps/mobile/README.md](../../apps/mobile/README.md) : APK Android
(kit Android requis), iOS (Mac avec Xcode ou service de construction Expo,
compte développeur Apple), et version de test navigateur.

## 6. Ce que la phase 5 ne fait pas

* **Aucun test sur de vrais téléphones ou tablettes**, ni sur le Wi-Fi
  réel : les écrans ont été vérifiés dans un navigateur (version de test) et
  les paquets Android / iOS compilés, sans installation.
* **Aucune application installable produite** : l'APK demande le kit Android
  (téléchargement bloqué dans l'environnement de développement de cette
  phase) ; iOS demande un Mac avec Xcode, ou un service de construction, et
  un compte développeur Apple.
* **Pesée** sur mobile : non faite (elle reste dans l'interface web).
* Correction du temps et remise à zéro d'un round : interface web seulement.
* Détection automatique du serveur sur le réseau (facultative dans le cahier
  des charges) : non faite ; QR code et saisie manuelle.
