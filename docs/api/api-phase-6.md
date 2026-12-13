# API REST et temps réel — phase 6 (aires et écrans publics)

Mêmes conventions que les phases précédentes ([1](api-phase-1.md),
[2](api-phase-2.md), [3](api-phase-3.md), [4](api-phase-4.md),
[5](api-phase-5.md)) : préfixe `/api`, JSON, en-tête `x-wcp-request: 1` pour
toute modification depuis un navigateur, erreurs
`{ statusCode, error, message, issues? }`.

Schémas : `packages/validation/src/phase6.ts`. Types de réponse :
`packages/types/src/phase6.ts`. Calcul des horaires : `packages/shared/src/planning.ts`.

## Suivi des aires et horaires prévus

Routes sous `/competitions/:competitionId`. Toute modification est tracée dans
le journal d'audit (`planning.update`, `arena.planned_start`, `planning.apply`).

| Méthode | Route | Permission | Corps / remarques |
|---|---|---|---|
| GET | `/arenas-overview` | `arenas.read` | `ArenasOverviewDto` : pour chaque aire, état, heure de début prévue, programme Sanda et Taolu (en cours, 3 suivants, `X / Y terminés`, motifs qui empêchent de lancer, chronomètre), fin estimée, retard, jury par fonction, appareils autorisés, écrans connectés, alertes ; plus la liste des officiels placés sur **plusieurs aires** |
| GET | `/planning` | `arenas.read` | durées estimées de la compétition, ou `null` si elles n'ont pas été saisies |
| PUT | `/planning` | `arenas.manage` | `{ sandaChangeoverSec: 0–3600, taoluPerformanceSec: 30–3600, delayThresholdMin: 1–120 }` |
| PUT | `/arenas/:arenaId/planned-start` | `arenas.manage` | `{ plannedStartAt: date ISO avec fuseau \| null }` → `204` |
| POST | `/planning/apply` | `arenas.manage` | `{ mode: PLANNED_START \| CURRENT_PROGRESS, arenaIds? }` → `{ updated, skipped: [{ arenaName, reason }] }` |

* **Durées estimées** : ce sont des estimations de l'organisation, **pas des
  règles IWUF**. Il n'y a aucune valeur par défaut ; tant qu'elles ne sont pas
  saisies, aucun horaire ni retard n'est calculé et `POST /planning/apply`
  répond `400`.
* **Durée d'un combat** = rounds prévus × durée d'un round + repos entre les
  rounds (valeurs du règlement de la catégorie) + temps entre deux combats.
  L'estimation est prudente : un combat gagné avant la limite est plus court.
* **`PLANNED_START`** : enchaîne tous les combats / passages de l'aire depuis
  son heure de début prévue (les éléments déjà passés gardent leur place dans le
  plan d'origine). Une aire sans heure de début est ignorée (`skipped`).
* **`CURRENT_PROGRESS`** : recale les horaires des éléments **pas encore
  commencés** sur l'avancement réel (l'élément en cours se termine au plus tôt
  maintenant).
* **Retard d'une aire** : écart, en minutes, entre l'heure à laquelle le
  prochain élément devrait commencer et son horaire prévu ; l'aire est signalée
  « en retard » au-delà du seuil saisi.
* Une aire qui a **à la fois des combats et des passages** voit les deux
  programmes estimés séparément (alerte affichée).

## Écrans publics : gestion (interface d'organisation)

Routes sous `/competitions/:competitionId/displays`. Audit :
`display.create`, `display.update`, `display.token_regenerate`, `display.delete`.

| Méthode | Route | Permission | Corps / remarques |
|---|---|---|---|
| GET | `/` | `display.read` | `DisplayDto[]` : nom, contenu, aire, réglages, actif, date du lien, dernière lecture et adresse, **téléviseurs connectés** en ce moment |
| POST | `/` | `display.manage` | `{ name, mode: SANDA \| TAOLU \| GENERAL, arenaId?, config? }` → `201 DisplayAccessDto` `{ display, token, urls }`. SANDA et TAOLU exigent une aire ; GENERAL n'en a pas |
| PATCH | `/:displayId` | `display.manage` | `{ name?, mode?, arenaId?, config?, isActive? }` (réglages partiels fusionnés) |
| POST | `/:displayId/token` | `display.manage` | nouveau lien → `201 DisplayAccessDto` ; l'ancien cesse aussitôt de fonctionner |
| DELETE | `/:displayId` | `display.manage` | `204` |

* **Le lien n'est montré qu'une fois** : le serveur ne garde que l'empreinte
  SHA-256 du jeton (32 octets aléatoires, base64url). Un lien perdu se remplace
  par `POST /:displayId/token`.
