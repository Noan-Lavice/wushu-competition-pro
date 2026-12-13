# Tablettes et téléphones Android

Les officiels (juges, arbitres, table) peuvent saisir depuis une tablette ou
un téléphone de deux façons :

* l'**application mobile** des officiels : elle garde les saisies pendant une
  coupure du Wi-Fi et les envoie au retour du réseau ;
* le **navigateur** (Chrome) : l'interface web et ses pupitres, sans
  installation, mais sans saisie hors connexion.

> L'application n'a pas encore été essayée sur de vraies tablettes ni de vrais
> téléphones (seulement sur un émulateur Android). Faites une répétition
> complète sur place avant la compétition.

## 1. Installer l'application

1. Copiez le fichier `wushu-competition-pro-android.apk` sur l'appareil
   (câble USB, clé, ou téléchargement avant la compétition).
2. Ouvrez-le depuis l'application Fichiers. Android demande d'**autoriser
   l'installation depuis cette source** : acceptez pour cette application
   seulement.
3. Android 7.0 ou plus récent.

Le fichier actuel est une version d'essai, signée avec une clé de test : il
ne vient pas du Play Store, Play Protect peut afficher un avertissement.

## 2. Appairer l'appareil au serveur

Chaque appareil est appairé une fois ; il garde ensuite l'adresse du serveur
et son secret dans le stockage sécurisé du téléphone.

### Avec un QR code (conseillé)

1. Sur un poste de gestion : menu **Appareils** > **Nouveau QR code
   d'appairage**. Choisissez éventuellement la compétition et l'aire, le
   nombre d'appareils qui pourront l'utiliser et sa durée de validité.
2. Dans l'application : donnez un nom à l'appareil (« Tablette juge 1 aire
   2 »), choisissez téléphone ou tablette, puis **Scanner le QR code**.
3. L'application essaie chaque adresse du QR code et vérifie qu'il s'agit
   bien du serveur attendu. L'appareil est aussitôt **autorisé**.

Le QR code ne sert qu'à appairer : il expire, s'use après le nombre
d'appareils prévu et peut être annulé dans la liste des QR codes récents.

### Sans QR code

1. Dans l'application : **Adresse du serveur**, par exemple
   `192.168.1.20:4000` (page **Serveur et réseau** du poste de gestion).
2. L'appareil apparaît **En attente** dans **Appareils** ; un administrateur
   clique sur **Autoriser**. L'application passe d'elle-même à la connexion.

L'application se connecte en **HTTP**. Son fonctionnement en HTTPS avec
l'autorité locale n'a pas encore été essayé.

## 3. Se connecter et saisir

1. L'officiel se connecte avec **son propre compte**. Plusieurs officiels
   peuvent se succéder sur le même appareil.
2. Le tableau de bord montre les aires où il a une fonction ; l'aire du QR
   code est signalée « Aire de cet appareil ».
3. Sur l'aire, seuls les outils de sa fonction apparaissent : pupitre de
   juge Sanda, saisies de l'arbitre et de la table, chronomètre, validation,
   notation Taolu, juge-arbitre Taolu. Chaque outil indique s'il fonctionne
   hors connexion.

Les écrans de saisie gardent l'écran allumé et vibrent à chaque appui.

## 4. Coupure du Wi-Fi

* La **barre de synchronisation** en haut de chaque écran indique
  « Connecté au serveur » ou « Hors connexion », le nombre de saisies en
  attente et les saisies refusées.
* **Hors connexion**, les points, notes et déductions sont **gardés sur
  l'appareil** (même application fermée ou téléphone éteint) et partent
  automatiquement au retour du réseau. Un renvoi n'est jamais compté deux fois.
* Le chronomètre affiché hors connexion est une **estimation**. Une saisie
  faite pendant un round et arrivée après la fin de ce round **n'est pas
  comptée** : l'application l'affiche en rouge avec le motif. Touchez
  **J'ai vu** après en avoir informé l'arbitre.
* Le chronomètre, les validations, le rejet d'une note et l'annulation d'une
  saisie **exigent la connexion**.
* Ne vous déconnectez pas tant que des saisies attendent.

L'écran **Synchronisation** détaille la file d'attente, l'écart d'horloge
avec le serveur et propose un **test réseau** et **Envoyer maintenant**.

## 5. Réglages conseillés de l'appareil

* Données mobiles coupées (ou « basculer vers les données mobiles » désactivé).
* Économiseur de batterie désactivé pour l'application, appareil chargé.
* Mise en veille de l'écran : 10 minutes ou plus.

## 6. Révoquer ou changer de serveur

* **Perte, vol, remplacement** : dans **Appareils**, **Révoquer** sur la
  ligne de l'appareil. Ses sessions sont fermées immédiatement.
* **Paramètres** > **Oublier ce serveur** efface l'adresse, le secret et la
  session. Les saisies encore en attente ne partiront qu'après un nouvel
  appairage avec ce même serveur.
* **Paramètres** > **Nouvelle adresse du même serveur** : si l'adresse IP du
  PC a changé (l'application vérifie qu'il s'agit du même serveur).

## 7. Utiliser le navigateur (sans application)

Ouvrez `http://<IP du PC>:4000` dans Chrome et connectez-vous. Pour le
HTTPS, installez d'abord l'autorité du serveur : page `/certificat/`,
onglet Android.
