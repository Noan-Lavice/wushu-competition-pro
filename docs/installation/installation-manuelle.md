# Installation manuelle (développeurs)

> Pour installer le logiciel sur le PC d'une compétition, utilisez
> l'**installateur Windows** : voir [Installation sous Windows](../guide/02-installation-windows.md).
> Cette page décrit l'installation à partir du code source, avec Node.js et
> PostgreSQL installés à part : utile pour développer ou pour dépanner.
> Elle n'a pas été exécutée sur un poste Windows (vérifiée sous Linux).

Durée : environ 20 minutes, avec Internet pour les téléchargements. Une fois
installé, le logiciel fonctionne **sans Internet**.

## 1. Prérequis à installer

| Logiciel | Version | Où le trouver |
|---|---|---|
| Node.js | 22 LTS (22.12 ou plus récent) | https://nodejs.org (installateur Windows « LTS ») |
| PostgreSQL | 16 (15 minimum) | https://www.postgresql.org/download/windows/ (installateur EDB) |
| Git (facultatif) | récent | https://git-scm.com — sinon télécharger le code en ZIP depuis GitHub |

Pendant l'installation de PostgreSQL :

* notez le **mot de passe du super-utilisateur `postgres`** ;
* gardez le port **5432** ;
* Stack Builder n'est pas nécessaire.

Puis ouvrez **PowerShell** et activez pnpm (fourni avec Node.js 22) :

```powershell
corepack enable
pnpm --version    # doit afficher 10.x
```

Si `corepack` est refusé, utilisez `npm install -g pnpm@10`.

## 2. Créer la base de données

Ouvrez « SQL Shell (psql) » (menu Démarrer → PostgreSQL 16), connectez-vous
avec l'utilisateur `postgres`, puis :

```sql
CREATE ROLE wcp WITH LOGIN PASSWORD 'choisissez-un-mot-de-passe-solide';
CREATE DATABASE wushu_competition OWNER wcp;
```

L'utilisateur `wcp` n'a pas besoin d'être super-utilisateur : il est
propriétaire de sa base, ce qui suffit pour les migrations (vérifié).

## 3. Récupérer le code et installer les dépendances

```powershell
cd C:\
git clone https://github.com/Noan-Lavice/wushu-competition-pro.git
cd wushu-competition-pro
pnpm install
```

## 4. Configurer

```powershell
Copy-Item .env.example .env
notepad .env
```

À modifier dans `.env` :

* `DATABASE_URL` : remplacez `MOT_DE_PASSE` par celui choisi à l'étape 2 ;
* `ADMIN_INITIAL_PASSWORD` : laissez vide pour qu'un mot de passe aléatoire
  soit généré et affiché une seule fois, ou indiquez un mot de passe
  provisoire (10 caractères, une lettre et un chiffre au minimum).

Les autres valeurs conviennent pour une première installation.

## 5. Compiler, créer les tables, initialiser

```powershell
pnpm build        # compile le serveur et l'interface (2 à 3 minutes)
pnpm db:migrate   # crée les 44 tables et les règles d'intégrité
pnpm db:seed      # crée les permissions, les 12 rôles et le compte « admin »
```

`pnpm db:seed` affiche le mot de passe initial de `admin` s'il a été généré :
**notez-le**, il ne sera plus affiché. Relancer `pnpm db:seed` ne crée pas de
second administrateur.

## 6. Autoriser le serveur dans le pare-feu

Dans PowerShell **ouvert en administrateur** :

```powershell
New-NetFirewallRule -DisplayName "Wushu Competition Pro" -Direction Inbound `
  -Protocol TCP -LocalPort 4000 -Action Allow -Profile Private
```

Le réseau Wi-Fi de la salle doit être déclaré **« Réseau privé »** dans
Windows (Paramètres → Réseau et Internet → propriétés du réseau).

## 7. Démarrer

```powershell
pnpm start
```

La console affiche les adresses à utiliser, par exemple :

```
LOG [Démarrage] Wushu Competition Pro 0.2.0 démarré (production)
LOG [Démarrage] Sur cet ordinateur : http://localhost:4000
LOG [Démarrage] Sur le réseau local (Wi-Fi) : http://192.168.1.20:4000
```

Ouvrez l'adresse dans un navigateur, connectez-vous avec `admin` et le mot de
passe initial : un nouveau mot de passe est demandé immédiatement.

Pour arrêter le serveur : `Ctrl + C` dans la fenêtre PowerShell.

Le script `infrastructure\scripts\demarrer-serveur.cmd` (double-clic) applique
les migrations en attente puis démarre le serveur (script pas encore testé
sous Windows).

## Mettre à jour vers une nouvelle version

```powershell
git pull
pnpm install
pnpm build
pnpm db:migrate
pnpm db:seed      # resynchronise les permissions et rôles système
pnpm start
```

Faites une sauvegarde avant toute mise à jour (page **Sauvegardes**, voir
[Sauvegarde et restauration](../guide/16-sauvegarde-restauration.md)).

## En cas de problème

| Symptôme | Cause probable |
|---|---|
| `Configuration invalide : DATABASE_URL…` au démarrage | `.env` absent ou mal rempli |
| `P1000 Authentication failed` | mot de passe de `DATABASE_URL` incorrect |
| `P1001 Can't reach database server` | service PostgreSQL arrêté (services.msc → postgresql-x64-16) |
| La page s'ouvre sur le PC mais pas sur les téléphones | pare-feu, réseau déclaré « public », ou isolation Wi-Fi : voir le guide réseau |
| `Interface web non construite` au démarrage | `pnpm build` n'a pas été lancé |
