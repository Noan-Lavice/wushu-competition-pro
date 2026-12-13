# Utiliser l'application mobile des officiels

L'application permet aux juges, arbitres et secrétaires de table de saisir
depuis un téléphone ou une tablette, par le Wi-Fi de la salle, sans
Internet. Le serveur de la compétition reste l'autorité : chronomètre,
validations et résultats officiels sont tenus par lui.

> L'application n'a pas encore été essayée sur de vrais téléphones ou
> tablettes. Faites une répétition complète sur place, avec le Wi-Fi réel,
> avant la compétition.

## 1. Installer l'application

* **Android** : copiez le fichier APK fourni par l'organisation sur
  l'appareil et ouvrez-le (autorisez l'installation depuis cette source).
* **iPhone / iPad** : installation par TestFlight ou distribution réservée
  aux appareils déclarés par l'organisation (Apple l'impose).

Au premier accès au serveur, iOS demande l'autorisation d'accéder au
**réseau local** : répondez **Autoriser**, sinon l'application ne trouvera
pas le serveur (Réglages › Confidentialité › Réseau local pour corriger).

## 2. Appairer l'appareil au serveur

Chaque appareil est appairé une fois ; il garde ensuite l'adresse du serveur
et son secret dans le stockage sécurisé du téléphone.

### Avec un QR code (recommandé)

1. Sur un poste de gestion : menu **Appareils** › **Nouveau QR code
   d'appairage**. Choisissez éventuellement la compétition et l'aire, le
   nombre d'appareils qui pourront l'utiliser et sa durée de validité.
2. Dans l'application : donnez un nom à l'appareil (« Tablette juge 1 aire
   2 »), choisissez téléphone ou tablette, puis **Scanner le QR code**.
3. L'application essaie chaque adresse du QR code et vérifie qu'il s'agit
   bien du serveur attendu. L'appareil est aussitôt **autorisé**.

Le QR code ne sert qu'à appairer : il expire, s'use après le nombre
d'appareils prévu et peut être annulé dans la liste des QR codes récents.

### Sans QR code (adresse saisie à la main)

1. Dans l'application : **Adresse du serveur**, par exemple
   `192.168.1.20:4000` (l'adresse est indiquée dans **Serveur et réseau**
   sur le poste de gestion).
2. L'appareil apparaît **En attente** dans **Appareils** ; un administrateur
   clique sur **Autoriser**. L'application passe d'elle-même à l'écran de
   connexion.

## 3. Se connecter et choisir son outil

1. L'officiel se connecte avec **son propre compte** (identifiant et mot de
   passe). Plusieurs officiels peuvent se succéder sur le même appareil.
2. Le tableau de bord montre les aires où il a une fonction ; l'aire du QR
   code est signalée « Aire de cet appareil ».
3. Sur l'aire, seuls les outils de sa fonction apparaissent : pupitre de
   juge Sanda, saisies de l'arbitre et de la table, chronomètre, validation,
   notation Taolu, juge-arbitre Taolu. Chaque outil indique s'il fonctionne
   hors connexion.

Les écrans de saisie gardent l'écran allumé et vibrent à chaque appui.

## 4. Coupure du Wi-Fi

* En haut de chaque écran, la **barre de synchronisation** indique :
  « Connecté au serveur » ou « Hors connexion », le nombre de saisies en
  attente d'envoi et les saisies refusées à voir.
* **Hors connexion**, les points, notes et déductions sont **gardés sur
  l'appareil** (même si l'application est fermée ou le téléphone éteint) et
  partent automatiquement au retour du réseau. Une saisie n'est retirée de
  l'appareil qu'après la réponse du serveur, et un renvoi n'est jamais compté
  deux fois.
* Le chronomètre affiché hors connexion est une **estimation**. Une saisie
  faite pendant un round et arrivée après la fin de ce round **n'est pas
  comptée** : l'application l'affiche en rouge (« saisie non comptée ») avec
  le motif. Cliquez **J'ai vu** après en avoir informé l'arbitre.
* Le chronomètre, la validation des événements et des résultats, le rejet
  d'une note et l'annulation d'une saisie **exigent la connexion**.
* Ne vous déconnectez pas tant que des saisies attendent : elles partiraient
  au nom de leur auteur à sa prochaine connexion sur cet appareil.

L'écran **Synchronisation** détaille la file, le dernier envoi, le prochain
essai, l'écart d'horloge avec le serveur et propose un **test réseau** et le
bouton **Envoyer maintenant**. L'écran **Historique** liste toutes les
saisies de l'appareil et leur sort.

## 5. Révoquer un appareil (perte, vol, remplacement)

Dans **Appareils**, **Révoquer** sur la ligne de l'appareil. Ses sessions
sont fermées immédiatement : l'application revient à l'écran de connexion
avec un message, et toute nouvelle connexion est refusée tant que l'appareil
n'a pas été appairé à nouveau. Le bouton **Saisies** de chaque ligne montre
les saisies reçues de cet appareil et leur sort.

## 6. Changer de serveur

**Paramètres** › **Oublier ce serveur** efface l'adresse, le secret de
l'appareil et la session, puis ramène à l'appairage. Les saisies encore en
attente restent sur l'appareil et ne partiront qu'après un nouvel appairage
avec **ce même serveur** : l'application le rappelle avant de confirmer.
