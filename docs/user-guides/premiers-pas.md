# Premiers pas

Ce guide couvre les comptes, les rôles, les journaux et le serveur. La
préparation d'une compétition (règlement, catégories, inscriptions, pesées) est
décrite dans [Préparer une compétition](preparer-une-competition.md). Les
modules encore à venir (Sanda, Taolu, écrans) apparaissent grisés dans le menu
avec la phase où ils arrivent.

## 1. Première connexion de l'administrateur

1. Ouvrez l'adresse affichée au démarrage du serveur
   (`http://<IP du PC>:4000`).
2. Identifiant `admin`, mot de passe initial (affiché par `pnpm db:seed` ou
   choisi dans `.env`).
3. Choisissez immédiatement votre mot de passe définitif (10 caractères
   minimum, au moins une lettre et un chiffre).

## 2. Créer les comptes des officiels

Menu **Utilisateurs** → **Nouvel utilisateur** :

* **Identifiant de connexion** : en minuscules, par exemple `juge.aire1`.
* **Nom affiché** : ce que verront les autres (« Juge Aire 1 »).
* **Mot de passe initial** : provisoire, à transmettre à la personne. Elle
  devra le changer à sa première connexion (case cochée par défaut).

Un compte peut être partagé par poste (« Table aire 1 ») ou personnel. Le
journal enregistre toujours quel compte a fait quoi : des comptes
personnels donnent une traçabilité plus fine.

## 3. Attribuer un rôle

Cliquez sur un compte → section **Rôles** :

1. **Portée** : globale (toutes les compétitions), une compétition, ou une aire ;
2. **Rôle** : seuls les rôles autorisés pour cette portée sont proposés (un juge
   ne s'attribue pas globalement, par exemple) ;
3. pour une compétition ou une aire : choisissez la **compétition**, puis
   l'**aire** ;
4. **Attribuer**.

Un rôle limité à une aire donne, au niveau de la compétition, uniquement la
consultation.

Vous ne pouvez attribuer que des rôles dont vous détenez vous-même les
permissions sensibles : un organisateur ne peut pas créer d'administrateur.

## 4. Gérer un compte

Depuis la fiche d'un compte :

* **Modifier** le nom ou l'e-mail ;
* **Réinitialiser le mot de passe** : un nouveau mot de passe provisoire,
  les sessions ouvertes sont fermées ;
* **Déverrouiller** après 5 échecs de connexion ;
* **Désactiver** : la personne est déconnectée immédiatement, partout ;
* **Sessions ouvertes** : voir les appareils connectés et les fermer.

## 5. Rôles personnalisés

Menu **Rôles et permissions** : la matrice montre les permissions de chaque
rôle. Les 12 rôles système ne se modifient pas. **Rôle personnalisé** permet d'en
créer un avec les permissions de votre choix (par exemple un « Contrôleur de
licences » en lecture seule).

## 6. Journaux

Menu **Journaux** :

* **Actions** : création de compte, attribution de rôle, réinitialisation…
  avec l'auteur, la date, l'adresse et le détail avant / après ;
* **Connexions** : chaque tentative, réussie ou refusée, avec le motif
  (mot de passe incorrect, compte verrouillé, compte désactivé…).

Ces journaux ne peuvent être ni modifiés ni supprimés, même directement dans
la base de données.

## 7. Serveur et réseau

Menu **Serveur et réseau** : adresses à donner aux appareils, état de la
base, version, et la liste des vérifications réseau avant l'événement
(voir [../network/reseau-local.md](../network/reseau-local.md)).

## 8. Mon compte

Menu utilisateur (en haut à droite) → **Mon compte et mes sessions** : changer son mot de
passe, voir et fermer ses propres sessions.
