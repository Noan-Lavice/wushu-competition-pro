# Principaux risques techniques

Classés par impact sur le jour de la compétition. Pour chacun : ce qui est
déjà fait, et ce qui reste à faire (avec la phase prévue).

## 1. Réseau Wi-Fi de la salle (impact : très élevé)

Une salle de sport pleine sature le Wi-Fi ; certains routeurs isolent les
appareils entre eux (« isolation AP », réseau invité).

* **Fait (phase 1)** : un seul port à ouvrir, adresses du serveur affichées
  dans « Serveur et réseau » avec une liste de vérifications (pare-feu,
  isolation Wi-Fi, IP fixe) ; détection de coupure en moins de 20 s sur le
  temps réel.
* **Fait (phase 5)** : file d'attente locale SQLite sur mobile, renvoi
  automatique avec délais croissants et au retour du réseau, état de
  synchronisation visible sur chaque écran ; testé avec coupures et réponses
  perdues (appareil simulé contre le vrai serveur, et dans un navigateur).
* **À faire** : essais sur de vrais appareils avec le Wi-Fi de la salle
  (avant la première compétition) ; tests de charge avec le nombre réel
  d'appareils. Recommandation matérielle (routeur dédié, 5 GHz, PC serveur en
  Ethernet) faite dans le guide « Réseau Wi-Fi » (phase 7).

## 2. Saisies concurrentes et doublons (impact : très élevé)

Deux juges qui notent en même temps, un appareil qui renvoie la même action
après une reconnexion : un point compté deux fois fausse un combat.

* **Fait** : chaque événement de score et chaque note porte un identifiant
  unique généré par l'appareil (`client_event_id`, contrainte unique en base) ;
  le serveur est l'arbitre final ; transactions PostgreSQL ; résultats validés
  non supprimables.
* **Fait (phase 5)** : rejeu idempotent des saisies hors ligne
  (`sync_events`, réponses `DUPLICATE`) ; une saisie de combat arrivée après
  la fin de son round est refusée au lieu d'être comptée dans le round
  suivant.
* **À faire** : verrouillage optimiste (numéro de version) sur les combats et
  passages.

## 3. Horloges des appareils (impact : élevé)

Les horloges des téléphones divergent de plusieurs secondes.

* **Fait** : synchronisation `time:sync` (aller-retour mesuré, décalage
  calculé) disponible dès la phase 1, affichée dans l'indicateur temps réel.
* **À faire** : chronomètre Sanda piloté par le serveur ; les appareils
  n'affichent qu'une projection de l'heure serveur (phase 3).

## 4. Règlements non confirmés (impact : élevé)

Les règles IWUF évoluent et varient selon les fédérations et les catégories
d'âge. Coder une valeur fausse fausserait des résultats officiels.

* **Fait** : aucune règle sportive codée en dur ; versions de règlement
  immuables une fois validées, avec leur source ; liste de « points à valider ».
* **À faire** : saisie et validation des règlements par l'organisation
  (phase 2), calculs Sanda et Taolu paramétrés (phases 3 et 4). **Chaque valeur
  réglementaire devra être fournie ou confirmée par l'organisation.**

## 5. Le PC organisateur est un point unique de défaillance (impact : élevé)

Panne, mise à jour Windows forcée, batterie vide.

* **Fait** : toutes les données sont dans PostgreSQL (transactions, journal) ;
  rien n'est gardé seulement en mémoire, à part le limiteur de connexions.
* **Fait (phase 7)** : sauvegardes automatiques (30 min par défaut) avec
  copie sur un second dossier (clé USB), vérification par restauration
  d'essai, restauration réelle avec retour arrière, procédure « panne du PC
  serveur » dans le guide.
