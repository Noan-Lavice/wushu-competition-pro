# API REST — phase 1

Toutes les routes sont préfixées par `/api`. Corps et réponses en JSON.
Les schémas de validation sont dans `packages/validation`, les types de
réponse dans `packages/types`.

## Authentification des requêtes

* **Navigateur** : cookie `wcp_session` (posé par `POST /api/auth/login`).
  Toute requête qui modifie des données doit porter l'en-tête
  `x-wcp-request: 1` (protection CSRF), sinon : 403.
* **Appareil** (phase 5) : `POST /api/auth/login` avec `"client": "device"`
  renvoie un jeton ; l'envoyer ensuite dans `Authorization: Bearer <jeton>`.
  L'en-tête CSRF n'est pas exigé dans ce cas.
* Tant qu'un compte doit changer son mot de passe, seules `GET /auth/me`,
  `POST /auth/change-password` et `POST /auth/logout` sont autorisées (403
  sinon).

## Erreurs

```json
{ "statusCode": 400, "error": "Données invalides", "message": "…",
  "issues": [{ "path": "password", "message": "Le mot de passe doit contenir au moins 10 caractères" }] }
```

| Code | Signification |
|---|---|
| 400 | données invalides (`issues` détaille chaque champ) |
| 401 | non connecté ou session expirée / révoquée |
| 403 | permission manquante, CSRF absent, changement de mot de passe requis |
| 404 | élément introuvable |
| 409 | conflit : doublon, élément encore utilisé, règle d'intégrité de la base |
| 429 | compte verrouillé après plusieurs échecs, ou trop de tentatives depuis cette adresse |

## Routes

Pagination : paramètres `page` (défaut 1) et `pageSize` (défaut 50, max 200).

### Système (public)

| Méthode | Route | Permission | Description |
|---|---|---|---|
| GET | `/system/health` | public | État du serveur et de la base |
| GET | `/system/time` | public | Heure du serveur |
| GET | `/system/info` | `system.settings` | Version, identifiant serveur, adresses réseau, base |

### Authentification

| Méthode | Route | Permission | Description |
|---|---|---|---|
| POST | `/auth/login` | public | `{ username, password, client? }` |
| POST | `/auth/logout` | connecté | Ferme la session courante |
| GET | `/auth/me` | connecté | Compte, rôles attribués, permissions |
| POST | `/auth/change-password` | connecté | `{ currentPassword, newPassword }` ; ferme les autres sessions |
| GET | `/auth/sessions` | connecté | Mes sessions ouvertes |
| DELETE | `/auth/sessions/:id` | connecté | Fermer une de mes sessions |

### Comptes

| Méthode | Route | Permission | Description |
|---|---|---|---|
| GET | `/users` | `users.read` | Liste ; filtres `search`, `isActive` |
| GET | `/users/:id` | `users.read` | Détail avec rôles attribués |
| POST | `/users` | `users.manage` | `{ username, displayName, email?, password, mustChangePassword? }` |
| PATCH | `/users/:id` | `users.manage` | Nom, e-mail, activation (désactiver ferme ses sessions) |
| POST | `/users/:id/reset-password` | `users.manage` | Nouveau mot de passe provisoire, sessions fermées |
| POST | `/users/:id/unlock` | `users.manage` | Lève le verrouillage |
| POST | `/users/:id/roles` | `roles.assign` | `{ roleCode, competitionId?, arenaId? }` (règles anti-escalade) |
| DELETE | `/users/:id/roles/:grantId` | `roles.assign` | Retire une attribution |
| GET | `/users/:id/sessions` | `sessions.manage` | Sessions du compte |
| DELETE | `/users/:id/sessions` | `sessions.manage` | Ferme toutes ses sessions (sauf la session courante si c'est son propre compte) |

### Rôles et permissions

| Méthode | Route | Permission | Description |
|---|---|---|---|
| GET | `/permissions` | `roles.read` | Les 56 permissions |
| GET | `/roles` | `roles.read` | Rôles et leurs permissions |
| POST | `/roles` | `roles.manage` | Rôle personnalisé |
| PATCH | `/roles/:id` | `roles.manage` | Modifier un rôle personnalisé |
| DELETE | `/roles/:id` | `roles.manage` | Supprimer un rôle personnalisé non attribué |

### Journaux

| Méthode | Route | Permission | Description |
|---|---|---|---|
| GET | `/audit-logs` | `audit.read` | Actions ; filtres `action`, `entityType`, `actorUserId`, `competitionId`, `from`, `to` |
| GET | `/login-events` | `audit.read` | Connexions ; filtres `username`, `success` |

### Appareils

| Méthode | Route | Permission | Description |
|---|---|---|---|
| GET | `/devices` | `devices.read` | Appareils connus |
| POST | `/devices/:id/authorize` | `devices.manage` | Autoriser |
| POST | `/devices/:id/revoke` | `devices.manage` | Révoquer : ses sessions sont fermées immédiatement |

L'enregistrement d'un nouvel appareil (appairage QR) arrive en phase 5.

### Tableau de bord

| Méthode | Route | Permission | Description |
|---|---|---|---|
| GET | `/dashboard/summary` | connecté | Chiffres clés ; chaque bloc n'est rempli que si l'utilisateur a la permission correspondante |

## Temps réel (Socket.IO)

Espace de noms `/realtime`, même port que l'API. Authentification par le
cookie de session ou `auth: { token }` à la connexion.

| Événement | Sens | Contenu |
|---|---|---|
| `welcome` | serveur → client | `{ serverTime }` à la connexion |
| `time:sync` | client → serveur (avec accusé) | `{ clientSentAt }` → `{ clientSentAt, serverReceivedAt, serverSentAt }` |
| `session:revoked` | serveur → client | `{ reason }` : la session vient d'être fermée, la connexion est coupée |
