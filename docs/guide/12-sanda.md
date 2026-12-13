# Sanda : combats

Ce guide suit le déroulement d'un tournoi de Sanda : règles de combat, tirage,
programme des aires, jury, puis chaque combat (table, arbitre, juges) jusqu'à
la publication du résultat. Il suppose la compétition préparée (catégories,
inscriptions validées, pesées) : voir [Créer une compétition](08-creer-une-competition.md) et [Inscrire les athlètes](09-inscrire-les-athletes.md).

> Le logiciel ne contient **aucune règle officielle**. Toutes les valeurs
> (durées, points, pénalités, départages) viennent de la version de règlement
> que vous saisissez et validez.

## 1. Saisir les règles de combat

Menu **Règlements** → votre version Sanda (brouillon) → carte **Règles de
combat**. Cochez « Les règles de combat de ce texte sont renseignées », puis :

* **Durées** : nombre de rounds, durée d'un round et du repos, en secondes.
  « Durées propres à une catégorie d'âge » pour les catégories qui ont des
  durées différentes (un champ vide reprend la valeur générale).
* **Jugement** :
  * *une feuille par juge de côté* : chaque juge pointe sur sa propre feuille
    (indiquez le nombre de juges) ;
  * *feuille unique tenue par la table* : la table saisit tout.
* **Événements** : tout ce qui peut être saisi pendant un combat. Pour chacun :
  * code et libellé (le libellé est écrit sur les boutons) ;
  * nature (technique, pénalité, compte / constat, information) ;
  * **saisi par** : les juges de côté (compté sur la seule feuille du juge) ou
    l'arbitre / la table (compté sur toutes les feuilles) ;
  * points, et à qui ils vont (l'athlète désigné ou son adversaire) ;
  * « compte seulement après validation par l'arbitre central » ;
  * une **limite** éventuelle : « à partir de N par round / par combat,
    l'athlète perd » (victoire technique de l'adversaire ou disqualification).
* **Décision** : le combat se gagne aux rounds ou au total des points ; règle
  de vote des feuilles (plus de voix que l'adversaire, ou majorité absolue) ;
  rounds gagnés qui donnent la victoire ; rounds supplémentaires en cas
  d'égalité ; critères de départage d'un round et du combat, dans l'ordre (le
  moins / le plus d'un événement, le plus de points, le plus léger à la pesée).
* **Tableaux** : combat pour la 3e place, deux médailles de bronze, ou pas de
  3e place.

Un champ vide est refusé à l'enregistrement : rien n'est pré-rempli. Ce qui
n'est pas clair dans votre texte va dans les **points à valider**.

## 2. Tirer les tableaux

Quand les inscriptions sont **clôturées** (ou la compétition **en cours**) :
fiche de la compétition → onglet **Tableaux**.

1. Sur la ligne d'une catégorie (au moins deux athlètes), **Générer**.
2. Choisissez le format : **élimination directe** ou **poule** (chacun contre
   chacun).
3. Options : seulement les athlètes à la pesée conforme (conseillé) ; éviter
   deux athlètes du même club au premier tour.
4. **Têtes de série** (élimination) : numérotez 1, 2, 3… sans trou. Elles sont
   placées aux positions habituelles et reçoivent en priorité les exemptions
   de premier tour.
5. **Tirer au sort**.

La **graine du tirage** est affichée : en la saisissant à nouveau (champ
« Graine » de la fenêtre de tirage), on obtient exactement le même tirage avec
les mêmes participants. Tant qu'aucun combat n'a commencé, vous pouvez
**refaire le tirage**, **échanger deux positions** (hors têtes de série) ou
**supprimer** le tableau ; tout est noté dans le journal.

## 3. Programmer les combats sur les aires

Onglet **Programme** :

* cochez les combats à programmer (ou « Tout sélectionner »), choisissez l'aire,
  **Ajouter au programme** : ils s'ajoutent à la fin de l'aire ;
* les flèches changent l'ordre ; la croix retire un combat du programme ;
* un combat commencé ne change plus d'aire ni de place.

Le **combat actuel** d'une aire est celui en cours, sinon le premier combat
prêt (deux athlètes connus) dans l'ordre du programme.

## 4. Composer le jury de chaque aire

Onglet **Aires** → bouton **Jury** de l'aire : ajoutez l'arbitre central, les
juges de côté (un siège chacun : 1, 2, 3…), le secrétaire de table.

Ce sont des comptes utilisateurs. Chacun doit aussi avoir le **rôle**
correspondant sur l'aire ou la compétition (menu **Utilisateurs**) ; sinon la
fenêtre indique « rôle manquant ». Le jury est **recopié dans le combat au
moment où il commence** : changer le jury ensuite ne modifie pas un combat
déjà commencé.

## 5. Jouer un combat

### La table : feuille de combat

Programme → icône d'ouverture d'un combat (ou menu **Sanda** → « Feuille du
combat en cours »).

* **Commencer le combat** : refusé tant qu'une condition manque (compétition
  pas « en cours », athlète inconnu, siège de juge vide, pas d'arbitre alors
  que des événements demandent sa validation, autre combat en cours sur
  l'aire) ; la raison est affichée.
* Le **chronomètre officiel** est tenu par le serveur : tous les écrans
  affichent le même temps. Boutons : commencer le round, **Arrêt** (motif
  facultatif), **Reprise**, **Fin du round**, **Fin du repos**. À l'arrêt :
  **Corriger le temps** (temps restant) et **Remettre le round à zéro**, notés
  dans le journal. La fin du round et la fin du repos arrivent **toutes seules**
  à l'heure exacte, même si personne ne touche à rien.
* Boutons rouges et bleus des événements de l'arbitre ou de la table (chute,
  avertissement… selon votre règlement), utilisables pendant un round.
