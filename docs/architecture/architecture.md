# Architecture de Wushu Competition Pro

> Document de référence de la phase 1. Il décrit ce qui est **en place** et ce
> qui est **prévu**. Chaque élément prévu est marqué « (phase N) ».

## 1. Principe : un serveur local, aucun cloud

Toute la compétition tourne sur le réseau local de la salle :

```
                    ┌──────────────────────────────────────────────┐
                    │   PC organisateur (Windows 10/11)            │
                    │                                              │
                    │   ┌────────────────────────────────────┐     │
                    │   │ Serveur Wushu Competition Pro       │     │
                    │   │ Node.js 22 + NestJS                 │     │
                    │   │  • API REST       /api/...          │     │
                    │   │  • Temps réel     /realtime (WS)    │     │
                    │   │  • Interface web  / (fichiers       │     │
                    │   │    statiques Next.js)               │     │
                    │   └───────────────┬────────────────────┘     │
                    │                   │ Prisma (TCP local)       │
                    │   ┌───────────────▼────────────────────┐     │
                    │   │ PostgreSQL 16 (service Windows)     │     │
                    │   └────────────────────────────────────┘     │
                    └───────────────────▲──────────────────────────┘
                                        │ Wi-Fi / Ethernet local
            ┌───────────────────────────┼───────────────────────────┐
            │                           │                           │
   ┌────────┴────────┐        ┌─────────┴────────┐        ┌─────────┴────────┐
   │ Postes de gestion│        │ Mobiles juges /   │        │ Écrans publics   │
   │ (navigateur)     │        │ arbitres / table  │        │ (navigateur plein│
   │                  │        │ app Expo (ph. 5)  │        │ écran) (phase 6) │
   └──────────────────┘        └───────────────────┘        └──────────────────┘
```

* **Un seul processus, un seul port (4000 par défaut)** : le serveur NestJS sert
  l'API, le temps réel et l'interface de gestion. Les appareils n'ont qu'une
  adresse à connaître : `http://<IP du PC>:4000`.
* **Aucune dépendance Internet à l'exécution** : pas de Supabase, Firebase,
  service d'authentification externe, police ou script téléchargé depuis un
  CDN. Les polices sont celles du système.
* **PostgreSQL** est la seule source de vérité. Les appareils mobiles gardent
  une file locale (SQLite) uniquement pour survivre à une coupure Wi-Fi
  (phase 5) ; le serveur reste l'arbitre final.

## 2. Composants

| Composant | Dossier | Technologie | État |
|---|---|---|---|
| Serveur central | `apps/server` | NestJS 12 (ESM), Express 5, Socket.IO 4 | En place (phase 1) |
| Interface de gestion | `apps/web` | Next.js 16 (export statique), React 19, Tailwind 4 | En place (phase 1) |
| Base de données | `packages/database` | PostgreSQL 16, Prisma 7 (adaptateur `pg`) | Schéma complet, en place |
| Domaine partagé | `packages/shared` | TypeScript | Permissions, rôles, contrôle d'accès |
| Validation | `packages/validation` | Zod 4 | Schémas partagés serveur / interface |
| Types d'API | `packages/types` | TypeScript | Contrats JSON de l'API |
| Moteur de règles | `packages/rules-engine` | TypeScript | Socle (âge, arrondis, versions) ; calculs en phases 3–4 |
| Composants d'interface | `packages/ui` | Radix UI, Tailwind (style shadcn) | En place |
| Application mobile | `apps/mobile` | React Native / Expo, SQLite, SecureStore | Phase 5 |
| Écrans publics | `apps/public-display` | Next.js (lecture seule, temps réel) | Phase 6 |
| Installateur Windows | `infrastructure/windows` | Inno Setup 6, PowerShell 5.1, Node.js et PostgreSQL 16 embarqués | Phase 7 (essayé sur un runner Windows) |
| Sauvegardes, HTTPS local | `apps/server/src/backups`, `apps/server/src/tls` | `pg_dump` / `pg_restore`, `@peculiar/x509` | Phase 7 |

### Pourquoi une interface « exportée » servie par le serveur

En production, `apps/web` est compilée en fichiers statiques (`next build` avec
`output: 'export'`) puis servie par NestJS depuis `apps/web/out`. Avantages :

