# Installation sous Windows

L'installateur met en place tout ce qu'il faut sur le PC serveur : le
serveur, l'interface, une base de données PostgreSQL privée et les
raccourcis. Aucun autre logiciel n'est à installer, aucune commande n'est à
taper.

## Ordinateur conseillé

* Windows 10 (version 1809 ou plus récente) ou Windows 11, **64 bits** ;
* 8 Go de mémoire, 5 Go d'espace disque libre (plus les sauvegardes) ;
* de préférence relié au routeur **par câble Ethernet** ;
* branché sur secteur, mise en veille désactivée pendant la compétition
  (Paramètres > Système > Alimentation : « Mettre en veille » sur Jamais).

## Installer

1. Récupérez le fichier `WushuCompetitionPro-<version>-installation.exe`.
2. Double-cliquez dessus. Le fichier n'est pas signé : Windows SmartScreen
   peut afficher « Windows a protégé votre ordinateur ». Cliquez sur
   **Informations complémentaires** puis **Exécuter quand même**.
3. Acceptez la demande d'autorisation (droits d'administrateur).
4. Options proposées :
   * **Raccourcis sur le Bureau** (Démarrer / Arrêter) : coché ;
   * **Démarrer le serveur à chaque ouverture de session Windows** : à cocher
     si ce PC ne sert qu'à la compétition ;
   * **Autoriser aussi les réseaux « Public »** : laissez décoché (voir
     [Réseau Wi-Fi](05-reseau-wifi.md)).
5. L'installation prépare ensuite la base de données (une à deux minutes).
6. La page **Premier accès** affiche l'identifiant `admin` et son **mot de
   passe**. Notez-le : un nouveau mot de passe est demandé à la première
   connexion.
7. Laissez cochée **Démarrer le serveur et ouvrir l'interface**, puis
   **Terminer**. Le navigateur s'ouvre sur la page de connexion.

Une copie du premier mot de passe est gardée dans
`C:\ProgramData\Wushu Competition Pro\config\premier-mot-de-passe-admin.txt`,
lisible seulement par un administrateur du PC.

## Ce qui est installé

| Dossier | Contenu |
|---|---|
| `C:\Program Files\Wushu Competition Pro` | Programme : serveur, interface, Node.js, PostgreSQL, scripts, ce guide |
| `C:\ProgramData\Wushu Competition Pro` | **Données** : base (`postgresql`), sauvegardes (`sauvegardes`), certificats (`certificats`), configuration (`config`), journaux (`journaux`) |

Menu Démarrer, dossier **Wushu Competition Pro** :

* **Démarrer Wushu Competition Pro** : démarre la base et le serveur, puis
  ouvre l'interface ;
* **Arrêter le serveur** ;
* **État du serveur et adresses** : serveur démarré ou non, adresses à
  saisir sur les tablettes, état du pare-feu ;
* **Guide d'utilisation** (ce guide), **Dossier des sauvegardes**,
  **Journaux**, **Désinstaller**.

L'installateur ajoute aussi une règle au **pare-feu Windows** nommée
« Wushu Competition Pro » : ports TCP 4000 (HTTP) et 4443 (HTTPS), pour les
réseaux Privé et Domaine.

## Mettre à jour

Lancez l'installateur de la nouvelle version sur le même PC. Le serveur en
cours est arrêté, le programme est remplacé, la base de données est **mise à
jour sans perte** et le mot de passe des comptes ne change pas.

> Avant une mise à jour, faites une sauvegarde et copiez-la sur une clé USB
> (voir [Sauvegarde et restauration](16-sauvegarde-restauration.md)).

## Désinstaller

Menu Démarrer > Wushu Competition Pro > **Désinstaller** (ou Paramètres >
Applications). Le serveur est arrêté, le programme et la règle du pare-feu
sont retirés.

Les **données sont conservées** dans `C:\ProgramData\Wushu Competition Pro` :
une nouvelle installation les reprend telles quelles. Pour tout effacer,
supprimez ce dossier vous-même, **après avoir copié vos sauvegardes**.

## Réglages avancés

Le fichier `C:\ProgramData\Wushu Competition Pro\config\wcp.env` contient les
réglages du serveur. À modifier avec le Bloc-notes, serveur arrêté :

| Réglage | Par défaut | Effet |
|---|---|---|
| `SERVER_PORT` | 4000 | Port de l'interface en HTTP |
| `HTTPS_ENABLED` / `HTTPS_PORT` | true / 4443 | HTTPS avec le certificat local |
| `SESSION_IDLE_TIMEOUT_MINUTES` | 480 | Déconnexion après inactivité |
| `LOGIN_MAX_FAILED_ATTEMPTS` | 5 | Verrouillage d'un compte après échecs |

Si vous changez un port, la règle du pare-feu ne suit pas : relancez
l'installateur pour la refaire. Ne modifiez pas `DATABASE_URL`.

## Si l'installation échoue

L'installateur indique l'erreur et le dossier des journaux
(`C:\ProgramData\Wushu Competition Pro\journaux`) : `lanceur.log`,
`installation.log` et `postgresql.log` expliquent ce qui a bloqué.
Relancer l'installateur reprend là où il s'est arrêté, sans rien effacer.

Les PC d'entreprise peuvent interdire les scripts PowerShell (stratégie de
groupe) : les raccourcis ne fonctionnent alors pas. Utilisez un PC dédié à la
compétition.
