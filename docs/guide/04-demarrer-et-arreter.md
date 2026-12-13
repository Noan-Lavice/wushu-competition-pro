# Démarrer et arrêter le serveur

## Démarrer

Double-cliquez sur **Démarrer Wushu Competition Pro** (Bureau ou menu
Démarrer). En quelques secondes :

1. la base de données démarre ;
2. le serveur démarre (la première fois après une installation ou une mise à
   jour, il met la base à jour et crée ses certificats : jusqu'à une minute) ;
3. le navigateur s'ouvre sur `http://localhost:4000`.

Rien ne reste affiché : le serveur tourne en arrière-plan, même si vous
fermez le navigateur. Pour rouvrir l'interface, relancez le raccourci (il ne
démarre pas un second serveur) ou ouvrez `http://localhost:4000`.

Si l'option **Démarrer le serveur à chaque ouverture de session** a été
choisie à l'installation, le serveur démarre seul quand vous ouvrez votre
session Windows, sans ouvrir le navigateur.

## Vérifier

Le raccourci **État du serveur et adresses** indique :

* si le serveur et la base sont démarrés ;
* les adresses à saisir sur les tablettes, téléphones et écrans
  (par exemple `http://192.168.1.20:4000` et `https://192.168.1.20:4443`) ;
* l'état de la règle du pare-feu et la catégorie (Privé / Public) de chaque
  réseau connecté.

Dans l'interface, la page **Serveur et réseau** donne les mêmes
informations, avec des QR codes à scanner.

## Arrêter

Double-cliquez sur **Arrêter le serveur** et confirmez. Le serveur puis la
base s'arrêtent proprement.

Pendant l'arrêt, les tablettes et écrans perdent la connexion :

* les saisies faites hors connexion restent sur les tablettes et partent au
  redémarrage ;
* un chronomètre en cours est **retrouvé au redémarrage** dans l'état où le
  serveur l'a enregistré : vérifiez-le avec l'arbitre avant de reprendre ;
* les écrans publics se reconnectent seuls.

Arrêtez le serveur en fin de journée, avant d'éteindre le PC, et avant
d'installer une mise à jour (l'installateur le fait aussi).

## Si le serveur ne démarre pas

Un message indique la cause et le dossier des journaux
(`C:\ProgramData\Wushu Competition Pro\journaux`) :

| Fichier | Contenu |
|---|---|
| `lanceur.log` | Démarrages et arrêts, erreurs des raccourcis |
| `serveur.log` | Journal du serveur (au-delà de 10 Mo, l'ancien devient `serveur.log.1`) |
| `postgresql.log` | Journal de la base de données |

Causes fréquentes :

* **Port déjà utilisé** (4000, 4443 ou 54329) par un autre logiciel :
  fermez-le, ou changez le port dans `config\wcp.env` (voir
  [Installation](02-installation-windows.md)).
* **Disque plein** : libérez de la place, supprimez d'anciennes sauvegardes
  après les avoir copiées.
* **Arrêt brutal du PC** pendant la compétition : relancez **Démarrer**. La
  base se répare elle-même au démarrage ; si elle n'y parvient pas,
  restaurez la dernière sauvegarde.