* une seule origine : le cookie de session fonctionne sans configuration CORS ;
* rien d'autre à installer ni à démarrer sur le PC organisateur ;
* fonctionne à l'identique sur n'importe quel poste du réseau.

En développement, Next.js tourne sur le port 3000 et redirige `/api` vers le
serveur (port 4000).

## 3. Structure du monorepo

```
wushu-competition-pro/
├── apps/
│   ├── server/            API REST + temps réel + service de l'interface
│   │   ├── src/
│   │   │   ├── auth/      connexion, sessions, gardes (auth, CSRF, permissions)
│   │   │   ├── users/     comptes, attribution des rôles, sessions d'un compte
│   │   │   ├── roles/     rôles et matrice des permissions
│   │   │   ├── audit/     journal des actions et des connexions
│   │   │   ├── devices/   appareils (autorisation, révocation)
│   │   │   ├── realtime/  passerelle Socket.IO (/realtime)
│   │   │   ├── system/    santé, heure serveur, adresses réseau
│   │   │   ├── dashboard/ synthèse filtrée selon les permissions
│   │   │   ├── config/    lecture et validation du fichier .env
│   │   │   └── common/    filtre d'erreurs, validation, limiteur
│   │   └── test/          tests d'intégration (vraie base PostgreSQL)
│   ├── web/               interface de gestion (Next.js)
│   ├── mobile/            application Expo (phase 5)
│   └── public-display/    écrans publics (phase 6)
├── packages/
│   ├── database/          schéma Prisma, migrations SQL, client, seed
│   ├── shared/            permissions, rôles système, règles d'accès
│   ├── validation/        schémas Zod partagés
│   ├── types/             types des réponses de l'API
│   ├── rules-engine/      moteur de règles configurable
│   └── ui/                composants d'interface
├── tests/e2e/             tests navigateur Playwright (parcours réels)
├── infrastructure/        docker (développement), scripts, installateur
└── docs/                  documentation en français
```

Outils : **pnpm 10** (espaces de travail), **Turborepo** (ordre de
compilation et exécution des tâches), **TypeScript 6** en mode strict,
modules **ESM** partout.

## 4. Sécurité

### Authentification

* Mots de passe hachés en **Argon2id** (19 Mio, 2 itérations — recommandation
  OWASP). Un hash plus faible est refait automatiquement à la connexion.
* Mot de passe : 10 caractères minimum, au moins une lettre et un chiffre.
* **Changement imposé** à la première connexion et après une réinitialisation :
  tant qu'il n'est pas fait, le serveur refuse tout le reste (403).
* **Verrouillage** après 5 échecs (paramétrable) pendant 15 minutes, et
  **limitation** à 30 tentatives par minute et par adresse IP.
* Temps de réponse égalisé quand l'identifiant n'existe pas (on ne révèle pas
  quels comptes existent).

### Sessions

* Jeton aléatoire de 256 bits ; seule son **empreinte SHA-256** est stockée
  en base. Un vol de la base ne donne pas de session utilisable.
* Navigateur : cookie `httpOnly`, `SameSite=Lax`. Appareils (phase 5) :
  en-tête `Authorization: Bearer`, jeton gardé dans SecureStore.
* Expiration après 8 h d'inactivité et 24 h au maximum (paramétrable).
* Révocation immédiate : déconnexion, désactivation d'un compte,
  réinitialisation de mot de passe, révocation d'un appareil. Les connexions
  temps réel concernées sont coupées dans la seconde (`session:revoked`).

### Protection CSRF

Toute requête qui modifie des données (POST, PATCH, PUT, DELETE) authentifiée
par cookie doit porter l'en-tête `x-wcp-request: 1`. Un site tiers ne peut pas
ajouter cet en-tête sans autorisation CORS, que le serveur ne donne pas.

### Permissions

Voir [roles-et-permissions.md](roles-et-permissions.md). Le contrôle est fait
**côté serveur** sur chaque route ; l'interface ne fait que masquer ce que
l'utilisateur ne peut pas faire.

### En-têtes HTTP

