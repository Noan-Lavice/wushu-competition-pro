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
| Appairage | scan du QR code, ou adresse et port ; test de connexion |
| Connexion | compte de l'officiel ; changement de mot de passe imposé |
| Tableau de bord | compétitions et aires où l'officiel a une fonction |
| Aire | selon la fonction : pupitre de juge Sanda, arbitrage (validation des événements), table (chronomètre), notation Taolu, juge-arbitre Taolu |
| Chronomètre | temps officiel calculé avec l'heure du serveur (décalage mesuré) |
| Historique | toutes les saisies de l'appareil et leur sort |
| Synchronisation | connexion, temps réel, file en attente, dernier envoi, erreurs, diagnostic réseau |
| Paramètres | nom de l'appareil, serveur, déconnexion, oubli de l'appareil |

## 4. Choix techniques

* **Expo** (React Native), **expo-router**, **expo-sqlite** (file d'attente),
  **expo-secure-store** (secret d'appareil, jeton de session),
  **expo-camera** (lecture du QR code), **socket.io-client** (temps réel).
* La logique de synchronisation (file, lots, réponses, délais) est dans le
  paquet `@wcp/sync`, sans dépendance à React Native : il est testé avec la
  vraie base SQLite de Node et contre le vrai serveur, coupures réseau
  comprises.
* Réseau local en **HTTP** (comme l'interface web) : Android autorise le
  trafic en clair, iOS l'accès au réseau local (`NSAllowsLocalNetworking`,
  message d'autorisation « réseau local »). Le chiffrement HTTPS avec un
  certificat propre à l'installation reste prévu en phase 7.
* Une version web de l'application sert **uniquement aux tests
  automatiques** (même code, stockage du navigateur à la place de SQLite et
  SecureStore). Elle n'est pas un mode d'utilisation.

## 5. Ce que la phase 5 ne fait pas

* Construction des applications installables : l'APK Android demande le kit
  Android (non disponible dans l'environnement de développement actuel) ;
  iOS demande un Mac avec Xcode, ou un service de construction, et un compte
  développeur Apple pour installer sur des iPhone.
* Tests sur de vrais téléphones et tablettes : à faire sur place avec le
  réseau Wi-Fi réel.
* Détection automatique du serveur sur le réseau (facultative dans le cahier
  des charges) : non faite ; QR code et saisie manuelle.
