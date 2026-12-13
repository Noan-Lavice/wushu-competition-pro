'use client';

import { useQuery } from '@tanstack/react-query';
import type { BackupDto, BackupVerificationDto, CompetitionDto, Paginated, RestoreResultDto } from '@wcp/types';
import { Alert, AlertDescription, AlertTitle } from '@wcp/ui/alert';
import { Button } from '@wcp/ui/button';
import { Checkbox } from '@wcp/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Label } from '@wcp/ui/label';
import { Select } from '@wcp/ui/select';
import { CheckCircle2, Loader2, ShieldAlert, XCircle } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { ErrorAlert, Field } from '@/components/common';
import { api } from '@/lib/api';
import { backupContentLabel, formatBytes } from '@/lib/backups';
import { formatDateTime } from '@/lib/format';

const COUNT_LABELS: Record<string, string> = {
  competitions: 'compétitions',
  athletes: 'athlètes',
  clubs: 'clubs',
  registrations: 'inscriptions',
  matches: 'combats',
  taolu_performances: 'passages Taolu',
  users: 'comptes',
};

/** Vérification d'une sauvegarde, avec restauration d'essai facultative. */
export function VerifyDialog({ backup, onClose, onDone }: { backup: BackupDto; onClose: () => void; onDone: () => void }) {
  const [trial, setTrial] = useState(backup.scope === 'FULL');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<BackupVerificationDto | null>(null);

  const run = async () => {
    setPending(true);
    setError(null);
    try {
      const r = await api<BackupVerificationDto>(`/backups/${backup.id}/verify`, { method: 'POST', body: { trialRestore: trial } });
      setResult(r);
      onDone();
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Vérifier la sauvegarde</DialogTitle>
          <DialogDescription>
            {backupContentLabel(backup)} du {formatDateTime(backup.startedAt)} ({formatBytes(backup.sizeBytes)}). Les données en service ne
            sont pas touchées.
          </DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="flex flex-col gap-3 text-sm" data-testid="verify-result">
            {result.problems.length === 0 ? (
              <Alert variant="info">
                <CheckCircle2 className="size-4 text-success" />
                <AlertTitle>Sauvegarde intacte</AlertTitle>
                <AlertDescription>
                  Empreinte {result.checksumOk ? 'identique' : 'non contrôlée'}
                  {result.entries !== null ? `, ${result.entries} éléments lus` : ''}.
                </AlertDescription>
              </Alert>
            ) : (
              <Alert variant="destructive">
                <XCircle className="size-4" />
                <AlertTitle>Problèmes détectés</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-4">
                    {result.problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            {result.trialRestore?.ok ? (
              <div className="rounded-md border bg-muted/40 p-3">
                <div className="font-medium">
                  Restauration d&apos;essai réussie en {(result.trialRestore.durationMs / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s
                </div>
                <div className="mt-1 text-muted-foreground">
                  {Object.entries(result.trialRestore.counts)
                    .map(([table, n]) => `${n} ${COUNT_LABELS[table] ?? table}`)
                    .join(' · ')}
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-3 text-sm">
            <p>La vérification recalcule l&apos;empreinte du fichier et relit toutes ses données.</p>
            {backup.scope === 'FULL' ? (
              <label className="flex items-start gap-2">
                <Checkbox checked={trial} onChange={(e) => setTrial(e.target.checked)} className="mt-0.5" data-testid="verify-trial" />
                <span>
                  Faire aussi une <strong>restauration d&apos;essai</strong> dans une base temporaire, supprimée ensuite (preuve que la
                  sauvegarde se restaure).
                </span>
              </label>
            ) : null}
          </div>
        )}
        <ErrorAlert error={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Fermer
          </Button>
          {result ? null : (
            <Button onClick={run} disabled={pending} data-testid="verify-run">
              {pending ? <Loader2 className="animate-spin" /> : null}
              Vérifier
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Restauration : remplace toutes les données, confirmation par mot recopié. */
export function RestoreDialog({ backup, onClose }: { backup: BackupDto; onClose: () => void }) {
  const [word, setWord] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<RestoreResultDto | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      setResult(await api<RestoreResultDto>(`/backups/${backup.id}/restore`, { method: 'POST', body: { confirmation: word } }));
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  };

  if (result) {
    return (
      <Dialog open onOpenChange={() => window.location.assign('/login/')}>
        <DialogContent className="max-w-lg" data-testid="restore-done">
          <DialogHeader>
            <DialogTitle>Restauration terminée</DialogTitle>
            <DialogDescription>
              Les données sont revenues à l&apos;état du {formatDateTime(backup.startedAt)}
              {result.migrationsApplied.length > 0 ? ', puis mises à jour pour cette version du logiciel' : ''}. Toutes les sessions ont
              été fermées : chacun doit se reconnecter, appareils des officiels compris.
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            L&apos;état d&apos;avant la restauration a été sauvegardé (« Avant restauration » dans l&apos;historique) : il permet de revenir en
            arrière.
          </p>
          <DialogFooter>
            <Button onClick={() => window.location.assign('/login/')}>Se reconnecter</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="max-w-lg">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Restaurer cette sauvegarde ?</DialogTitle>
            <DialogDescription>
              Sauvegarde du {formatDateTime(backup.startedAt)} ({formatBytes(backup.sizeBytes)}).
            </DialogDescription>
          </DialogHeader>
          <Alert variant="warning">
            <ShieldAlert className="size-4" />
            <AlertTitle>Toutes les données actuelles seront remplacées</AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4">
                <li>Ce qui a été saisi depuis cette sauvegarde disparaît (une sauvegarde de sécurité est faite juste avant).</li>
                <li>Le serveur est indisponible pendant l&apos;opération ; les appareils gardent leurs saisies en attente.</li>
                <li>Tout le monde est déconnecté ; les chronomètres en cours sont mis en pause.</li>
              </ul>
            </AlertDescription>
          </Alert>
          <Field label="Pour confirmer, recopiez le mot RESTAURER" htmlFor="restore-confirmation">
            <Input
              id="restore-confirmation"
              value={word}
              onChange={(e) => setWord(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              disabled={pending}
            />
          </Field>
          <ErrorAlert error={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Annuler
            </Button>
            <Button type="submit" variant="destructive" disabled={pending || word !== 'RESTAURER'} data-testid="restore-confirm">
              {pending ? <Loader2 className="animate-spin" /> : null}
              {pending ? 'Restauration en cours…' : 'Restaurer'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Export JSON d'une compétition. */
export function ExportDialog({ onClose, onDone }: { onClose: () => void; onDone: (backup: BackupDto) => void }) {
  const competitions = useQuery({
    queryKey: ['competitions', 'export-picker'],
    queryFn: () => api<Paginated<CompetitionDto>>('/competitions', { query: { page: 1, pageSize: 100 } }),
  });
  const [competitionId, setCompetitionId] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      onDone(await api<BackupDto>('/backups/competition-export', { method: 'POST', body: { competitionId } }));
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="max-w-lg">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Exporter une compétition</DialogTitle>
            <DialogDescription>
              Fichier JSON complet (inscriptions, pesées, combats, passages, notes, classements, journal) pour l&apos;archive. Il ne se
              restaure pas : pour revenir en arrière, utilisez une sauvegarde complète.
            </DialogDescription>
          </DialogHeader>
          <Field label="Compétition" htmlFor="export-competition">
            <Select id="export-competition" value={competitionId} onChange={(e) => setCompetitionId(e.target.value)} disabled={pending}>
              <option value="">Choisir…</option>
              {(competitions.data?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <p className="text-xs text-muted-foreground">
            Le fichier contient des données personnelles (athlètes, officiels) : conservez-le en lieu sûr. Mots de passe, jetons et
            appareils ne sont pas exportés.
          </p>
          <ErrorAlert error={error ?? competitions.error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Annuler
            </Button>
            <Button type="submit" disabled={pending || !competitionId}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              Exporter
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Ajout d'une sauvegarde complète venant d'un autre poste (clé USB…). */
export function ImportDialog({
  onClose,
  onDone,
  upload,
}: {
  onClose: () => void;
  onDone: (backup: BackupDto) => void;
  upload: (file: File) => Promise<BackupDto>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return;
    setPending(true);
    setError(null);
    try {
      onDone(await upload(file));
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="max-w-lg">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Ajouter un fichier de sauvegarde</DialogTitle>
            <DialogDescription>
              Fichier <code>.dump</code> d&apos;une sauvegarde complète (par exemple copié sur une clé USB depuis un autre ordinateur). Il est
              contrôlé puis rangé dans le dossier des sauvegardes ; rien n&apos;est restauré à ce stade.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="import-file">Fichier</Label>
            <Input id="import-file" type="file" accept=".dump" onChange={(e) => setFile(e.target.files?.[0] ?? null)} disabled={pending} />
          </div>
          <ErrorAlert error={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Annuler
            </Button>
            <Button type="submit" disabled={pending || !file}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              Ajouter
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
