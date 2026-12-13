# Créer une compétition

Ordre de préparation : règlement, compétition, aires, catégories, puis
ouverture des inscriptions. Les inscriptions sont décrites dans
[Inscrire les athlètes](09-inscrire-les-athletes.md).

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
   * **Règles de combat** (Sanda, obligatoires) : durées,
     jugement, événements, décision. Voir le guide
     [Utiliser le module Sanda](12-sanda.md).
4. **Enregistrer**, puis **Valider**. Une version validée n'est plus
   modifiable ; son contenu reçoit une empreinte (SHA-256) qui permet de
   prouver qu'il n'a pas changé. Pour la faire évoluer : **Copier** en
   nouvelle version.

Par défaut, seul l'administrateur général peut saisir et valider les
règlements (voir [Utilisateurs et droits](18-utilisateurs-et-droits.md)).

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

Onglet **Aires** : numéro, nom, couleur, état. Le suivi des aires pendant la
compétition est décrit dans [Aires de compétition](14-aires.md). Les rôles de juge, d'arbitre ou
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