Helmet avec une politique de contenu (CSP) stricte : aucun script ni style
externe. Pas de HSTS ni de redirection forcée vers HTTPS : le serveur répond à
la fois en HTTP (port 4000) et en HTTPS (port 4443, certificat signé par une
autorité propre à l'installation), car les téléviseurs ne peuvent
généralement pas faire confiance à une autorité locale. Le cookie de session
reçoit `Secure` sur les requêtes HTTPS.

### Traçabilité

Chaque action sensible écrit une ligne dans `audit_logs` **dans la même
transaction** que la modification. La base refuse toute modification ou
suppression de ces lignes (déclencheur PostgreSQL). Les connexions réussies ou
refusées sont dans `login_events` avec le motif.

## 5. Temps réel

* Socket.IO sur l'espace `/realtime`, même port que l'API.
* Authentification par le même cookie ou jeton que l'API ; connexion refusée
  sinon.
* `time:sync` : l'appareil mesure le décalage entre son horloge et celle du
  serveur (méthode NTP simplifiée). Les chronomètres Sanda (phase 3)
  s'afficheront à partir de l'heure serveur, jamais de l'heure locale.
* Détection rapide des coupures : ping toutes les 10 s, coupure déclarée
  après 8 s sans réponse.
* Les salles par compétition / aire / écran seront ajoutées avec les modules
  qui en ont besoin (phases 3, 4 et 6).

## 6. Moteur de règles

Les règles sportives ne sont **jamais codées en dur** :

* un **jeu de règles** (`rule_sets`) a des **versions** (`rule_versions`) ;
* une version contient sa configuration (JSON validé), sa **source** (texte et
  référence du règlement) et la liste des **points à valider** ;
* une version validée devient **immuable** (déclencheur PostgreSQL) ; une
  compétition référence la version utilisée, ce qui garantit qu'un résultat
  peut toujours être recalculé avec les règles d'origine ;
* aucune valeur réglementaire IWUF n'est fournie par défaut : l'organisateur
  saisit et valide les valeurs de son règlement. Les points incertains sont
  signalés comme « à valider » au lieu d'être devinés.

En phase 1, le moteur fournit les briques communes testées : calcul d'âge
(date exacte ou année civile), arrondis exacts (sans erreurs de virgule
flottante) et validation de l'en-tête d'une version de règles.

## 7. Choix techniques et versions

| Choix | Raison |
|---|---|
| NestJS | structure modulaire, injection de dépendances, gardes pour les permissions |
| Prisma 7 + adaptateur `pg` | migrations versionnées, types générés, pas de moteur binaire séparé |
| PostgreSQL | transactions, contraintes, déclencheurs : l'intégrité ne dépend pas que du code |
| Socket.IO | reconnexion automatique, accusés de réception, repli si WebSocket bloqué |
| Next.js en export statique | interface servie par le serveur, aucun processus Node supplémentaire |
| Composants style shadcn écrits dans le projet | aucun téléchargement à l'exécution, code maîtrisé |
| Zod partagé | mêmes règles de validation côté interface et côté serveur |

Versions installées et testées en phase 1 : Node 22.23, pnpm 10.28,
TypeScript 6.0, NestJS 12.6, Prisma 7.10, PostgreSQL 16.15, Next.js 16.5,
React 19.3, Tailwind 4.3, Zod 4.6, Socket.IO 4.8, Vitest 4.1, Playwright 1.66.

## 8. Exploitation (phase 7)

* **Installation** : installateur Windows sans service ; base PostgreSQL
  privée (port 54329, `localhost`), serveur Node.js lancé par des raccourcis
  PowerShell dans la session de l'utilisateur. Détails :
  [infrastructure/windows/README.md](../../infrastructure/windows/README.md).
* **Migrations** au démarrage, sans l'outil Prisma (`packages/database/src/migrate.ts`),
  compatibles avec la table `_prisma_migrations`.
* **Sauvegardes** `pg_dump` (format personnalisé) avec manifeste et SHA-256,
  automatiques et manuelles, copie sur un second dossier, vérification par
  restauration d'essai dans une base temporaire, restauration réelle avec
  mode maintenance, sauvegarde de sécurité et retour arrière automatique en
  cas d'échec. Voir [l'API de la phase 7](../api/api-phase-7.md).
* **HTTPS local** : autorité de certification ECDSA créée par le serveur,
  certificat serveur refait quand les adresses du PC changent, procédure de
  confiance publique sur `/certificat/`.
* **Journal du serveur** dans un fichier (`WCP_LOG_FILE`, rotation à 10 Mo).

