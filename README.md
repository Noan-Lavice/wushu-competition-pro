# Wushu Competition Pro

Logiciel de gestion, d'arbitrage et de notation des compétitions de Wushu
(**Taolu** et **Sanda**), qui fonctionne **entièrement sur le réseau local**
de la salle : aucun cloud, aucune connexion Internet nécessaire pendant
l'événement. Toutes les données restent sur le PC de l'organisateur.

> **État : phases 1 à 4 sur 7.** Phases 1 (fondations), 2 (compétitions,
> règlements, clubs, athlètes, catégories, inscriptions, import CSV / Excel,
> pesées) et 3 (Sanda : tableaux, chronomètre, feuille de combat, pupitre des
> juges) fusionnées. Phase 4 (Taolu : règles de notation, ordre de passage,
> programme, jury par groupe, pupitre de notation, déductions, validation,
> classements publiés par version, médailles par club, impression) développée
> et testée, en attente de validation. Application mobile, écrans publics et
> mise en production arrivent dans les phases suivantes : voir le
> [plan](docs/architecture/plan-par-phases.md).

## Démarrage rapide

Prérequis : Node.js 22 LTS, pnpm 10, PostgreSQL 15 ou plus récent.
Procédure Windows complète : [docs/installation/installation-windows.md](docs/installation/installation-windows.md).

```bash
pnpm install
cp .env.example .env        # puis renseigner DATABASE_URL
pnpm build
pnpm db:migrate
pnpm db:seed                # permissions, rôles, compte « admin »
pnpm start                  # http://localhost:4000 et http://<IP du PC>:4000
```

## Développement

```bash
pnpm dev                    # serveur (4000) + interface avec rechargement (3000)
pnpm typecheck              # vérification des types de tout le monorepo
pnpm test                   # tests unitaires
pnpm test:integration       # tests du serveur contre une vraie base PostgreSQL
pnpm test:e2e               # parcours complets dans un navigateur (Playwright)
```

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
| `apps/mobile` | Application juges / arbitres (phase 5) |
| `apps/public-display` | Écrans publics (phase 6) |
| `packages/database` | Schéma Prisma, migrations SQL, seed |
| `packages/shared` | Permissions, rôles, règles d'accès |
| `packages/validation` | Schémas de validation partagés (Zod) |
| `packages/types` | Types des réponses de l'API |
| `packages/rules-engine` | Moteur de règles sportives configurable |
| `packages/ui` | Composants d'interface |
| `tests/e2e` | Tests navigateur |
| `infrastructure` | Docker (développement), scripts Windows, installateur (phase 7) |
| `docs` | Documentation en français |

## Documentation

* [Architecture](docs/architecture/architecture.md)
* [Modèle de données](docs/architecture/modele-de-donnees.md)
* [Rôles et permissions](docs/architecture/roles-et-permissions.md)
* [Risques techniques](docs/architecture/risques-techniques.md)
* [Plan par phases](docs/architecture/plan-par-phases.md)
* [Installation Windows](docs/installation/installation-windows.md)
* [Réseau local](docs/network/reseau-local.md)
* [Module Sanda (conception)](docs/architecture/module-sanda.md)
* [Module Taolu (conception)](docs/architecture/module-taolu.md)
* [API phase 1](docs/api/api-phase-1.md), [API phase 2](docs/api/api-phase-2.md), [API phase 3](docs/api/api-phase-3.md), [API phase 4](docs/api/api-phase-4.md)
* [Premiers pas](docs/user-guides/premiers-pas.md)
* [Préparer une compétition](docs/user-guides/preparer-une-competition.md)
* [Utiliser le module Sanda](docs/user-guides/utiliser-le-module-sanda.md)
* [Utiliser le module Taolu et les résultats](docs/user-guides/utiliser-le-module-taolu.md)
* [Rapport de la phase 1](docs/rapports/phase-1.md)
* [Rapport de la phase 2](docs/rapports/phase-2.md)
* [Rapport de la phase 3](docs/rapports/phase-3.md)
* [Rapport de la phase 4](docs/rapports/phase-4.md)

## Règlements sportifs

Aucune règle IWUF n'est codée en dur ni inventée. Les valeurs réglementaires
(durées, barèmes, catégories, méthodes de calcul) sont saisies et validées par
l'organisation dans des versions de règlement, et les points incertains sont
signalés « à valider ».
