# API REST et temps réel — phase 3 (Sanda)

Mêmes conventions que les [phases 1](api-phase-1.md) et [2](api-phase-2.md) :
préfixe `/api`, JSON, en-tête `x-wcp-request: 1` pour toute modification depuis
un navigateur, erreurs `{ statusCode, error, message, issues? }`.

* Toutes les routes ci-dessous commencent par `/competitions/:competitionId`
  (sauf `GET /sanda/my-arenas`).
* **Aire** : pour les actions d'un combat, la permission est vérifiée sur l'aire
  du combat (un rôle de compétition convient aussi).
* Les créations répondent `201`, les suppressions et le placement au programme
  `204`.
* Toutes les commandes d'un combat répondent avec l'**état complet du combat**
  (`MatchStateDto`), qui est aussi diffusé en temps réel.
* Une compétition archivée est en lecture seule (409).

Schémas : `packages/validation/src/sanda.ts`. Types de réponse :
`packages/types/src/phase3.ts`. Règles de combat dans une version de règlement :
`packages/rules-engine/src/sanda.ts` (voir [module Sanda](../architecture/module-sanda.md)).

## Tableaux

| Méthode | Route | Permission | Corps / remarques |
|---|---|---|---|
| GET | `/sanda/categories` | `brackets.read` | catégories Sanda : inscrits validés, pesés, état du tableau (`SandaCategoryOverviewDto[]`) |
| POST | `/brackets` | `brackets.draw` | `{ categoryId, format: SINGLE_ELIMINATION \| ROUND_ROBIN, separateClubs?, requireWeighIn?, seeds?: [{ registrationId, seed }], drawSeed? }` — tirage (ou nouveau tirage tant qu'aucun combat n'a commencé). Compétition « inscriptions clôturées » ou « en cours ». `drawSeed` rejoue un tirage. |
| GET | `/brackets/:bracketId` | `brackets.read` | `BracketDto` : positions, combats, classement de poule, podium, `editable` |
| POST | `/brackets/:bracketId/swap` | `brackets.manage` | `{ positionA, positionB }` — échange (hors têtes de série), combats reconstruits, journalisé |
| DELETE | `/brackets/:bracketId` | `brackets.manage` | refusé si un combat a commencé |

## Programme et jury

| Méthode | Route | Permission | Corps / remarques |
|---|---|---|---|
| GET | `/matches` | `matches.read` | `?arenaId=&categoryId=&unscheduled=true\|false&status=` → `MatchSummaryDto[]` |
| POST | `/matches/schedule` | `matches.manage` | `{ matchIds, arenaId }` (ajout en fin de programme) ou `arenaId: null` (retrait). Un combat commencé ne change plus d'aire. |
| GET | `/schedule` | `matches.read` | programme de chaque aire active, avec le combat actuel (`ArenaScheduleDto[]`) |
| PUT | `/arenas/:arenaId/schedule` | `matches.manage` (aire) | `{ matchIds }` : nouvel ordre, exactement les combats de l'aire |
| GET | `/arenas/:arenaId/current-match` | `matches.read` (aire) | `{ matchId }` : combat en cours, sinon premier combat prêt |
| GET | `/arenas/:arenaId/officials` | `arenas.read` (aire) | jury (`ArenaOfficialDto[]`, avec `hasRequiredRole`) |
| POST | `/arenas/:arenaId/officials` | `arenas.manage` (aire) | `{ userId, function: CENTRAL_REFEREE \| SANDA_JUDGE \| TABLE_SECRETARY \| TIMEKEEPER \| ARENA_MANAGER, seatNumber }` — siège obligatoire pour un juge de côté (≤ nombre de juges du règlement), interdit sinon ; un seul arbitre central |
| DELETE | `/arenas/:arenaId/officials/:assignmentId` | `arenas.manage` (aire) | |
| GET | `/sanda/my-arenas` | connecté | aires où le compte fait partie du jury, avec ses fonctions et le combat actuel |

## Combat

| Méthode | Route | Permission (aire du combat) | Corps / remarques |
|---|---|---|---|
| GET | `/matches/:matchId/state` | `matches.read` | `MatchStateDto` : combat, heure serveur, chronomètre, jury, règles, événements, feuilles calculées, proposition de résultat, révisions, `startBlockers` |
| POST | `/matches/:matchId/clock` | `matches.timer.control` | `{ action: START }` (démarre le combat puis chaque round), `PAUSE` (+ `reason?`), `RESUME`, `END_ROUND`, `END_REST`, `ADJUST` (+ `elapsedMs`), `RESET_ROUND`. Démarrage refusé tant que `startBlockers` n'est pas vide (compétition « en cours », deux athlètes connus, aire, tous les sièges de juges occupés, arbitre central présent si des événements demandent sa validation, aucun autre combat en cours sur l'aire). |
| POST | `/matches/:matchId/events` | `matches.judge.decision` (événement « juge », siège exigé) ou `matches.events.record` | `{ clientEventId, type, corner }` — pendant un round seulement. Renvoyer le même `clientEventId` ne crée pas de doublon. |
| POST | `/matches/:matchId/events/:eventId/review` | `matches.events.validate` ; l'auteur peut annuler sa propre saisie non traitée | `{ status: VALIDATED \| REJECTED \| CANCELLED, reason? }` |
| POST | `/matches/:matchId/decision` | `matches.events.validate` ou `matches.result.validate` | `{ winner, method: TECHNICAL \| ABANDON \| DISQUALIFICATION \| FORFEIT \| DECISION, reason }` — termine le combat |
| POST | `/matches/:matchId/validate` | `matches.result.validate` | `{}` confirme le résultat calculé ; `{ winner, reason }` pour une décision (obligatoire si « décision requise », ou pour choisir l'autre coin). Refusé si des événements attendent la validation de l'arbitre. Fait avancer le vainqueur (et le perdant vers la 3e place). |
| POST | `/matches/:matchId/publish` | `results.publish` | résultat validé → publié |
| POST | `/matches/:matchId/correct` | `matches.result.validate` | `{ winner, method, detail?, reason }` (motif ≥ 5 caractères) — nouvelle révision ; refusé si le combat suivant a commencé |

Erreurs courantes : `409` (état du combat incompatible, chronomètre, combat
suivant commencé), `403` (permission ou siège manquant sur cette aire), `400`
(corps invalide, type d'événement inconnu du règlement).

## Temps réel (Socket.IO, espace `/realtime`)

| Événement (client → serveur) | Corps | Réponse (accusé) |
|---|---|---|
| `match:join` / `match:leave` | `{ matchId }` | `{ ok: true }` ou `{ ok: false, error }` (contrôle `matches.read`) |
| `arena:join` / `arena:leave` | `{ arenaId }` | idem |
| `competition:join` / `competition:leave` | `{ competitionId }` | idem |

| Événement (serveur → clients) | Salon | Contenu |
|---|---|---|
| `match:state` | `match:{id}` | `MatchStateDto` complet, après chaque changement (commande, fin de round ou de repos à l'heure exacte, redémarrage) |
| `arena:changed` | `arena:{id}` | `{ arenaId, matchId? }` : programme ou combat de l'aire modifié |
| `matches:changed` | `competition:{id}` | `{ competitionId, matchId? }` : tableaux ou combats de la compétition modifiés |

Le chronomètre affiché se calcule avec `clockElapsedMs` / `clockRemainingMs`
(`@wcp/rules-engine`) à partir de `clock` et de l'heure serveur estimée
(décalage mesuré par `time:sync`).
