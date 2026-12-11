# API REST — phase 2

Mêmes conventions que la [phase 1](api-phase-1.md) : préfixe `/api`, JSON,
en-tête `x-wcp-request: 1` pour toute modification depuis un navigateur,
erreurs `{ statusCode, error, message, issues? }`, pagination `page` /
`pageSize` (max 200).

* **Dates civiles** au format `AAAA-MM-JJ` (date de naissance, dates de la
  compétition, date de référence de l'âge) ; horodatages en ISO 8601.
* **Poids** en chaînes décimales (`"60.5"`) pour rester exacts. En entrée, la
  virgule est acceptée (`"60,5"`), deux décimales au plus.
* **Effacer un champ facultatif** en modification : envoyer `""` (ou `null`).
  Un champ absent du corps reste inchangé.
* **Portée** : « compétition » signifie que la permission est vérifiée pour la
  compétition de l'adresse (`:competitionId`) ; une attribution globale ou
  limitée à cette compétition convient. « Partout » : la permission dans au
  moins une portée suffit.
* Une compétition **terminée** ou **archivée** n'est plus modifiable (409).

Schémas : `packages/validation/src/competitions.ts`, `athletes.ts`, `imports.ts`.
Types de réponse : `packages/types/src/phase2.ts`.

## Règlements

| Méthode | Route | Permission | Corps / remarques |
|---|---|---|---|
| GET | `/rule-sets` | `rules.read` (partout) | règlements et leurs versions (`RuleSetDto[]`) |
| POST | `/rule-sets` | `rules.manage` | `{ code, name, description?, discipline, scope, federationId? }` |
| POST | `/rule-sets/:id/versions` | `rules.manage` | `{ version, sourceTitle, sourceEdition?, sourceReference?, effectiveFrom?, notes?, config }` — créée en brouillon |
| GET | `/rule-versions/:id` | `rules.read` (partout) | `RuleVersionDto` avec `validationBlockers` |
| PATCH | `/rule-versions/:id` | `rules.manage` | mêmes champs, brouillon uniquement |
| POST | `/rule-versions/:id/copy` | `rules.manage` | `{ version }` : nouveau brouillon avec le même contenu |
| POST | `/rule-versions/:id/validate` | `rules.validate` | refusé tant que `validationBlockers` n'est pas vide ; calcule l'empreinte SHA-256 |
| POST | `/rule-versions/:id/retire` | `rules.validate` | version validée → retirée |
| DELETE | `/rule-versions/:id` | `rules.manage` | brouillon uniquement |

Contenu de `config` (aucune valeur par défaut réglementaire) :

```json
{
  "ageCalculationMode": "EXACT_DATE | CALENDAR_YEAR",
  "pendingValidation": [{ "key": "…", "question": "…" }],
  "ageCategories": [{ "code": "JUN", "name": "Juniors", "sex": null, "minAge": 15, "maxAge": 17 }],
  "weightCategories": [{ "code": "M60", "name": "-60 kg", "sex": "MALE", "ageCategoryCode": "JUN", "minWeightKg": null, "maxWeightKg": "60" }],
  "weighIn": { "toleranceAboveMaxKg": "0", "toleranceBelowMinKg": "0", "minBoundInclusive": true, "maxBoundInclusive": true }
}
```

Une version Sanda ne peut pas être validée sans `weighIn`.

## Compétitions et aires

| Méthode | Route | Permission | Corps / remarques |
|---|---|---|---|
| GET | `/competitions` | `competitions.read` (partout) | `search`, `includeArchived` ; ne liste que les compétitions accessibles |
| POST | `/competitions` | `competitions.create` (globale) | `{ name, organizerName, federationId?, country, city, address?, startDate, endDate, ageReferenceDate, disciplines, taoluRuleVersionId?, sandaRuleVersionId? }` — règlements : versions validées uniquement |
| GET | `/competitions/:competitionId` | `competitions.read` | `CompetitionDto` avec `allowedTransitions` et `openingBlockers` |
| PATCH | `/competitions/:competitionId` | `competitions.manage` | champs à modifier |
| POST | `/competitions/:competitionId/status` | `competitions.manage` (+ `competitions.archive` pour terminer / archiver) | `{ status }` ; ouverture des inscriptions refusée tant que `openingBlockers` n'est pas vide |
| POST | `/competitions/:competitionId/duplicate` | `competitions.read` + `competitions.create` (globale) | `{ name, startDate, endDate, ageReferenceDate }` : copie paramètres, aires et catégories, sans inscriptions |
| GET | `/competitions/:competitionId/arenas` | `arenas.read` | |
| POST | `/competitions/:competitionId/arenas` | `arenas.manage` | `{ number, name, color?, status? }` |
| PATCH | `/competitions/:competitionId/arenas/:arenaId` | `arenas.manage` | |
| DELETE | `/competitions/:competitionId/arenas/:arenaId` | `arenas.manage` | refusé si l'aire est utilisée (rôles, combats, passages, appareils) |

## Catégories d'une compétition

| Méthode | Route | Permission | Corps / remarques |
|---|---|---|---|
| GET | `/competitions/:competitionId/age-categories` | `competitions.read` | |
| POST, PATCH, DELETE | `/competitions/:competitionId/age-categories[/:id]` | `categories.manage` | `{ code, name, discipline?, sex?, minAge?, maxAge?, sortOrder? }` |
| GET | `/competitions/:competitionId/weight-categories` | `competitions.read` | |
| POST, PATCH, DELETE | `/competitions/:competitionId/weight-categories[/:id]` | `categories.manage` | `{ code, name, sex, ageCategoryId?, minWeightKg?, maxWeightKg?, isFederalException?, notes? }` |
| GET | `/competitions/:competitionId/categories` | `competitions.read` | `discipline` facultatif |
| POST, PATCH, DELETE | `/competitions/:competitionId/categories[/:id]` | `categories.manage` | `{ discipline, code, name, sex, ageCategoryId?, weightCategoryId? (Sanda), taoluEvent? (Taolu), weapon?, level?, technicalCategory?, bracketFormat? }` — bornes non modifiables si des inscriptions existent |
| POST | `/competitions/:competitionId/categories/import-from-rules` | `categories.manage` | `{ discipline }` : copie les catégories d'âge et de poids de la version de règlement de la compétition |
| POST | `/competitions/:competitionId/categories/generate-sanda` | `categories.manage` | `{ weightCategoryIds }` : une catégorie Sanda par poids (code `S_âge_sexe_poids`) |

## Fédérations, clubs, athlètes

| Méthode | Route | Permission | Corps / remarques |
|---|---|---|---|
| GET / POST | `/federations` | `clubs.read` / `clubs.manage` (partout) | `{ name, shortName?, code?, country? }` |
| GET | `/clubs` | `clubs.read` (partout) | `search` ; coordonnées du contact seulement avec `clubs.manage` |
| POST / PATCH / DELETE | `/clubs[/:id]` | `clubs.manage` (partout) | suppression refusée si des athlètes ou inscriptions y sont rattachés |
| GET | `/athletes` | `athletes.read` (partout) | `search` (nom, prénom, licence exacte), `clubId` |
| GET | `/athletes/:id` | `athletes.read` (partout) | données personnelles masquées sans `athletes.personal_data` |
| POST | `/athletes` | `athletes.manage` (partout) | `{ firstName, lastName, birthDate, sex, nationality?, country?, clubId?, federationId?, licenseNumber?, level?, administrativeStatus?, notes? }` — doublon détecté (409) |
| PATCH | `/athletes/:id` | `athletes.manage` (+ `athletes.personal_data` pour les champs personnels) | refusé si la correction rend une inscription invalide |
| POST | `/athletes/:id/anonymize` | `athletes.anonymize` (globale) | irréversible |

## Inscriptions, import, pesées

| Méthode | Route | Permission | Corps / remarques |
|---|---|---|---|
| GET | `/competitions/:competitionId/registrations` | `registrations.read` | `search` (nom, prénom, dossard, club), `status`, `discipline`, `categoryId`, `clubId`, `weighInStatus` |
| GET | `/competitions/:competitionId/registrations/:id` | `registrations.read` | |
| POST | `/competitions/:competitionId/registrations` | `registrations.manage` | `{ athleteId, categoryId, declaredWeightKg?, feeAmountCents?, notes? }` ; âge et sexe bloquants, poids déclaré en avertissement (`warnings`) ; compétition en préparation ou inscriptions ouvertes |
| PATCH | `/competitions/:competitionId/registrations/:id` | `registrations.manage` | `{ categoryId?, declaredWeightKg?, feeAmountCents?, paymentStatus?, administrativeStatus?, notes? }` |
| POST | `…/registrations/:id/validate` | `registrations.validate` | |
| POST | `…/registrations/:id/reject` | `registrations.validate` | `{ reason? }` |
| POST | `…/registrations/:id/cancel` | `registrations.manage` | `{ reason? }` |
| POST | `…/registrations/:id/reset` | `registrations.manage` | remet « à valider » (contrôles refaits pour une réactivation) |
| POST | `/competitions/:competitionId/imports/registrations` | `registrations.manage` + `athletes.import` | `{ rows, dryRun, createMissingClubs?, skipInvalid? }` ; `rows` = objets « champ → texte » (`lastName`, `firstName`, `birthDate`, `sex`, `club`, `licenseNumber`, `nationality`, `categoryCode`, `declaredWeightKg`), 5 000 lignes max ; réponse `ImportReportDto` |
| GET | `/competitions/:competitionId/weigh-ins` | `weighins.read` | `registrationId`, `categoryId` |
| POST | `/competitions/:competitionId/weigh-ins` | `weighins.record` (+ `weighins.authorize_reweigh` à partir de la 2ᵉ pesée) | `{ registrationId, measuredWeightKg, notes? }` ; renvoie l'inscription mise à jour |

## Utilisateurs (rappel)

`POST /users/:id/roles` accepte `{ roleCode, competitionId?, arenaId? }` :
sans `competitionId`, attribution globale ; avec `competitionId`, limitée à la
compétition ; avec `competitionId` et `arenaId`, limitée à l'aire.
