# Base de données

Toutes les données de la compétition sont dans une base **PostgreSQL 16**
installée avec le logiciel. Elle est privée : seul le serveur de ce PC y
accède, elle n'est pas joignable depuis le réseau.

## Rien à faire au quotidien

* La base démarre et s'arrête avec le serveur (raccourcis Démarrer et Arrêter).
* Les mises à jour du logiciel mettent la base à jour automatiquement.
* Les mots de passe de la base sont tirés au hasard à l'installation et
  propres à ce PC ; personne n'a besoin de les connaître.

## Où sont les données

| Élément | Emplacement |
|---|---|
| Fichiers de la base | `C:\ProgramData\Wushu Competition Pro\postgresql` |
| Port de la base | 54329, sur ce PC seulement (`localhost`) |
| Journal de la base | `C:\ProgramData\Wushu Competition Pro\journaux\postgresql.log` |
| Configuration | `C:\ProgramData\Wushu Competition Pro\config\wcp.env` |
| Mot de passe du superutilisateur `postgres` | `config\postgres-superutilisateur.txt` (lisible par un administrateur du PC) |

> Ne copiez pas le dossier `postgresql` pour sauvegarder : une copie faite
> pendant que la base tourne peut être inutilisable. Utilisez la page
> **Sauvegardes** (voir [Sauvegarde et restauration](16-sauvegarde-restauration.md)).

## Ce que contient la base

Règlements et leurs versions, compétitions, aires, catégories, athlètes,
clubs, inscriptions, pesées, combats, passages, notes, résultats,
classements, comptes, appareils, écrans publics et **journaux** (actions et
connexions). Les journaux et les compétitions archivées ne peuvent pas être
modifiés, même directement dans la base.

## Données personnelles

Les données restent sur le PC serveur : aucune n'est envoyée sur Internet.

* Seules les personnes autorisées voient la date de naissance complète, la
  licence, la nationalité et les notes d'un athlète.
* **Anonymiser** un athlète (menu Athlètes et clubs, administrateur) efface
  son nom, réduit sa date de naissance à l'année et supprime licence,
  nationalité, notes et documents. C'est irréversible ; ses résultats passés
  restent rattachés à la fiche anonyme.
* L'**export d'une compétition** (page Sauvegardes) produit un fichier JSON
  lisible contenant ses données, sans mots de passe ni secrets.
* Les sauvegardes contiennent toutes les données : gardez-les sur un support
  protégé et supprimez celles qui ne servent plus.

## Taille et performances

Une compétition de quelques centaines d'athlètes occupe quelques dizaines de
mégaoctets. Une sauvegarde complète prend quelques secondes. Le serveur a été
mesuré avec 40 écrans publics connectés ensemble (mise à jour en 0,15 s en
moyenne sur un ordinateur de développement).

## Utilisateurs avancés

Un outil comme pgAdmin peut se connecter à `localhost:54329` avec le compte
`postgres` (mot de passe dans `config\postgres-superutilisateur.txt`). Toute
modification directe de la base est à vos risques : faites d'abord une
sauvegarde.
