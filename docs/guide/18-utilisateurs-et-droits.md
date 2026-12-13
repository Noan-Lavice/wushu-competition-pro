# Utilisateurs et droits

Chaque personne se connecte avec un compte. Ce qu'elle peut faire dépend des
**rôles** attribués à son compte, chacun avec une **portée** : tout le
serveur, une compétition, ou une aire.

## 1. Première connexion de l'administrateur

1. Ouvrez l'interface (raccourci **Démarrer Wushu Competition Pro**, ou
   `http://<IP du PC>:4000`).
2. Identifiant `admin`, mot de passe affiché à la fin de l'installation
   (copie dans `C:\ProgramData\Wushu Competition Pro\config\premier-mot-de-passe-admin.txt`,
   lisible par un administrateur du PC).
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

## 7. Mon compte

Menu utilisateur (en haut à droite) → **Mon compte et mes sessions** : changer son mot de
passe, voir et fermer ses propres sessions.

## 8. Les rôles système

| Rôle | Description |
|---|---|
| Administrateur général | Accès complet au serveur, aux comptes, aux appareils et aux sauvegardes |
| Organisateur | Administre une ou plusieurs compétitions de bout en bout |
| Directeur de compétition | Pilote le déroulement sportif : aires, tableaux, combats, passages et résultats |
| Responsable d'aire | Gère les rencontres et les passages de son aire |
| Responsable de pesée | Enregistre les pesées officielles Sanda |
| Arbitre central | Valide les événements des combats Sanda ; juge-arbitre en Taolu (déductions, contrôle des notes) |
| Juge Taolu | Saisit ses notes, uniquement sur les passages de son affectation |
| Juge Sanda | Saisit ses décisions, uniquement sur les combats de son affectation |
| Secrétaire de table | Tient le chronomètre et la feuille de match, ou conduit les passages Taolu, sur son aire |
| Responsable des résultats | Contrôle, publie et exporte les résultats et classements |
| Responsable du tableau public | Configure les écrans publics |
| Consultation seule | Consulte les informations sans rien modifier |

La matrice exacte des permissions est affichée dans **Rôles et permissions**.
Les permissions sensibles (comptes, sauvegardes, restauration, archivage) ne
peuvent être attribuées que par quelqu'un qui les détient.

## 9. Bonnes pratiques

* Un compte **personnel** par officiel quand c'est possible : le journal
  indique qui a saisi ou validé quoi.
* Limitez les rôles de juge et d'arbitre à **leur aire**.
* Gardez un second compte administrateur de secours, avec un mot de passe
  rangé en lieu sûr.
* En fin de compétition, **désactivez** les comptes temporaires.
* Un appareil perdu se **révoque** dans **Appareils** (voir [Android](06-android.md)).
