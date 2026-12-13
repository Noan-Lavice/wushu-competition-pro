'use client';

import { useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@wcp/shared';
import type { BackupDirectoryCheckDto, BackupDto, BackupSettingsDto } from '@wcp/types';
import { Alert, AlertDescription } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Checkbox } from '@wcp/ui/checkbox';
import { Input } from '@wcp/ui/input';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import {
  AlertTriangle,
  Archive,
  Download,
  FileJson,
  FolderSearch,
  Info,
  Loader2,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ExportDialog, ImportDialog, RestoreDialog, VerifyDialog } from '@/components/backups/backup-dialogs';
import { ConfirmDialog, ErrorAlert, Field, LoadingBlock, PageHeader } from '@/components/common';
import { ApiError, api, errorMessage } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import {
  BACKUP_STATUS_LABELS,
  BACKUP_STATUS_VARIANTS,
  BACKUP_TYPE_LABELS,
  backupContentLabel,
  backupStatusKey,
  backupsKey,
  formatBytes,
  uploadBackup,
  useBackups,
  useBackupStatus,
} from '@/lib/backups';
import { formatDateTime, formatRelative } from '@/lib/format';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{children}</span>
    </div>
  );
}

function DirectoryState({ check }: { check: BackupDirectoryCheckDto }) {
  return check.writable ? (
    <span>
      <Badge variant="success">Utilisable</Badge>
      {check.freeBytes !== null ? <span className="ml-2 text-xs text-muted-foreground">{formatBytes(check.freeBytes)} libres</span> : null}
    </span>
  ) : (
    <Badge variant="destructive" title={check.error ?? undefined}>
      Inutilisable
    </Badge>
  );
}

