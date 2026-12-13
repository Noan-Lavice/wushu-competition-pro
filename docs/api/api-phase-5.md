# API REST et temps réel — phase 5 (appareils mobiles)

Mêmes conventions que les phases précédentes ([1](api-phase-1.md),
[2](api-phase-2.md), [3](api-phase-3.md), [4](api-phase-4.md)) : préfixe
`/api`, JSON, erreurs `{ statusCode, error, message, issues? }`.

* L'en-tête `x-wcp-request: 1` est exigé pour toute modification qui ne
  porte pas de jeton Bearer, **routes publiques comprises** (appairage,
  enregistrement, connexion). L'application l'envoie toujours.
* Les appareils s'authentifient par **jeton Bearer** (session liée à
  l'appareil), jamais par cookie.

Schémas : `packages/validation/src/devices.ts`. Types de réponse :
`packages/types/src/phase5.ts`. File d'attente et envoi côté appareil :
`packages/sync` (voir [module mobile](../architecture/module-mobile.md)).

## Appairage et état d'un appareil (routes publiques)

Limitées à 20 demandes par minute et par adresse IP (`429` au-delà).

| Méthode | Route | Corps / remarques |
|---|---|---|
| GET | `/system/health` | `{ status, serverTime, database, serverId, appName, version }` : test de connexion de l'application ; `serverId` permet de vérifier qu'on parle au serveur appairé |
| POST | `/devices/pair` | `{ pairingToken, name, platform: ANDROID \| IOS \| WINDOWS \| MACOS \| LINUX \| WEB \| OTHER, kind: MOBILE \| TABLET \| ARENA_COMPUTER \| PUBLIC_DISPLAY, appVersion? }` → `DeviceRegistrationDto` (`deviceId`, **`deviceSecret` montré une seule fois**, `status: AUTHORIZED`, `serverId`, compétition et aire du QR code). QR code inconnu, expiré, annulé ou déjà utilisé le nombre de fois prévu : `401` avec le motif |
| POST | `/devices/register` | même corps sans `pairingToken` : appareil créé **en attente** (`status: PENDING`) jusqu'à son autorisation |
| GET | `/devices/self` | en-tête `x-wcp-device: <secret>` → `DeviceSelfDto` (état, compétition, aire). Secret inconnu ou appareil révoqué : `401` |

## Connexion d'un officiel sur un appareil

`POST /auth/login` (phase 1) avec `client: "device"` et `deviceSecret` en
plus de l'identifiant et du mot de passe. Réponse : `{ token, user }` ; le
jeton s'envoie ensuite en `Authorization: Bearer <jeton>`.

* Appareil en attente : `403` « pas encore autorisé ».
* Appareil révoqué ou secret inconnu : `401`.
* La session est liée à l'appareil (`sessions.device_id`) : la révocation de
  l'appareil la ferme.

## Administration des appareils (interface web)

| Méthode | Route | Permission | Corps / remarques |
|---|---|---|---|
| GET | `/devices` | `devices.read` | appareils : état, mode d'appairage (QR code ou à la main), plateforme, version, compétition / aire, sessions ouvertes, dernière activité (`DeviceDto[]`) |
| GET | `/devices/pairing-sessions` | `devices.manage` | 50 derniers QR codes : utilisations, expiration, révocation (`PairingSessionDto[]`) |
| POST | `/devices/pairing-sessions` | `devices.manage` | `{ competitionId?, arenaId?, maxUses: 1–50, validityMinutes: 1–240 }` → `{ session, qr, payload }`. `qr` est le texte du QR code : `wcp1:` + `{ "s": identifiant du serveur, "u": [adresses], "t": jeton, "e": expiration }` |
| POST | `/devices/pairing-sessions/:id/revoke` | `devices.manage` | annule un QR code (les appareils déjà appairés le restent) |
| POST | `/devices/:id/authorize` | `devices.manage` | autorise un appareil en attente |
| POST | `/devices/:id/revoke` | `devices.manage` | `{ reason? }` : révoque l'appareil, ferme ses sessions et coupe sa connexion temps réel (`session:revoked`) |
| GET | `/devices/:id/sync-events` | `devices.read` | saisies reçues de l'appareil et leur sort (`DeviceSyncEventDto[]`, 200 dernières) |

## Synchronisation des saisies

`POST /sync/events` — réservé à une session d'appareil (sinon `403`).

```json
{
  "events": [
    {
      "kind": "sanda.event",
      "clientEventId": "uuid créé sur l'appareil",
      "competitionId": "…",
      "matchId": "…",
      "clientCreatedAt": "2026-12-13T10:15:02.120+01:00",
      "payload": { "type": "P2", "corner": "RED", "roundNumber": 1 }
    }
  ]
}
```

* 1 à 100 saisies par lot. Types : `sanda.event` (`matchId`, même contenu
  que la saisie en direct), `taolu.score` (`performanceId`, note ou
  composantes du juge), `taolu.deduction` (`performanceId`, déduction du
  juge-arbitre).
* `clientCreatedAt` est une information : l'heure officielle reste celle du
  serveur.
* Les droits sont vérifiés **saisie par saisie** par les mêmes services que
  la saisie en direct (siège du juge, aire, permission).

Réponse `200` : `{ results: [{ clientEventId, status, message }], serverTime }`.

| `status` | Sens | Que fait l'application |
|---|---|---|
| `APPLIED` | saisie enregistrée | la retire de la file |
| `DUPLICATE` | déjà reçue (renvoi après une réponse perdue) | la retire de la file |
| `CONFLICT` | refusée car l'état officiel a changé : round terminé (« Saisie arrivée après la fin du round N : elle n’est pas comptée. »), passage clos… | la retire de la file, l'affiche en « à voir » |
| `REJECTED` | refusée définitivement : droits, siège, valeur invalide, identifiant déjà utilisé par un autre appareil | la retire de la file, l'affiche en « à voir » |
| `RETRY` | erreur passagère (serveur occupé, saisie en cours de traitement) | la garde et la renvoie plus tard |

Chaque saisie reçue est journalisée dans `sync_events` (identifiant unique) :
un renvoi ne crée jamais un deuxième événement.

## Temps réel

Inchangé depuis la phase 3 : l'application se connecte à l'espace
`/realtime` avec son jeton (`auth.token`), rejoint les salles d'aire et de
combat ou de passage, mesure le décalage d'horloge avec `time:sync`, et reçoit
`session:revoked` quand sa session est fermée (appareil révoqué, déconnexion
forcée).
