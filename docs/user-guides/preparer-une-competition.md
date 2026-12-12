# Préparer une compétition

Ce guide suit l'ordre de préparation d'une compétition : règlement,
compétition, aires, catégories, inscriptions, pesées. Il correspond à la
phase 2 du logiciel. Les combats Sanda sont décrits dans
[Utiliser le module Sanda](utiliser-le-module-sanda.md) ; les passages Taolu
arrivent en phase 4.

## 1. Saisir le règlement

Le logiciel ne contient **aucune règle officielle préremplie**. Les catégories,
les bornes d'âge et de poids et les règles de pesée sont saisies à partir du
texte officiel (IWUF, fédération ou règlement propre à la compétition).

Menu **Règlements** :

1. **Nouveau règlement** : un code (`FFX-SANDA`), un nom, la discipline (Taolu
   ou Sanda) et la portée (IWUF, fédéral…). Un règlement regroupe les versions
   successives d'un même texte.
2. **+ Version** : numéro (`2026`), titre du texte officiel et **mode de calcul
   de l'âge**, à choisir selon le texte :
   * *âge exact à la date de référence* : l'anniversaire compte ;
   * *âge atteint dans l'année* : année de référence − année de naissance.
3. Dans l'éditeur de la version :
   * **Points à valider** : notez ce qui n'est pas encore confirmé par le
     texte. Tant qu'un point reste dans la liste, la version ne peut pas être
     validée. Cliquez sur **Confirmé** une fois le point vérifié.
   * **Catégories d'âge** : code, nom, sexe éventuel, âges minimum et maximum
     (bornes **incluses**).
   * **Catégories de poids** (Sanda) : code, nom, sexe, catégorie d'âge,
     minimum et maximum en kg. Laissez le minimum vide pour la catégorie la
     plus légère et le maximum vide pour la plus lourde. Lors de l'ajout d'une
     ligne, le minimum reprend le maximum de la ligne précédente : vérifiez-le
     dans le texte.
   * **Pesée** (Sanda, obligatoire) : tolérance au-dessus du maximum,
     tolérance en dessous du minimum (0 s'il n'y en a pas), et si un poids
     égal à la borne est accepté.
   * **Règles de combat** (Sanda, obligatoires depuis la phase 3) : durées,
     jugement, événements, décision. Voir le guide
     [Utiliser le module Sanda](utiliser-le-module-sanda.md).
4. **Enregistrer**, puis **Valider**. Une version validée n'est plus
   modifiable ; son contenu reçoit une empreinte (SHA-256) qui permet de
   prouver qu'il n'a pas changé. Pour la faire évoluer : **Copier** en
   nouvelle version.

Par défaut, seul l'administrateur général peut saisir et valider les
règlements (voir [Rôles et permissions](../architecture/roles-et-permissions.md)).

## 2. Créer la compétition

Menu **Compétitions** → **Nouvelle compétition** : nom, organisateur, lieu,
dates, **date de référence de l'âge** (à reprendre du règlement), disciplines et
version de règlement de chaque discipline (seules les versions validées sont
proposées ; vous pouvez la choisir plus tard).

La fiche de la compétition a cinq onglets : **Général**, **Aires**,
**Catégories**, **Inscriptions**, **Pesées** (Sanda).

**Dupliquer** crée une nouvelle compétition avec les mêmes paramètres, aires et
catégories, sans inscriptions, pesées ni rôles.

## 3. Aires

Onglet **Aires** : numéro, nom, couleur, état. Les rôles de juge, d'arbitre ou
de responsable d'aire peuvent ensuite être limités à une aire (menu
**Utilisateurs**, fiche du compte, portée « une aire »).

## 4. Catégories

Onglet **Catégories** :

1. **Reprendre les catégories du règlement** copie dans la compétition les
   catégories d'âge et de poids de la version choisie. Vous pouvez ensuite les
   ajuster pour cette compétition (une catégorie de poids hors règlement peut
   être marquée « exception fédérale », avec une note).
2. **Générer les catégories Sanda** crée une catégorie de compétition par
   catégorie de poids (code `S_âge_sexe_poids`, par exemple `S_JUN_M_M60`).
3. **Catégories de compétition** : ce sont elles qui reçoivent les inscriptions.
   Une catégorie Taolu indique l'épreuve (Changquan, Nanquan…) et
   éventuellement l'arme ; une catégorie Sanda indique sa catégorie de poids.
   Le **code** sert dans les fichiers d'import.

Une catégorie qui a des inscriptions ne peut plus changer de sexe, d'âge ou de
poids, ni être supprimée.

## 5. Ouvrir les inscriptions

Onglet **Général** → **Déroulement**. Les inscriptions ne s'ouvrent que si la
date de référence est renseignée, qu'un règlement validé est choisi pour
chaque discipline et que chaque discipline a au moins une catégorie ; ce qui
manque est affiché.

