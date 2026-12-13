# Sauvegarde et restauration

Menu **Sauvegardes** (administrateur général par défaut : permissions
« Gérer les sauvegardes » et « Restaurer une sauvegarde »).

Une **sauvegarde complète** contient toute la base : compétitions, athlètes,
résultats, comptes, journaux. Elle permet de tout retrouver après une panne,
une erreur de manipulation ou le passage sur un autre PC.

## 1. Réglages

* **Dossier des sauvegardes** : par défaut
  `C:\ProgramData\Wushu Competition Pro\sauvegardes`. Le bouton à droite
  **teste le dossier** (écriture possible, place libre). Un disque externe ou
  un dossier réseau (`\\serveur\partage`) conviennent, s'ils restent
  branchés.
* **Copie supplémentaire** (facultatif) : chaque sauvegarde est aussi copiée
  dans ce second dossier, par exemple une **clé USB** (`E:\Sauvegardes WCP`)
  ou un dossier réseau. Si la copie échoue (clé retirée), la sauvegarde
  principale reste bonne et une alerte s'affiche.
* **Sauvegardes automatiques** : cochées par défaut, **toutes les 30 minutes**,
  les **48** dernières conservées (une journée). Les sauvegardes manuelles et
  « Avant restauration » ne sont jamais supprimées automatiquement.

Conseil pour le jour de la compétition : automatiques toutes les 15 à 30
minutes, copie supplémentaire sur une clé USB, et une sauvegarde manuelle
avant chaque étape importante (tirage des tableaux, publication des
résultats).

## 2. Sauvegarder maintenant

**Sauvegarder maintenant** : quelques secondes. La sauvegarde apparaît dans
l'**historique** avec sa date, sa taille et son état (Réussie, Échec,
Vérifiée, Abîmée). Chaque fichier `.dump` est accompagné d'un fichier
`.manifest.json` (version du logiciel, empreinte SHA-256, contenu).

En cas d'échec d'une sauvegarde (dossier plein, clé retirée, disque
injoignable), une **alerte** s'affiche en haut de toutes les pages pour les
personnes qui gèrent les sauvegardes, jusqu'à la prochaine sauvegarde réussie.

## 3. Vérifier une sauvegarde

**Vérifier** (icône de la ligne) :

1. recalcule l'empreinte du fichier et la compare à celle enregistrée : un
   fichier modifié ou abîmé est marqué **Abîmée** et ne peut plus être
   restauré ;
2. fait une **restauration d'essai** dans une base temporaire, sans toucher
   aux données en service, et indique combien de compétitions, athlètes,
   inscriptions, combats, passages et comptes elle contient. La base
   temporaire est ensuite effacée.

Vérifiez au moins une sauvegarde avant la compétition et une en fin de
journée.

## 4. Restaurer

**Restaurer** remplace **toutes les données actuelles** par celles de la
sauvegarde.

1. Le serveur fait d'abord une sauvegarde **« Avant restauration »** des
   données actuelles : elle permet de revenir en arrière.
2. Recopiez le mot **RESTAURER** pour confirmer.
3. Pendant la restauration (quelques secondes à une minute), le serveur
   refuse les autres actions (« maintenance en cours »).
4. Toutes les sessions sont fermées : chacun se reconnecte, y compris les
   tablettes. Les écrans publics se rechargent seuls.

À savoir :

* L'identifiant du serveur, et donc l'appairage des tablettes, est conservé.
  Les réglages des sauvegardes aussi.
* Une sauvegarde faite avec une **version plus ancienne** du logiciel est
  mise à jour pendant la restauration. Une sauvegarde d'une version **plus
  récente** est refusée : installez d'abord cette version.
* Si la restauration échoue, les données d'avant sont remises en place
  automatiquement.
* Les mots de passe des comptes sont ceux de la sauvegarde.

## 5. Changer de PC ou récupérer un fichier

* **Télécharger** (icône de la ligne) : récupère le fichier `.dump`.
* **Ajouter un fichier de sauvegarde** : envoie un fichier `.dump` (par
  exemple venant d'un autre PC ou d'une clé USB) ; il est contrôlé puis
  ajouté à l'historique, prêt à être vérifié et restauré.
* **Relire le dossier** : retrouve les sauvegardes déposées directement dans
  le dossier des sauvegardes (avec leur fichier `.manifest.json`).

Pour passer sur un nouveau PC : installez le logiciel, connectez-vous avec le
premier mot de passe admin, ajoutez le fichier de sauvegarde, puis
restaurez-le.

## 6. Exporter une compétition

**Exporter une compétition** produit un fichier **JSON** lisible contenant les
données d'une seule compétition (catégories, inscriptions, athlètes, pesées,
combats, passages, notes, résultats), sans mots de passe ni secrets. Il sert
à l'archivage, à l'analyse ou à une demande d'accès aux données personnelles.
Ce fichier **ne se restaure pas** : seule une sauvegarde complète se restaure.

## 7. Supprimer

**Supprimer** efface le fichier du dossier des sauvegardes (la copie
supplémentaire éventuelle reste). Les sauvegardes contiennent des données
personnelles : supprimez celles qui ne servent plus, et gardez les autres sur
un support protégé.

## En cas de panne du PC serveur

1. Récupérez la dernière sauvegarde (clé USB de la copie supplémentaire, ou
   dossier `sauvegardes` du disque).
2. Installez le logiciel sur un autre PC Windows.
3. Connectez-vous, **Ajouter un fichier de sauvegarde**, **Vérifier**, puis
   **Restaurer**.
4. Si l'adresse IP a changé, donnez la nouvelle adresse aux tablettes
   (**Paramètres** > **Nouvelle adresse du même serveur**) et aux écrans.
   L'autorité HTTPS est différente sur le nouveau PC : réinstallez-la sur les
   appareils qui utilisent HTTPS.

Ce scénario a été essayé automatiquement (sauvegarde, restauration réelle,
retour arrière, fichier abîmé, version plus récente refusée, ancienne version
mise à jour). Faites-en une répétition avant la compétition.
