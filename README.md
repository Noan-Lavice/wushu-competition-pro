# Wushu Competition Pro

Logiciel de gestion, d'arbitrage et de notation des compétitions de Wushu
(**Taolu** et **Sanda**), qui fonctionne **entièrement sur le réseau local**
de la salle : aucun cloud, aucune connexion Internet nécessaire pendant
l'événement. Toutes les données restent sur le PC de l'organisateur.

> **État : phase 7 sur 7, en attente de validation.** Phases 1 à 6
> fusionnées (fondations ; compétitions, inscriptions, pesées ; Sanda ;
> Taolu et résultats ; application mobile hors connexion ; aires et écrans
> publics). Phase 7 : installateur Windows (Node.js et PostgreSQL inclus),
> démarrage et arrêt sans commande, sauvegardes automatiques, vérification
> et restauration réelle, HTTPS local, diagnostic réseau, guide complet.
> **Jamais utilisé lors d'une vraie compétition** ; pas encore essayé sur de
> vrais téléphones, tablettes ou téléviseurs, ni sur un PC d'organisateur
> (installateur essayé sur un Windows de GitHub Actions). Voir le
> [plan](docs/architecture/plan-par-phases.md).

## Installer sur le PC de la compétition

Installateur Windows `WushuCompetitionPro-<version>-installation.exe` (pages
Releases du dépôt) : voir le guide
[Installation sous Windows](docs/guide/02-installation-windows.md). Le
[guide d'utilisation](docs/guide/01-presentation.md) (18 sujets) est installé
avec le logiciel.

## Démarrage rapide

Depuis le code source (développement). Prérequis : Node.js 22 LTS, pnpm 10,
PostgreSQL 15 ou plus récent. Détails : [installation manuelle](docs/installation/installation-manuelle.md).

```bash
pnpm install
cp .env.example .env        # puis renseigner DATABASE_URL
pnpm build
pnpm db:migrate
pnpm db:seed                # permissions, rôles, compte « admin »
pnpm start                  # http://localhost:4000 et http://<IP du PC>:4000
```

Les écrans publics sont servis par le même serveur, sous `/ecran/` : chaque
écran s'ouvre avec le lien créé dans **Écrans publics** (voir le
[guide](docs/guide/15-ecrans-publics.md)).

## Développement

```bash
pnpm dev                    # serveur (4000) + interface avec rechargement (3000)
pnpm typecheck              # vérification des types de tout le monorepo
pnpm test                   # tests unitaires
pnpm test:integration       # tests du serveur contre une vraie base PostgreSQL
pnpm test:e2e               # parcours complets dans un navigateur (Playwright)
pnpm mobile                 # application mobile : serveur de développement Expo
pnpm --filter @wcp/public-display dev   # écrans publics avec rechargement (3001)
```

Construction de l'application Android / iOS : [apps/mobile/README.md](apps/mobile/README.md).
Construction de l'installateur Windows : [infrastructure/windows/README.md](infrastructure/windows/README.md).

Les tests d'intégration et de bout en bout créent leurs propres bases
temporaires à partir de `TEST_DATABASE_URL` (ou, à défaut, `DATABASE_URL`) :
l'utilisateur PostgreSQL doit avoir le droit
`CREATEDB`. Une base de développement est fournie en option par
`infrastructure/docker/compose.yaml`.

## Organisation du code

| Dossier | Contenu |
|---|---|
| `apps/server` | Serveur NestJS : API REST, temps réel Socket.IO, service de l'interface |
| `apps/web` | Interface de gestion (Next.js, exportée en fichiers statiques) |
| `apps/mobile` | Application mobile des officiels (Expo, Android / iOS) |
| `apps/public-display` | Écrans publics en lecture seule (Next.js, servis sous `/ecran`) |
| `packages/database` | Schéma Prisma, migrations SQL, seed |
| `packages/shared` | Permissions, rôles, règles d'accès |
| `packages/validation` | Schémas de validation partagés (Zod) |
| `packages/types` | Types des réponses de l'API |
| `packages/rules-engine` | Moteur de règles sportives configurable |
| `packages/sync` | File d'attente hors connexion et envoi des saisies des appareils |
| `packages/ui` | Composants d'interface |
| `tests/e2e` | Tests navigateur |
| `infrastructure` | Installateur Windows, Docker (développement), scripts |
| `docs` | Documentation en français |

## Documentation

* **[Guide d'utilisation](docs/guide/01-presentation.md)** : installation,
  base de données, démarrage, Wi-Fi, Android, iPhone, compétition,
  inscriptions, import Excel, pesées, Sanda, Taolu, aires, écrans publics,
  sauvegardes, problèmes de réseau, utilisateurs (18 sujets)
* [Architecture](docs/architecture/architecture.md),
  [modèle de données](docs/architecture/modele-de-donnees.md),
  [rôles et permissions](docs/architecture/roles-et-permissions.md),
  [risques techniques](docs/architecture/risques-techniques.md),
  [plan par phases](docs/architecture/plan-par-phases.md)
* Conception : [Sanda](docs/architecture/module-sanda.md),
  [Taolu](docs/architecture/module-taolu.md),
  [application mobile](docs/architecture/module-mobile.md),
  [aires et écrans publics](docs/architecture/module-aires-et-ecrans.md)
* API : [phase 1](docs/api/api-phase-1.md), [2](docs/api/api-phase-2.md),
  [3](docs/api/api-phase-3.md), [4](docs/api/api-phase-4.md),
  [5](docs/api/api-phase-5.md), [6](docs/api/api-phase-6.md),
  [7](docs/api/api-phase-7.md)
* [Installateur Windows](infrastructure/windows/README.md),
  [installation manuelle](docs/installation/installation-manuelle.md)
* Rapports : [phase 1](docs/rapports/phase-1.md), [2](docs/rapports/phase-2.md),
  [3](docs/rapports/phase-3.md), [4](docs/rapports/phase-4.md),
  [5](docs/rapports/phase-5.md), [6](docs/rapports/phase-6.md),
  [7](docs/rapports/phase-7.md)

## Règlements sportifs

Aucune règle IWUF n'est codée en dur ni inventée. Les valeurs réglementaires
(durées, barèmes, catégories, méthodes de calcul) sont saisies et validées par
l'organisation dans des versions de règlement, et les points incertains sont
signalés « à valider ».
