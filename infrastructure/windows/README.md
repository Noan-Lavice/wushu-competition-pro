# Installateur Windows

Guide pour l'utilisateur : [docs/guide/02-installation-windows.md](../../docs/guide/02-installation-windows.md).
Cette page décrit la construction et le fonctionnement interne.

## Contenu de l'installation

```
C:\Program Files\Wushu Competition Pro\         (programme, lecture seule)
  app\            serveur (dist + node_modules à plat), app\web (interface), app\ecran (écrans publics)
  node\node.exe   Node.js 22 (zip officiel nodejs.org, somme SHA-256 vérifiée)
  pgsql\          PostgreSQL 16 (binaires EnterpriseDB : bin, lib, share)
  scripts\        commun.ps1, initialiser.ps1, demarrer.ps1, arreter.ps1, etat.ps1, desinstaller.ps1
  ressources\     icônes
  docs\           guide d'utilisation en HTML (docs/guide converti par docs-html.mjs)
  VERSION.txt     versions de l'application, de Node.js et de PostgreSQL

C:\ProgramData\Wushu Competition Pro\           (données, « Utilisateurs : modification »)
  config\wcp.env                         configuration du serveur (WCP_ENV_FILE)
  config\postgres-superutilisateur.txt   réservé aux administrateurs du PC
  config\premier-mot-de-passe-admin.txt  réservé aux administrateurs du PC
  postgresql\     PGDATA (port 54329, localhost, scram-sha-256)
  sauvegardes\  certificats\  journaux\  run\ (PID du serveur)
```

## Choix

* **Pas de service Windows** : la base et le serveur tournent dans la session
  de l'utilisateur, lancés par les raccourcis (PowerShell caché). Simple à
  comprendre (« Démarrer » / « Arrêter »), pas de compte de service à gérer.
  Option de l'installateur : démarrage à l'ouverture de session (dossier
  Démarrage commun). Conséquence : fermer la session arrête le serveur.
* **PostgreSQL privé** sur le port 54329 (pas 5432, pour ne pas gêner une
  autre installation), écoute sur `localhost` seulement. `initdb` avec tri
  ICU `fr-FR` ; repli sur la langue de Windows, puis sans langue, si ICU
  échoue. Sous un compte administrateur, `pg_ctl` lance PostgreSQL avec des
  droits réduits (comportement standard de PostgreSQL sous Windows).
* **Mots de passe** tirés au hasard à l'installation (générateur
  cryptographique), jamais sur une ligne de commande : variables
  d'environnement pour l'outil `dist/cli/installation.js`, fichier temporaire
  effacé pour `initdb --pwfile`.
* **Pare-feu** : règle `WushuCompetitionPro-Entrant` (« Wushu Competition
  Pro ») pour `node.exe`, ports TCP 4000 et 4443, profils Domaine et Privé
  (Public en option).
* **Mise à jour** : l'installateur arrête le serveur (`arreter.ps1` de
  l'installation précédente), remplace le programme, relance
  `initialiser.ps1` (idempotent) ; le serveur applique les migrations au
  démarrage (`MIGRATE_ON_START=true`).
* **Désinstallation** : arrêt, retrait de la règle du pare-feu ; les données
  restent.
* **node_modules à plat** : Inno Setup ne sait pas reproduire les liens de
  pnpm. `preparer-serveur.mjs` fait un `pnpm deploy` avec
  `node-linker=hoisted`, puis retire les paquets absents d'un déploiement de
  référence sans dépendances « pairs » facultatives (prisma, typescript… :
  ~230 Mo évités).

## Construire

Sur Windows 10/11 64 bits, avec Node.js 22, pnpm 10 et Inno Setup 6 :

```powershell
pnpm install --frozen-lockfile
pnpm turbo run build --filter=@wcp/server... --filter=@wcp/web... --filter=@wcp/public-display...
powershell -ExecutionPolicy Bypass -File infrastructure\windows\construire-paquet.ps1
# -> dist\windows\WushuCompetitionPro-<version>-installation.exe
```

`-SansInstallateur` construit seulement le dossier `dist\windows\paquet`.

## Essai automatique

`tester-installation.ps1` (lancé par `.github/workflows/windows.yml` sur un
runner Windows) : installation silencieuse, fichiers, données, règle du
pare-feu, raccourcis, démarrage par le script du raccourci, connexion avec le
mot de passe de l'installateur et changement imposé, création d'une
compétition, sauvegarde, vérification avec restauration d'essai,
restauration réelle (sessions fermées, données d'avant retrouvées),
autorité HTTPS importée dans le magasin Windows puis HTTPS vérifié pour
`localhost`, le nom du PC et l'adresse IP, captures avec Edge, arrêt (serveur,
base et `node.exe` arrêtés), redémarrage avec données conservées, script
d'état, désinstallation (données conservées, règle retirée), réinstallation
sur les données conservées. Le rapport `rapport-essai.md`, les captures et
les journaux sont publiés dans une pré-version GitHub.

Non couvert par l'essai : l'assistant graphique (l'essai est silencieux), le
démarrage à l'ouverture de session, un PC sans redistribuable Visual C++,
Windows 10, un vrai réseau Wi-Fi avec des tablettes.
