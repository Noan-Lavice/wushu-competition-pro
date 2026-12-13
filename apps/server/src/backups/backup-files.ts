import { createHash, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, constants, mkdir, readFile, rename, statfs, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BackupDirectoryCheckDto, BackupScopeDto, BackupTypeDto } from '@wcp/types';

/** Format du fichier manifeste écrit à côté de chaque sauvegarde réussie. */
export const MANIFEST_FORMAT = 'wushu-competition-pro/sauvegarde';
export const MANIFEST_VERSION = 1;
export const MANIFEST_SUFFIX = '.manifest.json';

export interface BackupManifest {
  format: typeof MANIFEST_FORMAT;
  formatVersion: number;
  id: string;
  type: BackupTypeDto;
  scope: BackupScopeDto;
  competitionId: string | null;
  competitionName: string | null;
  fileName: string;
  sizeBytes: number;
  checksumSha256: string;
  schemaVersion: string | null;
  appVersion: string;
  serverId: string | null;
  startedAt: string;
  finishedAt: string;
  createdBy: { id: string; displayName: string } | null;
  /** Version de pg_dump (sauvegardes complètes). */
  pgDumpVersion: string | null;
}

const TYPE_LABELS: Record<BackupTypeDto, string> = {
  MANUAL: 'manuelle',
  AUTOMATIC: 'auto',
  PRE_RESTORE: 'avant-restauration',
  IMPORTED: 'importee',
};

/** Date locale lisible et triable pour les noms de fichiers : 2026-12-13_14-05-12. */
export function fileTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

/** Nom simplifié, sans accents ni caractères interdits sous Windows. */
export function slugify(value: string, max = 40): string {
  const slug = value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
  return slug || 'competition';
}

export function fullBackupFileName(type: BackupTypeDto, date: Date): string {
  return `wcp-complete-${fileTimestamp(date)}-${TYPE_LABELS[type]}-${randomBytes(2).toString('hex')}.dump`;
}

export function competitionExportFileName(competitionName: string, date: Date): string {
  return `wcp-competition-${slugify(competitionName)}-${fileTimestamp(date)}-${randomBytes(2).toString('hex')}.json`;
}

export function manifestPath(directory: string, fileName: string): string {
  return join(directory, `${fileName}${MANIFEST_SUFFIX}`);
}

export async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256');
  await new Promise<void>((resolve, reject) => {
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve());
  });
  return hash.digest('hex');
}

/** Écriture atomique : fichier temporaire puis renommage (jamais de fichier à moitié écrit). */
export async function writeFileAtomic(path: string, content: string | Buffer): Promise<void> {
  const tmp = `${path}.${randomBytes(4).toString('hex')}.partial`;
  await writeFile(tmp, content);
  await rename(tmp, path);
}

export async function writeManifest(directory: string, manifest: BackupManifest): Promise<void> {
  await writeFileAtomic(manifestPath(directory, manifest.fileName), `${JSON.stringify(manifest, null, 2)}\n`);
}

export function isManifest(value: unknown): value is BackupManifest {
  if (!value || typeof value !== 'object') return false;
  const m = value as Partial<BackupManifest>;
  return (
    m.format === MANIFEST_FORMAT &&
    typeof m.id === 'string' &&
    typeof m.fileName === 'string' &&
    typeof m.checksumSha256 === 'string' &&
    /^[0-9a-f]{64}$/.test(m.checksumSha256) &&
    (m.scope === 'FULL' || m.scope === 'COMPETITION') &&
    typeof m.startedAt === 'string'
  );
}

export async function readManifest(path: string): Promise<BackupManifest | null> {
  try {
    const parsed: unknown = JSON.parse(await readFile(path, 'utf8'));
    return isManifest(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function removeQuietly(path: string): Promise<void> {
  await unlink(path).catch(() => undefined);
}

/** Délai maximal d'une opération sur un dossier (partage réseau injoignable, disque qui ne répond plus). */
const DIRECTORY_TIMEOUT_MS = 15_000;

function withTimeout<T>(promise: Promise<T>, path: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(Object.assign(new Error(`Le dossier ${path} ne répond pas (délai dépassé)`), { code: 'ETIMEDOUT' })),
      DIRECTORY_TIMEOUT_MS,
    );
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Vérifie un dossier de sauvegarde : création si besoin, droit d'écriture
 * (fichier d'essai) et espace libre.
 */
export async function checkDirectory(path: string, create = true): Promise<BackupDirectoryCheckDto> {
  const result: BackupDirectoryCheckDto = { path, exists: false, writable: false, freeBytes: null, totalBytes: null, error: null };
  try {
    if (create) await withTimeout(mkdir(path, { recursive: true }), path);
    await withTimeout(access(path, constants.F_OK), path);
    result.exists = true;
  } catch (error) {
    result.error = describeFsError(error, path);
    return result;
  }
  const probe = join(path, `.wcp-essai-${randomBytes(4).toString('hex')}`);
  try {
    await withTimeout(writeFile(probe, 'ok'), path);
    await withTimeout(unlink(probe), path);
    result.writable = true;
  } catch (error) {
    result.error = describeFsError(error, path);
  }
  try {
    const stats = await withTimeout(statfs(path), path);
    result.freeBytes = Number(stats.bavail) * Number(stats.bsize);
    result.totalBytes = Number(stats.blocks) * Number(stats.bsize);
  } catch {
    // Espace libre inconnu (certains partages réseau) : pas bloquant.
  }
  return result;
}

export function describeFsError(error: unknown, path: string): string {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  switch (code) {
    case 'ENOENT':
      return `Dossier introuvable : ${path} (clé USB ou disque débranché ? dossier réseau indisponible ?)`;
    case 'EACCES':
    case 'EPERM':
      return `Accès refusé au dossier ${path}`;
    case 'ENOSPC':
      return `Plus d'espace disponible dans ${path}`;
    case 'EROFS':
      return `Le dossier ${path} est en lecture seule`;
    case 'ENOTDIR':
    case 'EEXIST':
      return `${path} n'est pas un dossier`;
    case 'ETIMEDOUT':
      return `Le dossier ${path} ne répond pas (dossier réseau ou disque injoignable)`;
    default:
      return `${path} : ${error instanceof Error ? error.message : String(error)}`;
  }
}
