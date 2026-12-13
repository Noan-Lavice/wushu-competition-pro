# Taolu : passages, notes et classements

Ce guide suit le déroulement d'une épreuve de Taolu : règles de notation,
ordre de passage, programme des aires, jury, puis chaque passage (table,
juges, juge-arbitre, direction de compétition) jusqu'à la publication du
classement et son impression. Il suppose la compétition préparée (catégories
Taolu, inscriptions validées) : voir [Créer une compétition](08-creer-une-competition.md) et [Inscrire les athlètes](09-inscrire-les-athletes.md).

> Le logiciel ne contient **aucune règle officielle**. Le nombre de juges, les
> groupes A / B / C, les notes, les déductions, les arrondis et les critères
> de départage viennent tous de la version de règlement que vous saisissez et
> validez. Les exemples de ce guide (un jury de 3 juges, notes sur 10) ne sont
> que des exemples.

## 1. Saisir les règles de notation

Menu **Règlements** → votre version Taolu (brouillon) → carte **Règles de
notation**. Aucun champ n'est pré-rempli.

* **Groupes de juges** : ajoutez un groupe par partie de la note (par exemple
  un seul groupe si votre règlement n'a qu'un jury, ou A, B et C s'il en a
  trois). Pour chacun :
  * code (A, B…), libellé, **nombre de juges**, **coefficient** ;
  * **mode de saisie** : *une note par juge*, *composantes* (le juge note
    chaque composante, la note est leur somme) ou *déductions* (le juge relève
    des fautes, sa note est la note de départ moins ses déductions) ;
  * note minimale et maximale, **pas de saisie** (ex. 0,01) ;
  * **calcul** : moyenne, médiane, somme, ou accord des juges (une déduction
    n'est retenue que si assez de juges l'ont relevée) ;
  * notes les plus hautes et les plus basses **écartées** ;
  * **arrondi** de la note du groupe (décimales et méthode).
* **Juge-arbitre** : s'il doit être présent pour commencer un passage, et ses
  déductions (code, libellé, valeur), retirées de la note finale.
* **Note finale** : arrondi et plancher éventuel.
* **Départage** : critères appliqués dans l'ordre quand deux athlètes ont la
  même note (meilleure note d'un groupe, meilleure moyenne des notes
  écartées…), puis ce qui se passe si l'égalité subsiste : *ex æquo* ou
  *décision de la direction de compétition* à la publication.

Enregistrez, puis **validez** la version (menu Règlements). Une version
validée ne change plus. Choisissez-la comme règlement Taolu dans le
formulaire de la compétition (création ou modification).

## 2. Établir l'ordre de passage

Fiche de la compétition → onglet **Ordre de passage**, une fois les
inscriptions clôturées. Pour chaque catégorie :

* **Tirer au sort** : la graine du tirage est affichée et conservée. La même
  graine redonne le même ordre (vous pouvez en saisir une pour rejouer un
  tirage fait ailleurs).
* **Ordre des dossards**.
* **Modifier l'ordre à la main** : flèches haut / bas, puis « Enregistrer cet
  ordre ».

Tant qu'aucun passage n'a commencé, l'ordre peut être refait ou supprimé ;
chaque changement est journalisé.

## 3. Programmer les passages sur les aires

Onglet **Programme Taolu** : cochez les passages en attente (ou tous),
choisissez l'**aire de destination** et cliquez **Ajouter au programme** (les
passages s'ajoutent en fin de programme, dans l'ordre de passage). Changez ensuite l'ordre avec les
flèches. Le lien **Pupitre Taolu** de chaque aire ouvre le pupitre des juges.

## 4. Composer le jury de chaque aire

Onglet **Aires** → bouton **Jury** de l'aire. Pour un juge Taolu, choisissez
le **groupe de juges** (A, B…) et le **siège** (1 au nombre de juges du
groupe). Placez aussi le **juge-arbitre** (fonction « Juge-arbitre Taolu »,
compte qui a le rôle Arbitre central) et la **table** (secrétaire de table).

