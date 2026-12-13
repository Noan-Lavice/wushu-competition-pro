# Aires de compétition

Une aire est un tapis (Taolu) ou un ring / leitai (Sanda). Elle a son
programme, son jury, ses appareils et ses écrans. Les aires se créent dans
l'onglet **Aires** de la compétition (voir [Créer une compétition](08-creer-une-competition.md)) ;
le jury de chaque aire se compose depuis les guides [Sanda](12-sanda.md) et
[Taolu](13-taolu.md).

Cette page est destinée à la direction de compétition et aux responsables
d'aire. Tout se fait dans l'interface web.

## 1. Suivre toutes les aires

Menu **Aires**, puis choisissez la compétition (si une seule est en cours, elle
est choisie d'office ; le choix est gardé dans l'adresse de la page, que vous
pouvez mettre en favori).

Chaque aire a sa carte :

* **état** de l'aire (Active, En pause, Fermée), modifiable directement ;
* **Sanda** / **Taolu** : combat ou passage en cours (avec le chronomètre
  officiel), avancement « X / Y terminés », les suivants, et ce qui empêche de
  lancer le suivant (jury incomplet, athlète manquant…) ;
* **retard** ou avance par rapport à l'horaire prévu ;
* **Jury** : composition par fonction (bouton Jury pour la modifier),
  appareils autorisés, écrans connectés ;
* liens vers le **programme** de l'aire.

En haut : le nombre d'aires en cours et celles **en retard**. En bas : les
officiels placés sur **plusieurs aires** (à vérifier : c'est peut-être voulu).

La page se met à jour toute seule ; le point vert « Temps réel » en haut de
l'écran indique que la connexion au serveur est active.

## 2. Horaires prévus et retards

Les horaires sont des **estimations de l'organisation**, pas des règles
officielles. Rien n'est calculé tant que vous ne les avez pas saisies.

1. **Durées estimées** : temps moyen entre deux combats Sanda, durée moyenne
   d'un passage Taolu (appel et notation compris), et retard à partir duquel
   une aire est signalée. La durée d'un combat est calculée avec le nombre et
   la durée des rounds et des repos de son règlement, plus le temps entre deux
   combats.
2. **Début prévu** de chaque aire, puis **Enregistrer**.
3. **Calculer les horaires prévus** : chaque combat et passage reçoit son
   horaire, enchaîné depuis le début prévu de son aire.
4. En cours de journée, si le programme a dérivé : **Recaler sur
   l'avancement** donne de nouveaux horaires aux combats et passages qui n'ont
   pas commencé (ceux qui sont passés ne changent pas).

Une aire qui accueille à la fois des combats et des passages a deux
programmes estimés séparément (le serveur ne sait pas dans quel ordre vous
alternez les disciplines) : vérifiez ces horaires vous-même.

## 3. Officiels et appareils d'une aire

* Un rôle de juge, d'arbitre, de secrétaire de table ou de responsable d'aire
  peut être **limité à une aire** (voir [Utilisateurs et droits](18-utilisateurs-et-droits.md)).
* Un **QR code d'appairage** peut être lié à une aire : l'application mobile
  signale alors « Aire de cet appareil » (voir [Android](06-android.md)).
* La carte de chaque aire montre les appareils autorisés et les écrans
  connectés.
