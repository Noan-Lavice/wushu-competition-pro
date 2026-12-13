# Importer depuis Excel

Onglet **Inscriptions** de la compétition → **Importer**. Le fichier est lu
dans le navigateur de votre poste ; le serveur contrôle ensuite chaque ligne.
Les catégories de compétition doivent exister avant l'import (leur **code**
sert dans le fichier).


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

## Conseils

* Partez du **Modèle CSV** : les intitulés de colonnes sont déjà les bons.
* Dates de naissance : format `JJ/MM/AAAA`, `AAAA-MM-JJ` ou vraie date Excel,
  avec l'année sur 4 chiffres.
* Contrôlez toujours le fichier avant d'importer, et corrigez les erreurs
  dans Excel plutôt que de forcer l'import.
* Après l'import, vérifiez le nombre d'inscriptions par catégorie dans l'onglet
  **Inscriptions** (filtre par catégorie).