États : préparation → inscriptions ouvertes → inscriptions clôturées → en
cours → terminée → archivée. On peut revenir d'une étape, sauf après
l'archivage. Terminer et archiver demandent une permission dédiée ; une
compétition terminée ou archivée n'est plus modifiable, et l'archivage est
définitif (la base de données elle-même refuse toute modification).

## 6. Inscriptions

Onglet **Inscriptions** → **Inscrire** : recherchez l'athlète (ou créez-le avec
**Nouvel athlète**), choisissez la catégorie.

Contrôles faits par le serveur :

* **âge** à la date de référence, selon le mode du règlement : bloquant ;
* **sexe** compatible avec la catégorie : bloquant ;
* **poids déclaré** (Sanda, facultatif) : un écart donne seulement un
  **avertissement** ; seule la pesée officielle est bloquante ;
* un athlète ne peut être inscrit qu'une fois dans une catégorie ;
* nouvelles inscriptions seulement en préparation ou inscriptions ouvertes.

Le **dossard** est attribué automatiquement (1, 2, 3…) ; un athlète inscrit
dans plusieurs catégories garde le même dossard.

Une inscription est **à valider**, **validée**, **refusée** ou **annulée**.
Cliquez sur une ligne pour la valider, la refuser (motif facultatif),
l'annuler, la remettre à valider, ou modifier sa catégorie, son poids déclaré,
son paiement et son dossier.

## 7. Importer un fichier (CSV ou Excel)

Onglet **Inscriptions** → **Importer**. Le fichier est lu sur votre poste ; le
serveur contrôle ensuite chaque ligne.

* Formats : **.xlsx** (première feuille) ou **.csv** (point-virgule ou virgule ;
  UTF-8 ou l'encodage par défaut d'Excel en français). L'ancien format **.xls**
  n'est pas lu : enregistrez le fichier en .xlsx.
* Une ligne par inscription, colonnes reconnues par leur intitulé (sans tenir
  compte des accents ni des majuscules). **Modèle CSV** télécharge les
  intitulés attendus :

  | Colonne | Obligatoire | Exemples |
  |---|---|---|
  | Nom | oui | Dupont |
  | Prénom | oui | Jean |
  | Date de naissance | oui | 03/05/2010, 2010-05-03, ou date Excel |
  | Sexe | oui | M, F, H, Homme, Femme |
  | Catégorie | oui | code de la catégorie de compétition (`S_JUN_M_M60`) |
  | Club | non | créé s'il n'existe pas (option) |
  | Licence | non | |
  | Nationalité | non | code à 3 lettres (FRA) |
  | Poids déclaré | non | 59,5 |

* **Contrôler le fichier** : rien n'est enregistré ; le rapport indique, ligne
  par ligne, les erreurs et avertissements, et ce qui sera créé.
* **Importer** : par défaut, rien n'est importé tant qu'une ligne est en erreur.
  Cochez « Importer les lignes correctes… » pour importer seulement les lignes
  sans erreur. L'import est fait en une seule fois : soit tout est enregistré,
  soit rien.
* Un athlète déjà connu (même nom, prénom et date de naissance, ou même licence)
  est réutilisé au lieu d'être recréé.

## 8. Pesées (Sanda)

Onglet **Pesées** : liste des athlètes à peser (filtre par état et par
catégorie). **Peser** → poids mesuré → **Enregistrer la pesée**. Le serveur
calcule le résultat à partir des bornes de la catégorie et des règles de pesée
du règlement, et affiche la raison d'une non-conformité (« Trop lourd pour
« -60 kg » (limite 60 kg) »).

* Une pesée enregistrée ne peut être ni modifiée ni supprimée.
* Une **nouvelle pesée** du même athlète doit être faite par une personne qui a
  la permission d'autoriser les repesées ; elle est enregistrée comme essai
  suivant, avec le nom de la personne qui l'a autorisée.
* **Changement de catégorie** après une pesée : modifiez la catégorie de
  l'inscription ; l'état de pesée est recalculé à partir de la dernière pesée.
  Le changement de catégorie après une pesée non conforme est une décision de
  l'organisation : vérifiez ce que prévoit votre règlement.

## 9. Athlètes et clubs

Menu **Athlètes et clubs** : annuaire commun à toutes les compétitions.

* La date de naissance complète, la licence, la nationalité et les notes ne
  sont visibles que par les personnes autorisées (sinon : année de naissance
  seulement).
* **Anonymiser** (administrateur) remplace le nom, réduit la date de naissance
  à l'année et supprime la licence, la nationalité, les notes et les documents.
  C'est **irréversible** ; les résultats passés restent rattachés à la fiche
  anonyme.
* Les coordonnées du contact d'un club ne sont visibles que par les personnes
  qui gèrent les clubs.