function SettingsCard({ settings, onSaved }: { settings: BackupSettingsDto; onSaved: () => void }) {
  const [directory, setDirectory] = useState(settings.directory);
  const [copyDirectory, setCopyDirectory] = useState(settings.copyDirectory ?? '');
  const [enabled, setEnabled] = useState(settings.automatic.enabled);
  const [interval, setIntervalMinutes] = useState(String(settings.automatic.intervalMinutes));
  const [keep, setKeep] = useState(String(settings.automatic.keep));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [check, setCheck] = useState<BackupDirectoryCheckDto | null>(null);

  useEffect(() => {
    setDirectory(settings.directory);
    setCopyDirectory(settings.copyDirectory ?? '');
    setEnabled(settings.automatic.enabled);
    setIntervalMinutes(String(settings.automatic.intervalMinutes));
    setKeep(String(settings.automatic.keep));
  }, [settings]);

  const fieldErrors = error instanceof ApiError ? error.fieldErrors : {};

  const testDirectory = async (path: string) => {
    setCheck(null);
    try {
      setCheck(await api<BackupDirectoryCheckDto>('/backups/check-directory', { method: 'POST', body: { path } }));
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api<BackupSettingsDto>('/backups/settings', {
        method: 'PUT',
        body: {
          directory: directory.trim(),
          copyDirectory: copyDirectory.trim() || null,
          automatic: { enabled, intervalMinutes: Number(interval), keep: Number(keep) },
        },
      });
      toast.success('Réglages des sauvegardes enregistrés');
      onSaved();
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Réglages</CardTitle>
        <CardDescription>
          Dossier sur cet ordinateur (disque interne ou externe), clé USB ou dossier réseau local (\\serveur\partage). Le serveur doit
          pouvoir y écrire.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4" data-testid="backup-settings">
          <Field label="Dossier des sauvegardes" htmlFor="backup-directory" error={fieldErrors.directory} hint={`Par défaut : ${settings.defaultDirectory}`}>
            <div className="flex gap-2">
              <Input id="backup-directory" value={directory} onChange={(e) => setDirectory(e.target.value)} className="font-mono text-xs" />
              <Button type="button" variant="outline" onClick={() => void testDirectory(directory)} title="Tester le dossier">
                <FolderSearch />
              </Button>
            </div>
          </Field>
          <Field
            label="Copie supplémentaire (facultatif)"
            htmlFor="backup-copy-directory"
            error={fieldErrors.copyDirectory}
            hint="Chaque sauvegarde y est recopiée : clé USB, disque externe ou dossier réseau. Une copie impossible est signalée sans faire échouer la sauvegarde."
          >
            <div className="flex gap-2">
              <Input
                id="backup-copy-directory"
                value={copyDirectory}
                onChange={(e) => setCopyDirectory(e.target.value)}
                placeholder="Ex. E:\Sauvegardes Wushu"
                className="font-mono text-xs"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => copyDirectory.trim() && void testDirectory(copyDirectory.trim())}
                title="Tester le dossier"
                disabled={!copyDirectory.trim()}
              >
                <FolderSearch />
              </Button>
            </div>
          </Field>
          {check ? (
            <Alert variant={check.writable ? 'info' : 'destructive'} data-testid="directory-check">
              <AlertDescription>
                {check.writable
                  ? `Dossier utilisable${check.freeBytes !== null ? ` · ${formatBytes(check.freeBytes)} libres` : ''} : ${check.path}`
                  : check.error}
              </AlertDescription>
            </Alert>
          ) : null}
          <label className="flex items-center gap-2 text-sm font-medium">
            <Checkbox checked={enabled} onChange={(e) => setEnabled(e.target.checked)} id="backup-automatic" />
            Sauvegardes automatiques
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Toutes les (minutes)" htmlFor="backup-interval" error={fieldErrors['automatic.intervalMinutes']}>
              <Input id="backup-interval" type="number" min={5} max={1440} value={interval} onChange={(e) => setIntervalMinutes(e.target.value)} disabled={!enabled} />
            </Field>
            <Field
              label="Automatiques conservées"
              htmlFor="backup-keep"
              error={fieldErrors['automatic.keep']}
              hint="Les plus anciennes sont supprimées ; les sauvegardes manuelles ne le sont jamais."
            >
              <Input id="backup-keep" type="number" min={1} max={500} value={keep} onChange={(e) => setKeep(e.target.value)} disabled={!enabled} />
            </Field>
          </div>
          <ErrorAlert error={error} />
          <div>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Save />}
              Enregistrer
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function HistoryTable({
  backups,
  canRestore,
  onVerify,
  onRestore,
  onDelete,
}: {
  backups: BackupDto[];
  canRestore: boolean;
  onVerify: (b: BackupDto) => void;
  onRestore: (b: BackupDto) => void;
  onDelete: (b: BackupDto) => void;
}) {
  return (
    <Table data-testid="backups-table">
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Contenu</TableHead>
          <TableHead>Type</TableHead>
          <TableHead className="text-right">Taille</TableHead>
          <TableHead>État</TableHead>
          <TableHead className="text-right">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {backups.length === 0 ? (
          <TableEmpty colSpan={6}>Aucune sauvegarde pour l&apos;instant.</TableEmpty>
        ) : (
          backups.map((b) => (
            <TableRow key={b.id} data-testid="backup-row">
              <TableCell>
                <div className="whitespace-nowrap font-medium">{formatDateTime(b.startedAt)}</div>
                <div className="max-w-72 break-all font-mono text-[11px] text-muted-foreground" title={`${b.directory}`}>
                  {b.fileName}
                </div>
              </TableCell>
              <TableCell>
                {b.scope === 'FULL' ? <Archive className="mr-1 inline size-4 text-muted-foreground" /> : <FileJson className="mr-1 inline size-4 text-muted-foreground" />}
                {backupContentLabel(b)}
                {b.createdBy ? <div className="text-xs text-muted-foreground">par {b.createdBy.displayName}</div> : null}
              </TableCell>
              <TableCell>{BACKUP_TYPE_LABELS[b.type]}</TableCell>
              <TableCell className="text-right tabular-nums">{formatBytes(b.sizeBytes)}</TableCell>
              <TableCell>
                <Badge variant={BACKUP_STATUS_VARIANTS[b.status]}>
                  {b.status === 'RUNNING' ? <Loader2 className="mr-1 size-3 animate-spin" /> : null}
                  {BACKUP_STATUS_LABELS[b.status]}
                </Badge>
                {!b.fileExists && b.status !== 'FAILED' && b.status !== 'RUNNING' ? (
                  <div className="mt-1 text-xs text-destructive">Fichier absent</div>
                ) : null}
                {b.error ? <div className="mt-1 max-w-64 text-xs text-destructive">{b.error}</div> : null}
                {b.copyError ? <div className="mt-1 max-w-64 text-xs text-warning-foreground">{b.copyError}</div> : null}
                {b.verifiedAt && b.status === 'VERIFIED' ? (
                  <div className="mt-1 text-xs text-muted-foreground">vérifiée {formatRelative(b.verifiedAt)}</div>
                ) : null}
              </TableCell>
              <TableCell>
                <div className="flex justify-end gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onVerify(b)}
                    disabled={!b.fileExists || b.status === 'RUNNING' || b.status === 'FAILED'}
                    title="Vérifier"
                  >
                    <ShieldCheck /> <span className="sr-only">Vérifier</span>
                  </Button>
                  {b.fileExists && b.status !== 'RUNNING' && b.status !== 'FAILED' ? (
                    <Button size="sm" variant="ghost" asChild title="Télécharger">
                      <a href={`/api/backups/${b.id}/download`} download>
                        <Download /> <span className="sr-only">Télécharger</span>
                      </a>
                    </Button>
                  ) : null}
                  {canRestore && b.scope === 'FULL' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onRestore(b)}
                      disabled={!b.restorable}
                      title={b.restorable ? 'Restaurer' : (b.restoreBlockedReason ?? 'Restauration impossible')}
                      data-testid="backup-restore"
                    >
                      <RotateCcw /> <span className="sr-only">Restaurer</span>
                    </Button>
                  ) : null}
                  <Button size="sm" variant="ghost" onClick={() => onDelete(b)} disabled={b.status === 'RUNNING'} title="Supprimer">
                    <Trash2 className="text-destructive" /> <span className="sr-only">Supprimer</span>
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

export default function BackupsPage() {
  const queryClient = useQueryClient();
  const { canAnywhere } = usePermissions();
  const canRestore = canAnywhere(PERMISSIONS.BACKUPS_RESTORE);
  const status = useBackupStatus();
  const backups = useBackups();
  const [creating, setCreating] = useState(false);
  const [verifying, setVerifying] = useState<BackupDto | null>(null);
  const [restoring, setRestoring] = useState<BackupDto | null>(null);
  const [deleting, setDeleting] = useState<BackupDto | null>(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [rescanning, setRescanning] = useState(false);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: backupsKey });
    void queryClient.invalidateQueries({ queryKey: backupStatusKey });
  };

  const createNow = async () => {
    setCreating(true);
    try {
      const b = await api<BackupDto>('/backups', { method: 'POST' });
      toast.success(`Sauvegarde réussie (${formatBytes(b.sizeBytes)})`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setCreating(false);
      refresh();
    }
  };

  const rescan = async () => {
    setRescanning(true);
    try {
      const r = await api<{ added: number; updated: number; imported: number }>('/backups/rescan', { method: 'POST' });
      toast.success(
        r.added + r.imported + r.updated === 0
          ? 'Historique à jour'
          : `${r.added + r.imported} sauvegarde(s) retrouvée(s) dans le dossier`,
      );
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setRescanning(false);
      refresh();
    }
  };

  const data = status.data;

  return (
    <>
      <PageHeader
        title="Sauvegardes"
        description="Sauvegardes de toute la base (restaurables), exports par compétition, restauration."
        actions={
          <>
            <Button onClick={createNow} disabled={creating} data-testid="backup-now">
              {creating ? <Loader2 className="animate-spin" /> : <Archive />}
              {creating ? 'Sauvegarde en cours…' : 'Sauvegarder maintenant'}
            </Button>
            <Button variant="outline" onClick={() => setExporting(true)}>
              <FileJson /> Exporter une compétition
            </Button>
            {canRestore ? (
              <Button variant="outline" onClick={() => setImporting(true)}>
                <Upload /> Ajouter un fichier
              </Button>
            ) : null}
          </>
        }
      />
      <ErrorAlert error={status.error ?? backups.error} />
      {!data ? (
        <LoadingBlock />
      ) : (
        <div className="flex flex-col gap-6">
          {data.alerts.length > 0 ? (
            <div className="flex flex-col gap-2" data-testid="backup-alerts">
              {data.alerts.map((alert) => (
                <Alert key={alert.message} variant={alert.level === 'error' ? 'destructive' : alert.level === 'warning' ? 'warning' : 'info'}>
                  {alert.level === 'info' ? <Info className="size-4" /> : <AlertTriangle className="size-4" />}
                  <AlertDescription>{alert.message}</AlertDescription>
                </Alert>
              ))}
            </div>
          ) : null}
          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>État</CardTitle>
              </CardHeader>
              <CardContent>
                <Row label="Dernière sauvegarde complète réussie">
                  {data.lastSuccess ? (
                    <span data-testid="last-success">
                      {formatDateTime(data.lastSuccess.startedAt)}{' '}
                      <span className="text-xs text-muted-foreground">({formatRelative(data.lastSuccess.startedAt)})</span>
                    </span>
                  ) : (
                    'Aucune'
                  )}
                </Row>
                <Row label="Prochaine sauvegarde automatique">
                  {data.nextAutomaticAt ? formatDateTime(data.nextAutomaticAt) : 'Désactivée'}
                </Row>
                <Row label="Dossier des sauvegardes">
                  <span className="flex flex-col items-end gap-1">
                    <code className="text-xs">{data.directory.path}</code>
                    <DirectoryState check={data.directory} />
                  </span>
                </Row>
                {data.copyDirectory ? (
                  <Row label="Copie supplémentaire">
                    <span className="flex flex-col items-end gap-1">
                      <code className="text-xs">{data.copyDirectory.path}</code>
                      <DirectoryState check={data.copyDirectory} />
                    </span>
                  </Row>
                ) : null}
                <Row label="Outils PostgreSQL">
                  {data.tools.available ? (
                    `pg_dump ${data.tools.version ?? ''}`
                  ) : (
                    <Badge variant="destructive" title={data.tools.error ?? undefined}>
                      Introuvables
                    </Badge>
                  )}
                </Row>
                <Row label="Version de la base">
                  <code className="text-xs">{data.schemaVersion ?? '—'}</code>
                </Row>
              </CardContent>
            </Card>
            <SettingsCard settings={data.settings} onSaved={refresh} />
          </div>
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
              <div>
                <CardTitle>Historique</CardTitle>
                <CardDescription>
                  Une sauvegarde « Avant restauration » est faite automatiquement avant chaque restauration : elle permet de revenir en arrière.
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={rescan} disabled={rescanning} title="Retrouver les sauvegardes présentes dans le dossier">
                {rescanning ? <Loader2 className="animate-spin" /> : <FolderSearch />} Relire le dossier
              </Button>
            </CardHeader>
            <CardContent>
              {backups.data ? (
                <HistoryTable
                  backups={backups.data}
                  canRestore={canRestore}
                  onVerify={setVerifying}
                  onRestore={setRestoring}
                  onDelete={setDeleting}
                />
              ) : (
                <LoadingBlock />
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {verifying ? <VerifyDialog backup={verifying} onClose={() => setVerifying(null)} onDone={refresh} /> : null}
      {restoring ? <RestoreDialog backup={restoring} onClose={() => setRestoring(null)} /> : null}
      {exporting ? (
        <ExportDialog
          onClose={() => setExporting(false)}
          onDone={(b) => {
            setExporting(false);
            toast.success(`Export enregistré : ${b.fileName}`);
            refresh();
          }}
        />
      ) : null}
      {importing ? (
        <ImportDialog
          upload={uploadBackup}
          onClose={() => setImporting(false)}
          onDone={(b) => {
            setImporting(false);
            toast.success(`Fichier ajouté : ${b.fileName}`);
            refresh();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Supprimer cette sauvegarde ?"
        description={
          deleting ? (
            <>
              {backupContentLabel(deleting)} du {formatDateTime(deleting.startedAt)}. Le fichier est effacé du dossier des sauvegardes (la copie
              supplémentaire éventuelle est conservée).
            </>
          ) : null
        }
        confirmLabel="Supprimer"
        destructive
        onConfirm={async () => {
          if (!deleting) return;
          await api(`/backups/${deleting.id}`, { method: 'DELETE' });
          toast.success('Sauvegarde supprimée');
          refresh();
        }}
      />
    </>
  );
}
