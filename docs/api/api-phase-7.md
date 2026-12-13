# API REST et temps réel — phase 7 (sauvegardes, restauration, HTTPS, système)

Mêmes conventions que les phases précédentes ([1](api-phase-1.md) à
[6](api-phase-6.md)) : préfixe `/api`, JSON, en-tête `x-wcp-request: 1` pour
toute modification depuis un navigateur, erreurs
`{ statusCode, error, message, issues? }`.

Schémas : `packages/validation/src/phase7.ts`. Types de réponse :
`packages/types/src/phase7.ts`. Toute action est tracée dans le journal
d'audit (`backup.create`, `backup.failed`, `backup.verify`, `backup.verify_failed`,
`backup.restore`, `backup.delete`, `backup.settings.update`, `backup.import`,
`backup.competition_export`).

## Sauvegardes

| Méthode | Route | Permission | Corps / réponse |
|---|---|---|---|
| GET | `/backups` | `backups.manage` | `BackupDto[]` (plus récentes d'abord) : type, contenu (`FULL` / `COMPETITION`), état, dossier, fichier, taille, SHA-256, version de l'application et du schéma, `fileExists`, `restorable`, `restoreBlockedReason`, copie |
| GET | `/backups/status` | `backups.manage` | `BackupStatusSummaryDto` : dernière sauvegarde complète réussie, prochaine automatique, alertes (`BackupAlertDto[]`), outils PostgreSQL trouvés, version de la base |
| GET / PUT | `/backups/settings` | `backups.manage` | `{ directory, copyDirectory \| null, automatic: { enabled, intervalMinutes 5–1440, keep 1–500 } }` ; chemins absolus (`C:\…`, `\\serveur\partage`, `/…`). Les dossiers sont testés (création, écriture) avant enregistrement : `422` sinon |
| POST | `/backups/check-directory` | `backups.manage` | `{ path }` → `{ path, writable, freeBytes, error }` |
| POST | `/backups` | `backups.manage` | Sauvegarde complète immédiate (type `MANUAL`) → `BackupDto`. `409` si une autre opération est en cours |
| POST | `/backups/competition-export` | `backups.manage` | `{ competitionId }` → `BackupDto` (fichier JSON, non restaurable) |
| POST | `/backups/rescan` | `backups.manage` | Relit les `.manifest.json` du dossier → `{ added, updated, imported }` |
| POST | `/backups/import` | `backups.restore` | `multipart/form-data`, champ `file` (≤ 2 Go) : fichier `.dump` contrôlé (`pg_restore --list`, version du schéma) puis ajouté (type `IMPORTED`) |
| GET | `/backups/:id` | `backups.manage` | `BackupDto` |
| POST | `/backups/:id/verify` | `backups.manage` | `{ trialRestore: boolean = true }` → `BackupVerificationDto` : empreinte, nombre d'objets, restauration d'essai dans une base temporaire `wcp_essai_<hex>` (effacée ensuite) avec comptages. Un fichier modifié passe à l'état `CORRUPTED` |
| GET | `/backups/:id/download` | `backups.manage` | Le fichier (`application/octet-stream`) |
| POST | `/backups/:id/restore` | `backups.manage` **et** `backups.restore` | `{ confirmation: "RESTAURER" }` → `RestoreResultDto { restoredBackupId, safetyBackupId, migrationsApplied, durationMs, restoredAt }` |
| DELETE | `/backups/:id` | `backups.manage` | `204`. Efface le fichier principal et son manifeste (pas la copie) |

Format des fichiers : `wcp-complete-<horodatage>-<type>-<hex>.dump`
(`pg_dump` format personnalisé, `--no-owner --no-privileges --schema=public`)
ou `wcp-competition-<nom>-<horodatage>-<hex>.json`, chacun accompagné de
`<fichier>.manifest.json` (`format: "wushu-competition-pro/sauvegarde"`,
version 1). Écriture dans un `.partial` puis renommage. Les identifiants
PostgreSQL passent par variables d'environnement (`PGPASSWORD`…), jamais sur la
ligne de commande.

### Restauration

1. Refus `422` si : fichier absent, empreinte différente, contenu illisible,
   version du schéma introuvable, sauvegarde d'une version **plus récente**
   (migrations inconnues du serveur), ou sauvegarde non restaurable (export
   JSON, échec).
2. Sauvegarde de sécurité `PRE_RESTORE` des données en service.
3. **Maintenance** : toute requête répond `503`
   `{ code: "MAINTENANCE", message }` avec `Retry-After: 15`, sauf
   `/system/health`, `/system/time` et `/system/maintenance`. Les requêtes en
   cours sont attendues.
4. Le schéma `public` est renommé `wcp_avant_restauration_<horodatage>`, puis
   `pg_restore --single-transaction --exit-on-error`. En cas d'échec, le
   schéma restauré est supprimé et l'ancien remis en place.
5. Migrations appliquées si la sauvegarde est plus ancienne.
6. Réglages conservés : `server.id` (appairage des appareils) et `backups`.
7. Toutes les sessions sont révoquées ; Prisma se reconnecte ; les
   chronomètres sont rechargés depuis la base.
8. Temps réel : `display:changed` `{ reason: "RESTORE" }` aux écrans publics,
   `session:revoked` `{ reason: "RESTORE" }` aux utilisateurs, puis
   déconnexion.

Une seule opération lourde à la fois (sauvegarde, vérification, restauration,
import, export) : `409` sinon. Au démarrage, une sauvegarde restée `RUNNING`
(arrêt brutal) passe à `FAILED`.

### Sauvegardes automatiques

Planificateur interne (vérification chaque minute, désactivé en test ou avec
`BACKUP_SCHEDULER=false`). Rotation : seules les sauvegardes `AUTOMATIC`
au-delà de `keep` sont supprimées, y compris leur copie. Un échec crée une
alerte (`BackupAlertDto`, niveau `error`) jusqu'à la prochaine réussite.

## Système

| Méthode | Route | Accès | Réponse |
|---|---|---|---|
| GET | `/system/maintenance` | public | `MaintenanceStatusDto { active, reason, since }` |
| GET | `/system/info` | `system.settings` | `SystemInfoDto`, complété de `hostname`, `tls: TlsInfoDto` et `firewall: FirewallStatusDto` |
| GET | `/system/certificat` | public | `TlsInfoDto { enabled, httpsPort, caFingerprint (SHA-256), caSubject, serverNotAfter, hosts { dns, ips }, httpsUrls, error }` |
| GET | `/system/certificat/wushu-competition-pro-ac.crt` | public | Autorité locale, PEM (`application/x-x509-ca-cert`) |
| GET | `/system/certificat/wushu-competition-pro-ac.cer` | public | Autorité locale, DER (`application/pkix-cert`) |

`FirewallStatusDto { checked, ruleFound, ruleEnabled, ruleProfiles, networkProfiles: [{ name, category }], message }` :
sous Windows seulement (PowerShell `Get-NetFirewallRule -Name WushuCompetitionPro-Entrant`
et `Get-NetConnectionProfile`, résultat gardé 60 s).

## HTTPS local

Activé par `HTTPS_ENABLED=true` (port `HTTPS_PORT`, 4443 par défaut ;
certificats dans `TLS_DIR`, par défaut `DATA_DIR/certificats`) :

* autorité propre à l'installation : ECDSA P-256, 10 ans
  (`autorite-locale.crt` / `.cer` / `.key`) ;
* certificat serveur : 397 jours, noms `localhost`, nom du PC, `<nom>.local`
  et toutes les adresses IPv4 du PC (`serveur.crt` / `.key`). Refait quand
  une adresse ou le nom change, ou 30 jours avant expiration (contrôle toutes
  les 5 minutes, sans redémarrage) ;
* le port HTTPS sert la même application que le port HTTP (API, interface,
  écrans, Socket.IO) ; le cookie de session reçoit l'attribut `Secure` sur
  une requête HTTPS.

## Outil d'installation

`node dist/cli/installation.js initialiser` (appelé par l'installateur
Windows) : crée ou met à jour le rôle et la base PostgreSQL à partir de
`WCP_PG_SUPERUSER_URL` et `DATABASE_URL`, applique les migrations, crée le
compte `admin` avec `ADMIN_INITIAL_PASSWORD` s'il n'existe pas, et écrit
`ADMIN_CREE=oui|non`. Idempotent.

Migrations sans l'outil Prisma : `packages/database/src/migrate.ts` applique
`prisma/migrations` avec la même table `_prisma_migrations`, les mêmes
empreintes et le même verrou consultatif que Prisma
(`pnpm --filter @wcp/database migrate:apply [--status]`).
