import { useQuery } from '@tanstack/react-query';
import type { BackupDto, BackupStatusDto, BackupStatusSummaryDto, BackupTypeDto } from '@wcp/types';
import { CSRF_HEADER_NAME } from '@wcp/shared';
import { api } from './api';

export const backupsKey = ['backups'] as const;
export const backupStatusKey = ['backups', 'status'] as const;

export const BACKUP_TYPE_LABELS: Record<BackupTypeDto, string> = {
  MANUAL: 'Manuelle',
  AUTOMATIC: 'Automatique',
  PRE_RESTORE: 'Avant restauration',
  IMPORTED: 'Importée',
};

export const BACKUP_STATUS_LABELS: Record<BackupStatusDto, string> = {
  RUNNING: 'En cours',
  SUCCEEDED: 'Réussie',
  VERIFIED: 'Vérifiée',
  FAILED: 'Échec',
  CORRUPTED: 'Abîmée',
};

export const BACKUP_STATUS_VARIANTS: Record<BackupStatusDto, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  RUNNING: 'secondary',
  SUCCEEDED: 'success',
  VERIFIED: 'success',
  FAILED: 'destructive',
  CORRUPTED: 'destructive',
};

/** Taille lisible en français : 1,4 Mo, 820 Ko… */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—';
  const units = ['octets', 'Ko', 'Mo', 'Go', 'To'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  return `${value.toLocaleString('fr-FR', { maximumFractionDigits: digits, minimumFractionDigits: 0 })} ${units[unit]}`;
}

/** Contenu d'une sauvegarde, en une ligne. */
export function backupContentLabel(backup: Pick<BackupDto, 'scope' | 'competitionName'>): string {
  return backup.scope === 'FULL' ? 'Base complète' : `Compétition « ${backup.competitionName ?? 'supprimée'} »`;
}

export function useBackups() {
  return useQuery({
    queryKey: backupsKey,
    queryFn: () => api<BackupDto[]>('/backups'),
    refetchInterval: (query) => (query.state.data?.some((b) => b.status === 'RUNNING') ? 3000 : 30_000),
  });
}

export function useBackupStatus(enabled = true) {
  return useQuery({
    queryKey: backupStatusKey,
    queryFn: () => api<BackupStatusSummaryDto>('/backups/status'),
    refetchInterval: 60_000,
    enabled,
    retry: false,
  });
}

/** Envoi d'un fichier de sauvegarde (multipart) : l'API JSON ne convient pas. */
export async function uploadBackup(file: File): Promise<BackupDto> {
  const form = new FormData();
  form.append('file', file);
  let response: Response;
  try {
    response = await fetch('/api/backups/import', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { [CSRF_HEADER_NAME]: '1' },
      body: form,
    });
  } catch {
    throw new Error('Serveur injoignable pendant l’envoi du fichier.');
  }
  const data = (await response.json().catch(() => null)) as (BackupDto & { message?: string }) | null;
  if (!response.ok) throw new Error(data?.message ?? `Erreur ${response.status}`);
  return data as BackupDto;
}
