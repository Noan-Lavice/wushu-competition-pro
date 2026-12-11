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
* **À faire** : file d'attente locale sur mobile et renvoi automatique
  (phase 5) ; recommandation matérielle (routeur dédié, 5 GHz, PC
  organisateur en Ethernet) dans le guide réseau (phase 7) ; tests de charge
  avec le nombre réel d'appareils (phase 6).

## 2. Saisies concurrentes et doublons (impact : très élevé)

Deux juges qui notent en même temps, un appareil qui renvoie la même action
après une reconnexion : un point compté deux fois fausse un combat.

* **Fait** : chaque événement de score et chaque note porte un identifiant
  unique généré par l'appareil (`client_event_id`, contrainte unique en base) ;
  le serveur est l'arbitre final ; transactions PostgreSQL ; résultats validés
  non supprimables.
* **À faire** : verrouillage optimiste (numéro de version) sur les combats et
  passages, rejeu idempotent des événements hors ligne (phases 3 à 5).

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
* **À faire** : sauvegardes automatiques et vérifiées, restauration guidée
  (phase 7) ; procédure « PC de secours » ; recommandations (onduleur, mises
  à jour Windows suspendues pendant l'événement).

## 6. HTTP en clair sur le réseau local (impact : moyen)

Le serveur fonctionne en HTTP. Sur un réseau Wi-Fi partagé, un tiers
connecté au même réseau pourrait intercepter le trafic.

* **Fait** : cookie `httpOnly`, jetons stockés sous forme d'empreinte,
  protection CSRF, sessions révocables ; option `SESSION_COOKIE_SECURE` prête
  pour HTTPS.
* **À faire** : HTTPS local avec un certificat propre à l'installation et
  installation de ce certificat sur les appareils (phase 7). En attendant,
  utiliser un réseau Wi-Fi **protégé par mot de passe et réservé à
  l'organisation**.

## 7. Installation des applications mobiles sans Internet (impact : moyen)

* Android : installation d'un fichier APK possible hors ligne.
* iOS : Apple impose une distribution via TestFlight, l'App Store ou un
  compte entreprise, donc **un accès Internet au moment de l'installation**
  et un compte développeur Apple.
* **Alternative** : les juges peuvent utiliser l'interface web sur le
  navigateur du téléphone (même serveur, sans installation). À trancher en
  phase 5.

## 8. Installation sous Windows (impact : moyen)

PostgreSQL à installer, service Windows à créer, pare-feu à ouvrir,
antivirus parfois bloquant.

* **Fait** : un seul processus Node.js et un seul port ; mots de passe hachés
  avec une bibliothèque précompilée (aucun outil de compilation à installer) ;
  guide d'installation manuelle.
* **À faire** : installateur Windows (PostgreSQL inclus, service, règle de
  pare-feu, raccourcis) en phase 7. **Les étapes Windows n'ont pas encore été
  exécutées sur un vrai poste Windows** : les tests de la phase 1 ont tourné
  sous Linux.

## 9. Données personnelles et RGPD (impact : moyen)

Données d'athlètes, souvent mineurs (date de naissance, club, poids, photos,
certificats).

* **Fait** : données uniquement locales ; permissions dédiées
  (`athletes.personal_data`, `athletes.anonymize`, `data.export`) ;
  champs d'anonymisation prévus dans le schéma ; journal d'audit.
* **À faire** : écrans d'anonymisation et d'export, durée de conservation
  configurable, mention d'information (phase 2 et phase 7). La base légale et
  les durées de conservation sont à définir par l'organisation.

## 10. Versions récentes des bibliothèques (impact : faible à moyen)

NestJS 12, Prisma 7, Next.js 16, TypeScript 6 sont récents : moins de retours
d'expérience, changements possibles.

* **Fait** : versions verrouillées (`pnpm-lock.yaml`), tests automatiques
  à trois niveaux (unitaires, intégration avec PostgreSQL, navigateur).
* **À faire** : intégration continue (exécution des tests à chaque
  modification) quand le dépôt sera prêt à l'accueillir.

## 11. Écrans publics nombreux (impact : faible à moyen)

Dix écrans qui reçoivent chaque point en temps réel.

* **À faire** : salles Socket.IO par aire et par écran, messages minimaux,
  test de charge (phase 6).
