# iPhone et iPad

Sur iPhone et iPad, deux possibilités :

* le **navigateur Safari** : interface web et pupitres, sans installation,
  mais sans saisie hors connexion ;
* l'**application mobile** des officiels, avec saisie hors connexion. Apple
  n'autorise son installation qu'après signature avec un compte Apple (voir
  plus bas).

> L'application n'a été essayée que sur le simulateur iPhone de Xcode, pas
> sur un vrai iPhone ou iPad.

## 1. Avec Safari (sans installation)

1. Connectez l'appareil au Wi-Fi de la salle.
2. Ouvrez `http://<IP du PC>:4000` (QR code sur la page **Serveur et
   réseau** : l'appareil photo de l'iPhone l'ouvre directement).
3. Connectez-vous avec le compte de l'officiel.
4. Option : **Partager** > **Sur l'écran d'accueil** pour un accès direct.

Pour le HTTPS, installez d'abord l'autorité du serveur : ouvrez
`http://<IP du PC>:4000/certificat/` dans **Safari**, onglet iPhone / iPad :

1. touchez **Télécharger** puis **Autoriser** ;
2. Réglages > **Profil téléchargé** > **Installer** (code de l'appareil) ;
3. Réglages > Général > Informations > **Réglages des certificats** :
   activez la confiance totale pour « Wushu Competition Pro ».

Comparez l'empreinte affichée sur la page avec celle du PC serveur.

## 2. Installer l'application

Le fichier `wushu-competition-pro-ios-non-signee.ipa` n'est **pas signé**.
Apple impose une signature pour l'installer :

* **Compte Apple gratuit** : avec un outil comme Sideloadly (sur un PC ou un
  Mac relié à l'iPhone par câble), signez et installez l'IPA avec votre
  identifiant Apple. L'application cesse de s'ouvrir au bout de **7 jours** :
  réinstallez-la avant la compétition. Activez le **mode développeur**
  (Réglages > Confidentialité et sécurité) si iOS le demande.
* **Compte Apple Developer** (payant) : distribution par TestFlight ou aux
  appareils déclarés, valable un an.

iPhone ou iPad sous iOS 16.4 ou plus récent.

## 3. Autoriser le réseau local

Au premier accès au serveur, iOS demande l'autorisation d'accéder au
**réseau local** : répondez **Autoriser**, sinon l'application ne trouvera
pas le serveur. Pour corriger : Réglages > Confidentialité et sécurité >
Réseau local > Wushu Competition Pro.

## 4. Utilisation

L'appairage, la connexion, les saisies, la coupure du Wi-Fi et la révocation
fonctionnent comme sur Android : voir [Tablettes et téléphones
Android](06-android.md), sections 2 à 6.

Réglages conseillés : **Verrouillage automatique** sur Jamais pendant la
compétition (Réglages > Luminosité et affichage), mode Économie d'énergie
désactivé, données cellulaires coupées.