* `urls` : une adresse par interface réseau du serveur,
  `http://<adresse>:<port>/ecran/?t=<jeton>` (même liste que pour l'appairage
  des appareils).
* Réglages (`DisplayConfig`) et valeurs d'un nouvel écran :

| Réglage | Défaut | Effet |
|---|---|---|
| `showClubs` | oui | club des athlètes |
| `showCountry` | non | pays |
| `showLiveSheets` | **non** | points de chaque juge pendant un combat Sanda |
| `showScoresBeforeValidation` | **non** | notes Taolu dès que toutes sont arrivées (sinon : à la validation) |
| `showRanking` | oui | classement de la catégorie sur l'écran Taolu |
| `publishedOnly` | non | résultats seulement une fois **publiés** (sinon : dès leur validation) |
| `generalPages` | les 4 | pages de l'écran général : `ARENAS`, `RESULTS`, `PODIUMS`, `MEDALS` |
| `rotateSeconds` | 20 | durée de chaque page de l'écran général (5–600 s) |
| `theme` | `DARK` | `DARK` ou `LIGHT` |

Ce sont des choix de présentation, pas des règles sportives (points à valider
dans le [rapport de phase 6](../rapports/phase-6.md)).

## Écran public : lecture (téléviseur, sans compte)

`GET /display/view` — route publique ; en-tête `x-wcp-display: <jeton>`.

* `200` → `DisplayViewDto` : écran (nom, contenu, réglages), compétition, aire,
  heure du serveur, puis **une seule** des parties `sanda`, `taolu`, `general`.
* `401` : jeton inconnu, remplacé ou écran supprimé — l'écran oublie le lien.
* `403` : écran **désactivé** — l'écran garde le lien et réessaie (reprise
  seule à la réactivation).
* `429` : plus de 30 jetons refusés en une minute depuis la même adresse.

Contenu, toujours **sans nom de juge** :

* **Sanda** : combat en cours ; entre deux combats, le dernier terminé reste
  affiché jusqu'au début du suivant (sinon le prochain combat) ; athlètes
  rouge / bleu, chronomètre officiel du serveur (état brut, le téléviseur
  calcule le temps restant avec l'heure du serveur), rounds gagnés,
  pénalités (chutes, avertissements…), feuilles des juges **si
  `showLiveSheets`** (numéro de siège seulement), résultat **une fois validé**
  (ou publié), 3 combats suivants.
* **Taolu** : passage en cours, sinon athlète appelé, sinon dernier passage
  noté (jusqu'au suivant), sinon le prochain ; athlète,
  notes par groupe de juges et par siège (notes écartées signalées),
  déductions, note finale avec le **nombre de décimales du règlement** — selon
  les réglages ; classement de la catégorie (provisoire ou publié), 3 passages
  suivants.
* **Général** : aires en service (élément en cours, chronomètre, 3 suivants),
  10 derniers résultats validés (ou publiés), podiums et tableau des médailles
  **des classements publiés uniquement**. Seules les pages choisies sont
  calculées.

## Temps réel (Socket.IO, espace `/realtime`)

Le téléviseur se connecte avec `auth: { displayToken: <jeton> }` (aucune
session). Refus : `DISPLAY_UNAUTHORIZED` (jeton inconnu), `DISPLAY_INACTIVE`
(écran désactivé). Il rejoint d'office les salles `display:<id>`,
`competition:<id>` et, s'il en a une, `arena:<id>` ; il ne peut rejoindre
aucune autre salle (`match:join`, `arena:join`… refusés). Si l'écran change
d'aire, les téléviseurs connectés changent de salle sans se reconnecter.

| Événement | Sens | Contenu |
|---|---|---|
| `arenas:changed` | serveur → salle de la compétition | `{ competitionId }` — aire créée / modifiée, horaires recalculés |
| `arena:changed` | serveur → salle de l'aire | `{ arenaId, … }` — combat ou passage de l'aire modifié (phases 3–4), aire modifiée |
| `matches:changed`, `performances:changed` | serveur → salle de la compétition | phases 3–4 |
| `display:changed` | serveur → salle de l'écran | `{ displayId }` — réglages modifiés |
| `display:revoked` | serveur → salle de l'écran | `{ reason, code: DEACTIVATED \| TOKEN_REPLACED \| DELETED }`, puis déconnexion |

Les événements ne portent que des identifiants : le téléviseur relit
`GET /display/view` (regroupement 150 ms sur une aire, 1 s pour l'écran
général ; relecture de sécurité toutes les 30 s ; heure du serveur mesurée
toutes les 60 s avec `time:sync`).

Le serveur regroupe les lectures simultanées d'un même écran (une seule
construction de vue à la fois, jamais de vue antérieure à la demande). Mesure
en test : 40 téléviseurs prévenus en même temps relisent leur vue en ~150–230 ms.