* **À faire** : répétition de la procédure de secours sur deux vrais PC ;
  recommandations matérielles (onduleur, mises à jour Windows suspendues
  pendant l'événement).

## 6. HTTP en clair sur le réseau local (impact : moyen)

Le serveur répond en HTTP et en HTTPS. En HTTP, sur un réseau Wi-Fi partagé,
un tiers connecté au même réseau pourrait intercepter le trafic.

* **Fait** : cookie `httpOnly`, jetons stockés sous forme d'empreinte,
  protection CSRF, sessions révocables ; option `SESSION_COOKIE_SECURE` prête
  pour HTTPS.
* **Fait (phase 7)** : HTTPS local (port 4443) avec une autorité propre à
  l'installation, procédure de confiance par système sur `/certificat/`,
  empreinte à comparer ; cookie `Secure` en HTTPS.
* **Reste** : HTTP toujours disponible (téléviseurs) ; l'application mobile
  se connecte en HTTP (HTTPS avec autorité utilisateur non essayé sous
  Android) ; procédures de confiance non essayées sur de vrais appareils.
  Utiliser un Wi-Fi **protégé par mot de passe et réservé à
  l'organisation**.

## 7. Installation des applications mobiles sans Internet (impact : moyen)

* Android : installation d'un fichier APK possible hors ligne.
* iOS : Apple impose une distribution via TestFlight, l'App Store ou un
  compte entreprise, donc **un accès Internet au moment de l'installation**
  et un compte développeur Apple.
* **Alternative** : les juges peuvent utiliser l'interface web sur le
  navigateur du téléphone (même serveur, sans installation), sans file
  d'attente hors connexion.
* **État (phase 5)** : application écrite, paquets Android et iOS compilés,
  projets natifs générés ; **aucun APK ni IPA produit** (kit Android non
  téléchargeable dans l'environnement de développement, Mac requis pour iOS).
  Mode de distribution iOS (TestFlight ou ad hoc) et clé de signature Android
  à décider par l'organisation.
* **À vérifier sur un vrai iPhone** : accès HTTP au serveur par adresse IP
  (Apple l'autorise d'après sa documentation ; un comportement différent est
  signalé sur iOS 17) et demande d'autorisation « réseau local ».

## 8. Installation sous Windows (impact : moyen)

PostgreSQL à installer, service Windows à créer, pare-feu à ouvrir,
antivirus parfois bloquant.

* **Fait** : un seul processus Node.js et un seul port ; mots de passe hachés
  avec une bibliothèque précompilée (aucun outil de compilation à installer) ;
  guide d'installation manuelle.
* **Fait (phase 7)** : installateur Windows (Node.js et PostgreSQL inclus,
  règle de pare-feu, raccourcis, sans service), essayé automatiquement sur un
  runner Windows de GitHub Actions.
* **À faire** : essai sur un vrai PC d'organisateur (assistant graphique,
  antivirus tiers, PC sans redistribuable Visual C++, Windows 10).

## 9. Données personnelles et RGPD (impact : moyen)

Données d'athlètes, souvent mineurs (date de naissance, club, poids, photos,
certificats).

* **Fait** : données uniquement locales ; permissions dédiées
  (`athletes.personal_data`, `athletes.anonymize`, `data.export`) ;
  champs d'anonymisation prévus dans le schéma ; journal d'audit.
* **Fait** : anonymisation d'un athlète (phase 2), export JSON d'une
  compétition sans secrets (phase 7).
* **À faire** : durée de conservation configurable et purge, mention
  d'information. La base légale et les durées de conservation sont à définir
  par l'organisation.

## 10. Versions récentes des bibliothèques (impact : faible à moyen)

NestJS 12, Prisma 7, Next.js 16, TypeScript 6 sont récents : moins de retours
d'expérience, changements possibles.

* **Fait** : versions verrouillées (`pnpm-lock.yaml`), tests automatiques
  à trois niveaux (unitaires, intégration avec PostgreSQL, navigateur).
* **À faire** : intégration continue (exécution des tests à chaque
  modification) quand le dépôt sera prêt à l'accueillir.

## 11. Écrans publics nombreux (impact : faible à moyen)

Dix écrans qui reçoivent chaque point en temps réel.

* **Fait (phase 6)** : salles Socket.IO par écran, compétition et aire ;
  événements réduits à des identifiants, chaque écran relit sa vue publique
  (regroupement des relectures côté écran et côté serveur) ; test
  d'intégration avec 40 écrans prévenus en même temps : relecture en ~150 ms
  (médiane), ~200–230 ms au plus, sur la machine de développement.
* **À vérifier** : même essai sur le PC organisateur réel et le Wi-Fi de la
  salle, avec de vrais téléviseurs (navigateurs intégrés parfois lents ou
  anciens).
