# Suivre les aires et installer les écrans publics

Guide pour la direction de compétition, le responsable des aires et le
responsable du tableau public (phase 6). Tout se fait dans l'interface web,
sur le réseau local de la salle, sans Internet.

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

## 3. Créer un écran public

Menu **Écrans publics**, choisissez la compétition, puis **Nouvel écran** :

* **Nom de l'écran** : par exemple « Téléviseur aire 1 », « Hall d'entrée » ;
* **Contenu** : combat Sanda d'une aire, passage Taolu d'une aire, ou écran
  général (toutes les aires, derniers résultats, podiums, médailles) ;
* **Aire** (sauf pour l'écran général) ;
* **Informations affichées** : clubs, pays, points de chaque juge pendant le
  combat, notes Taolu avant validation, classement de la catégorie, résultats
  seulement une fois publiés ;
* pour l'écran général : **pages affichées tour à tour** et durée de chaque page ;
* **Thème** : sombre (recommandé en salle) ou clair.

Par prudence, les points des juges pendant un combat et les notes Taolu avant
validation sont **désactivés** au départ : activez-les seulement si votre
règlement ou votre organisation le permet.

**Créer et afficher le lien** ouvre le lien de l'écran et son QR code.

> Le lien n'est montré **qu'une seule fois** (le serveur n'en garde qu'une
> empreinte). Ouvrez-le tout de suite sur le téléviseur. Si vous le perdez,
> utilisez **Nouveau lien** (l'ancien cesse alors de fonctionner).

## 4. Installer le téléviseur

1. Branchez le téléviseur (ou l'ordinateur / le boîtier relié au
   téléviseur) sur le **réseau de la salle**, comme les tablettes.
2. Ouvrez le lien dans son navigateur : tapez l'adresse, scannez le QR code
   avec le téléviseur s'il le permet, ou utilisez **Ouvrir sur ce poste** si
   c'est l'ordinateur qui affiche l'interface.
3. Appuyez sur **Plein écran**.

Le téléviseur garde son lien : il le retrouve après un redémarrage ou une
coupure du réseau (bandeau rouge « Connexion au serveur perdue » pendant la
coupure, le dernier affichage reste visible). L'adresse affichée ne contient
plus le lien.

Dans la liste des écrans, la colonne **État** montre combien de téléviseurs
sont connectés en ce moment, et **Dernière lecture** quand l'écran a lu ses
données pour la dernière fois et depuis quelle adresse.

## 5. Modifier, mettre en pause, remplacer, supprimer

| Action | Ce que voit le téléviseur |
|---|---|
| Modifier (nom, aire, informations) | se met à jour tout seul, sans rechargement |
| **Désactiver** | « Écran en pause » tout de suite ; il **reprend seul** (en 10 secondes au plus) quand vous le **réactivez** |
| **Nouveau lien** | « Écran déconnecté » : l'ancien lien ne vaut plus rien ; ouvrez le nouveau |
| **Supprimer** | « Écran déconnecté » |

## 6. Ce qu'un écran public montre — et ne montre pas

* Il **consulte** seulement : aucune saisie, aucune autre page de l'application.
* Il montre les noms des athlètes, le dossard, le club ou le pays selon vos
  choix ; **jamais le nom d'un juge** (les feuilles et notes sont repérées par
  le numéro de siège), ni aucune autre donnée personnelle.
* Le chronomètre est celui du serveur : le téléviseur l'affiche, il ne le
  décide jamais.
* Les résultats apparaissent à leur **validation** (ou à leur **publication**
  si vous l'avez choisi). Podiums et médailles : seulement les classements
  **publiés**.

## 7. Limites actuelles

* Jamais essayé sur un vrai téléviseur, ni avec un réseau Wi-Fi de salle
  chargé ; les tailles de texte sont prévues pour un écran 16:9.
* Les horaires sont des estimations : vérifiez-les, surtout pour une aire mixte
  Sanda + Taolu.
* Le lien est en `http://` (le HTTPS local est prévu en phase 7).
