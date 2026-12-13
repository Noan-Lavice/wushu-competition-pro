# Écrans publics

Un écran public (téléviseur, vidéoprojecteur, ordinateur relié à un écran)
affiche le combat ou le passage en cours d'une aire, ou un écran général
(toutes les aires, derniers résultats, podiums, médailles). Il **consulte**
seulement : aucune saisie n'est possible depuis un écran.

## 1. Créer un écran public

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

## 2. Installer le téléviseur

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

## 3. Modifier, mettre en pause, remplacer, supprimer

| Action | Ce que voit le téléviseur |
|---|---|
| Modifier (nom, aire, informations) | se met à jour tout seul, sans rechargement |
| **Désactiver** | « Écran en pause » tout de suite ; il **reprend seul** (en 10 secondes au plus) quand vous le **réactivez** |
| **Nouveau lien** | « Écran déconnecté » : l'ancien lien ne vaut plus rien ; ouvrez le nouveau |
| **Supprimer** | « Écran déconnecté » |

## 4. Ce qu'un écran public montre — et ne montre pas

* Il **consulte** seulement : aucune saisie, aucune autre page de l'application.
* Il montre les noms des athlètes, le dossard, le club ou le pays selon vos
  choix ; **jamais le nom d'un juge** (les feuilles et notes sont repérées par
  le numéro de siège), ni aucune autre donnée personnelle.
* Le chronomètre est celui du serveur : le téléviseur l'affiche, il ne le
  décide jamais.
* Les résultats apparaissent à leur **validation** (ou à leur **publication**
  si vous l'avez choisi). Podiums et médailles : seulement les classements
  **publiés**.

## 5. HTTP ou HTTPS pour les écrans

Le lien de l'écran utilise l'adresse `http://` du serveur. Un écran
n'envoie aucun mot de passe : son lien suffit à l'identifier, et il ne
montre que les informations publiques choisies. Les téléviseurs ne
permettent généralement pas d'ajouter l'autorité HTTPS du serveur (voir
[Réseau Wi-Fi](05-reseau-wifi.md)). Si l'écran est un ordinateur où
l'autorité est installée, le lien peut être ouvert en `https://<IP>:4443`.

## 6. Limites actuelles

* Jamais essayé sur un vrai téléviseur, ni avec un réseau Wi-Fi de salle
  chargé ; les tailles de texte sont prévues pour un écran 16:9.
* Les horaires sont des estimations : vérifiez-les, surtout pour une aire mixte
  Sanda + Taolu.
* Les téléviseurs ne permettent généralement pas d'installer l'autorité
  HTTPS du serveur : les écrans utilisent l'adresse `http://`.
