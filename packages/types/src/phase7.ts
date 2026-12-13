// Phase 7 — installation et exploitation : sauvegardes, restauration, réseau.

export type BackupTypeDto = 'MANUAL' | 'AUTOMATIC' | 'PRE_RESTORE' | 'IMPORTED';
export type BackupScopeDto = 'FULL' | 'COMPETITION';
export type BackupStatusDto = 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'VERIFIED' | 'CORRUPTED';

export interface BackupDto {
  id: string;
  type: BackupTypeDto;
  scope: BackupScopeDto;
  competitionId: string | null;
  competitionName: string | null;
  status: BackupStatusDto;
  directory: string;
  fileName: string;
  /** Taille en octets (nombre JSON : les sauvegardes restent bien en deçà de 2^53). */
  sizeBytes: number | null;
  checksumSha256: string | null;
  /** Dernière migration de la base sauvegardée (version du schéma). */
  schemaVersion: string | null;
  appVersion: string | null;
  startedAt: string;
  finishedAt: string | null;
  verifiedAt: string | null;
  error: string | null;
  copiedTo: string | null;
  copyError: string | null;
  createdBy: { id: string; displayName: string } | null;
  /** Le fichier est-il encore présent dans le dossier ? */
  fileExists: boolean;
  /** Sauvegarde complète restaurable par cette version du logiciel. */
  restorable: boolean;
  /** Raison pour laquelle la restauration est impossible, le cas échéant. */
  restoreBlockedReason: string | null;
}

export interface BackupAutomaticSettingsDto {
  enabled: boolean;
  /** Intervalle entre deux sauvegardes automatiques, en minutes. */
  intervalMinutes: number;
  /** Nombre de sauvegardes automatiques conservées (les plus anciennes sont supprimées). */
  keep: number;
}

export interface BackupSettingsDto {
  directory: string;
  defaultDirectory: string;
  /** Second dossier (clé USB, disque externe, dossier réseau) recevant une copie, ou null. */
  copyDirectory: string | null;
  automatic: BackupAutomaticSettingsDto;
}

export interface BackupDirectoryCheckDto {
  path: string;
  exists: boolean;
  writable: boolean;
  freeBytes: number | null;
  totalBytes: number | null;
  error: string | null;
}

export type BackupAlertLevel = 'info' | 'warning' | 'error';

export interface BackupAlertDto {
  level: BackupAlertLevel;
  message: string;
}

export interface BackupStatusSummaryDto {
  settings: BackupSettingsDto;
  directory: BackupDirectoryCheckDto;
  copyDirectory: BackupDirectoryCheckDto | null;
  /** Outils PostgreSQL (pg_dump, pg_restore) trouvés et leur version. */
  tools: { available: boolean; version: string | null; error: string | null };
  running: BackupDto | null;
  lastSuccess: BackupDto | null;
  lastFailure: BackupDto | null;
  nextAutomaticAt: string | null;
  /** Version du schéma de la base en service. */
  schemaVersion: string | null;
  alerts: BackupAlertDto[];
  maintenance: boolean;
}

export interface BackupVerificationDto {
  backup: BackupDto;
  checksumOk: boolean | null;
  /** Nombre d'objets lus dans le fichier (tables, index, données…). */
  entries: number | null;
  /** Restauration d'essai dans une base temporaire (null si non faite). */
  trialRestore: {
    ok: boolean;
    durationMs: number;
    counts: Record<string, number>;
    error: string | null;
  } | null;
  problems: string[];
}

export interface RestoreResultDto {
  restoredBackupId: string;
  /** Sauvegarde de sécurité faite juste avant la restauration (pour revenir en arrière). */
  safetyBackupId: string;
  migrationsApplied: string[];
  durationMs: number;
  restoredAt: string;
}

export interface MaintenanceStatusDto {
  active: boolean;
  reason: string | null;
  since: string | null;
}

/** HTTPS local : autorité de certification de l'installation et certificat serveur. */
export interface TlsInfoDto {
  enabled: boolean;
  httpsPort: number | null;
  /** Empreinte SHA-256 de l'autorité locale, à comparer lors de l'installation sur un appareil. */
  caFingerprint: string | null;
  caSubject: string | null;
  serverNotAfter: string | null;
  /** Noms et adresses couverts par le certificat serveur. */
  hosts: { dns: string[]; ips: string[] } | null;
  httpsUrls: string[];
  error: string | null;
}

export interface FirewallStatusDto {
  /** Vérification possible (Windows uniquement). */
  checked: boolean;
  /** Règle « Wushu Competition Pro » présente dans le pare-feu Windows. */
  ruleFound: boolean | null;
  ruleEnabled: boolean | null;
  /** Profils couverts par la règle : Domain, Private, Public. */
  ruleProfiles: string[];
  /** Profils des réseaux connectés (Public / Private / DomainAuthenticated). */
  networkProfiles: { name: string; category: string }[];
  message: string | null;
}
