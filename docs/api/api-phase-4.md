# API REST et temps réel — phase 4 (Taolu, classements)

Mêmes conventions que les phases précédentes ([1](api-phase-1.md),
[2](api-phase-2.md), [3](api-phase-3.md)) : préfixe `/api`, JSON, en-tête
`x-wcp-request: 1` pour toute modification depuis un navigateur, erreurs
`{ statusCode, error, message, issues? }`.

* Toutes les routes ci-dessous commencent par `/competitions/:competitionId`.
* **Aire** : pour les actions d'un passage, la permission est vérifiée sur
  l'aire du passage (un rôle de compétition convient aussi).
* Les créations et commandes répondent `201`, le placement au programme `204`.
* Toutes les commandes d'un passage répondent avec l'**état du passage**
  (`PerformanceStateDto`), lu avec les droits de l'appelant.
* Une compétition archivée est en lecture seule (409).

Schémas : `packages/validation/src/taolu.ts`. Types de réponse :
`packages/types/src/phase4.ts`. Règles de notation dans une version de
règlement : `packages/rules-engine/src/taolu.ts` (voir
[module Taolu](../architecture/module-taolu.md)).

## Règles, catégories et ordre de passage

| Méthode | Route | Permission | Corps / remarques |
|---|---|---|---|
| GET | `/taolu/rules` | `taolu.read` | `{ ruleVersionId, rules, problem }` : règles de notation de la compétition, ou la raison de leur absence |
| GET | `/taolu/categories` | `taolu.read` | catégories Taolu : inscrits validés, passages, passés, non partants, méthode d'ordre, version du classement publié (`TaoluCategoryOverviewDto[]`) |
| GET | `/taolu/categories/:categoryId` | `taolu.read` | la même chose avec la liste des passages (`TaoluCategoryDto`) |
| POST | `/taolu/categories/:categoryId/start-order` | `taolu.manage` | `{ method: DRAW \| BIB \| MANUAL, seed?, registrationIds? }` — un passage par inscription validée. Compétition « inscriptions clôturées » ou « en cours ». `seed` rejoue un tirage ; `registrationIds` (MANUAL) : exactement les inscriptions validées. Refusé si un passage a commencé. |
| DELETE | `/taolu/categories/:categoryId/start-order` | `taolu.manage` | supprime les passages (aucun ne doit avoir commencé) |

## Programme

| Méthode | Route | Permission | Corps / remarques |
|---|---|---|---|
| GET | `/taolu/performances` | `taolu.read` | `?arenaId=&categoryId=&unscheduled=true\|false` → `PerformanceSummaryDto[]` |
| POST | `/taolu/performances/schedule` | `taolu.manage` | `{ performanceIds, arenaId }` (ajout en fin de programme) ou `arenaId: null` (retrait). Un passage commencé ne change plus d'aire. |
| GET | `/taolu/schedule` | `taolu.read` | programme de chaque aire, avec le passage actuel et le suivant (`TaoluArenaScheduleDto[]`) |
| PUT | `/arenas/:arenaId/taolu-schedule` | `taolu.manage` (aire) | `{ performanceIds }` : nouvel ordre, exactement les passages de l'aire |
| GET | `/arenas/:arenaId/current-performance` | `taolu.read` (aire) | `{ currentPerformanceId, nextPerformanceId, nextPerformanceStatus }` (`SCHEDULED` ou `CALLED`) |

Jury : mêmes routes qu'en phase 3 (`/arenas/:arenaId/officials`), avec les
fonctions `TAOLU_HEAD_JUDGE` (une par aire) et `TAOLU_JUDGE` (champ
`panelGroup` obligatoire, siège compris entre 1 et le nombre de juges du
groupe). Le groupe et le siège sont contrôlés avec les règles de la compétition.

## Passage

| Méthode | Route | Permission | Corps / remarques |
|---|---|---|---|
| GET | `/taolu/performances/:id/state` | `taolu.read` | `PerformanceStateDto` : passage, jury (recopié au départ), règles, siège de l'appelant (`mySeat`), notes, déductions, calcul, révisions, ce qui empêche de commencer. `scoresHidden: true` et `result: null` pour un juge tant que le passage n'est pas noté. |
| POST | `/taolu/performances/:id/control` | `taolu.performance.control` (aire) | `{ action: CALL \| START \| FINISH }` ou `{ action: CANCEL_START \| ABSENT \| RESTORE, reason }` |
| POST | `/taolu/performances/:id/scores` | `taolu.scores.submit` (aire) + siège dans le jury du passage | `{ clientEventId, score? \| components? \| deductions? }` selon le mode de saisie du groupe. En cours ou en notation seulement. Remplace la note précédente du siège ; renvoi avec le même `clientEventId` sans doublon. |
| POST | `/taolu/performances/:id/scores/:scoreId/reject` | `taolu.scores.review` (aire) | `{ reason }` — renvoie la note au juge ; le passage repasse en notation |
| POST | `/taolu/performances/:id/deductions` | `taolu.deductions.record` (aire) | `{ clientEventId, code }` — déduction du juge-arbitre (code du règlement) |
| POST | `/taolu/performances/:id/deductions/:deductionId/cancel` | `taolu.deductions.record` (aire) | annule une déduction (elle reste dans l'historique) |
| POST | `/taolu/performances/:id/validate` | `taolu.scores.validate` (aire) | `{ reason? }` — passage noté seulement ; crée une révision |
| POST | `/taolu/performances/:id/publish` | `results.publish` | passage validé seulement |
| POST | `/taolu/performances/:id/reopen` | `taolu.scores.validate` (aire) | `{ reason }` (5 caractères au moins) — retour à « noté » |

## Classements

| Méthode | Route | Permission | Corps / remarques |
|---|---|---|---|
| GET | `/categories/:categoryId/ranking` | `results.read` | `CategoryRankingDto` : classement calculé (provisoire), ce qui empêche de publier, égalités à trancher, dernière version publiée, `outdated`, `scoreDecimals` |
| POST | `/categories/:categoryId/ranking/publish` | `results.publish` | `{ decisions?: string[][], reason? }` — `decisions` : pour chaque égalité à trancher, les inscriptions dans l'ordre décidé. Crée une nouvelle version (les précédentes restent). Taolu et Sanda. |
| GET | `/rankings` | `results.read` | `?discipline=TAOLU\|SANDA&sex=MALE\|FEMALE\|MIXED` → `CompetitionRankingsDto` : catégories (version publiée, podium), médailles par club, résultats par athlète (dernières versions publiées) |

## Temps réel (Socket.IO, espace `/realtime`)

| Événement | Sens | Contenu |
|---|---|---|
| `performance:join` / `performance:leave` | client → serveur | `{ performanceId }` — accusé `{ ok, error? }` ; demande `taolu.read` |
| `performance:changed` | serveur → salle du passage | `{ performanceId, status }` — **aucune note** : l'écran relit l'état par l'API |
| `arena:changed` | serveur → salle de l'aire | `{ arenaId, performanceId? }` — le passage actuel de l'aire a pu changer |
| `performances:changed` | serveur → salle de la compétition | `{ competitionId, performanceId?, categoryId? }` — ordre, programme, résultats ou classement modifiés |

Les salles d'aire et de compétition acceptent désormais `matches.read` **ou**
`taolu.read`.