Le jury est **recopié au début de chaque passage** : un changement de jury
vaut pour les passages suivants, pas pour celui en cours.

## 5. Conduire un passage

### La table : fiche du passage

Menu **Taolu** → votre aire, ou depuis le programme. La fiche montre l'état
du passage, ce qui empêche de commencer (compétition pas « en cours », jury
incomplet, autre passage en cours sur l'aire) et, une fois le passage noté,
le calcul détaillé.

* **Appeler** l'athlète, puis **Commencer**. Les juges peuvent noter dès le
  début.
* **Fin du passage** : la notation continue jusqu'à ce que toutes les notes
  attendues soient arrivées ; la note finale est alors calculée toute seule.
* **Non partant** (motif obligatoire), **Rétablir le passage**.
* **Annuler le départ** tant qu'aucune note ni déduction n'a été saisie.

### Les juges : pupitre de notation

Chaque juge ouvre **Pupitre Taolu** sur une tablette ou un téléphone (menu
Taolu → aire → Pupitre). Le pupitre suit tout seul le passage de l'aire et
affiche le siège du juge (« Juge A1 »).

* Saisir la note au pavé numérique (« , » pour la virgule), vérifier la
  valeur affichée « Note à envoyer », puis **Envoyer**.
* « **Note reçue** » confirme que le serveur l'a enregistrée. Une nouvelle
  note remplace la précédente tant que la notation n'est pas close.
* Si le réseau coupe, la note attend sur le pupitre et repart toute seule
  (sans être comptée deux fois). **Ne fermez pas la page** tant que le
  bandeau « Note en attente d'envoi » est affiché.
* Un juge ne voit que **sa** note tant que le passage n'est pas noté.
* Après la notation, le pupitre **reste sur le passage noté** jusqu'à ce que
  la table appelle ou commence le passage suivant. Le bouton « Passage
  suivant » permet de l'afficher plus tôt.

### Le juge-arbitre

Sur la fiche du passage :

* boutons des **déductions** du règlement (ex. « Temps (0,1) ») ; une
  déduction peut être annulée, elle reste visible barrée ;
* **Renvoyer la note** d'un juge (motif obligatoire) : le juge voit le motif
  sur son pupitre et saisit une nouvelle note ; l'ancienne reste visible,
  barrée.

## 6. Valider, publier, corriger une note

* **Valider la note** (direction de compétition) : la note finale et le
  calcul sont figés ; une révision est enregistrée.
* **Publier** (responsable des résultats, direction) : la note devient
  officielle.
* **Rouvrir pour correction** (motif obligatoire) : le passage repasse en
  « noté » ; après correction, la nouvelle validation crée une **nouvelle
  révision**. L'historique garde chaque révision, son auteur, son motif et sa
  note.

## 7. Classements, médailles et impression

Menu **Résultats** (ou onglet **Résultats** de la compétition). Filtres :
compétition, discipline, sexe.

* **Par catégorie** : classement **provisoire** calculé en direct, et
  classement **officiel** (dernière version publiée). Les obstacles à la
  publication sont listés (passages sans note validée, égalité à trancher).
* **Égalité à trancher** (si le règlement le prévoit) : ordonnez les athlètes
  à égalité avec les flèches avant de publier.
* **Publier le classement** : chaque publication crée une **nouvelle
  version** ; les précédentes sont conservées. Si un résultat change après
  publication, le classement est signalé « plus à jour » : publiez une
  nouvelle version.
* **Podiums**, **Médailles par club** (calculées sur les classements publiés,
  triées par or, puis argent, puis bronze), **Athlètes** (résultats de chaque
  athlète).
* **Imprimer** : mise en page dédiée (sans menus), à imprimer ou enregistrer
  en PDF depuis la fenêtre d'impression du navigateur.

Les classements Sanda (d'après les tableaux) apparaissent dans la même page.