* **Événements** : la liste de tout ce qui a été saisi, avec l'heure, le temps
  du round, l'auteur. Un événement annulé ou refusé reste visible, barré.
* **Feuilles de pointage** : les points de chaque feuille par round et le
  vainqueur de chaque round, calculés par le serveur.
* **Journal du chronomètre** : chaque action, avec son auteur (ou « serveur »).

Si le serveur redémarre pendant un round, le chronomètre est remis **à
l'arrêt** et signalé « repris après redémarrage » : vérifiez le temps,
corrigez-le si besoin, puis reprenez.

### L'arbitre central

Il ouvre la même feuille de combat. Les événements qui demandent sa
validation apparaissent « À valider » : **Valider** ou **Refuser**. Il peut
aussi **annuler** un événement et **arrêter le combat sur décision** (victoire
technique, abandon, disqualification, forfait, décision), avec une explication
obligatoire.

### Les juges de côté : pupitre

Chaque juge se connecte sur une tablette ou un téléphone, menu **Sanda** →
**Pupitre** de son aire. Le pupitre :

* suit **automatiquement** le combat actuel de l'aire ;
* affiche le chronomètre, le numéro de siège et les points de **sa propre
  feuille** pour le round en cours ;
* présente de grands boutons rouges et bleus, un par événement « juge » du
  règlement, actifs seulement pendant un round ;
* permet d'**annuler** ses trois dernières saisies tant que l'arbitre ne les a
  pas traitées.

Si le Wi-Fi coupe, la saisie reste « en attente d'envoi » et repart toute
seule au retour du réseau, sans doublon. **Ne fermez pas la page** tant qu'une
saisie est en attente : elle serait perdue.

## 6. Valider, publier, corriger le résultat

À la fin du combat, la feuille affiche le **résultat calculé** (vainqueur,
méthode, explication : « 2-0 aux rounds », « départage : plus léger à la
pesée »…) ou **« décision requise »** si le règlement ne départage pas.

* **Valider le résultat** (directeur de compétition) : confirmer le calcul, ou
  choisir l'autre vainqueur avec un motif. Refusé tant que des événements
  attendent la validation de l'arbitre. Le vainqueur avance dans le tableau
  (et le perdant d'une demi-finale va au combat pour la 3e place s'il existe).
* **Publier** (responsable des résultats) : le résultat validé devient public.
* **Corriger** un résultat validé : nouveau vainqueur, méthode et motif
  obligatoire. L'ancienne version reste dans l'**historique du résultat**. Si
  le vainqueur change, le tableau est mis à jour tant que le combat suivant n'a
  pas commencé (sinon la correction est refusée).

Le **podium** (élimination directe) ou le **classement de la poule** s'affiche
dans l'onglet Tableaux. Une égalité de poule que les victoires et la
confrontation directe ne départagent pas est marquée d'un astérisque : à
trancher selon votre règlement.
