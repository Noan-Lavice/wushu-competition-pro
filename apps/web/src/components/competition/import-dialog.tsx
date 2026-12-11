'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CompetitionDto, ImportReportDto } from '@wcp/types';
import { Alert, AlertDescription, AlertTitle } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Checkbox } from '@wcp/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import {
  applyImportMapping,
  IMPORT_COLUMNS,
  type ImportField,
  importTemplateCsv,
  mapImportHeaders,
  REQUIRED_IMPORT_FIELDS,
} from '@wcp/validation';
import { CheckCircle2, Download, FileSpreadsheet, Loader2, ShieldCheck, Upload } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ErrorAlert } from '@/components/common';
import { api } from '@/lib/api';
import { competitionKey } from '@/lib/queries';
import { downloadText, readSpreadsheet, type SheetRecords } from '@/lib/spreadsheet';

const MAX_ROWS = 5000;
const FIELDS = Object.keys(IMPORT_COLUMNS) as ImportField[];

/**
 * Import d'inscriptions : le fichier est lu sur ce poste, les colonnes sont
 * reconnues par leur intitulé, puis le serveur contrôle chaque ligne
 * (contrôle à blanc d'abord, enregistrement ensuite).
 */
export function ImportDialog({ competition, onClose }: { competition: CompetitionDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [fileName, setFileName] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetRecords | null>(null);
  const [readError, setReadError] = useState<unknown>(null);
  const [reading, setReading] = useState(false);
  const [createMissingClubs, setCreateMissingClubs] = useState(true);
  const [skipInvalid, setSkipInvalid] = useState(false);
  const [report, setReport] = useState<ImportReportDto | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(true);

  const mapping = sheet ? mapImportHeaders(sheet.headers) : null;
  const rows = sheet && mapping ? sheet.records.map((record) => applyImportMapping(record, mapping.mapping)) : [];

  const run = useMutation({
    mutationFn: (dryRun: boolean) =>
      api<ImportReportDto>(`/competitions/${competition.id}/imports/registrations`, {
        method: 'POST',
        body: { rows, dryRun, createMissingClubs, skipInvalid },
      }),
    onSuccess: (result) => {
      setReport(result);
      if (result.committed) {
        toast.success(`${result.totals.registrations} inscription(s) importée(s)`);
        void queryClient.invalidateQueries({ queryKey: competitionKey(competition.id) });
        void queryClient.invalidateQueries({ queryKey: ['competitions', 'list'] });
        void queryClient.invalidateQueries({ queryKey: ['athletes'] });
        void queryClient.invalidateQueries({ queryKey: ['clubs'] });
      }
    },
  });

  const onFile = async (file: File | undefined) => {
    setReport(null);
    setReadError(null);
    setSheet(null);
    if (!file) return;
    setFileName(file.name);
    setReading(true);
    try {
      const result = await readSpreadsheet(file);
      if (result.records.length === 0) throw new Error('Le fichier ne contient aucune ligne de données.');
      if (result.records.length > MAX_ROWS) throw new Error(`Trop de lignes (${result.records.length}) : ${MAX_ROWS} au maximum par import.`);
      setSheet(result);
    } catch (e) {
      setReadError(e);
    } finally {
      setReading(false);
    }
  };

  const changeOption = (fn: () => void) => {
    fn();
    setReport(null);
  };

  const blocked = !mapping || mapping.missing.length > 0;
  const canCommit = report?.dryRun && !report.committed && report.totals.ok > 0 && (skipInvalid || report.totals.errors === 0);
  const visibleRows = (report?.rows ?? []).filter((r) => !onlyProblems || r.status === 'ERROR' || r.warnings.length > 0);

  return (
    <Dialog open onOpenChange={(open) => !open && !run.isPending && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Importer des inscriptions</DialogTitle>
          <DialogDescription>
            Fichier Excel (.xlsx) ou CSV, une ligne par inscription, colonnes reconnues par leur intitulé. Le fichier est lu sur
            ce poste ; le serveur contrôle chaque ligne avant tout enregistrement.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-4 py-2 text-sm font-semibold hover:bg-accent">
            <Upload className="size-4" />
            {fileName ? 'Choisir un autre fichier' : 'Choisir un fichier'}
            <input
              type="file"
              accept=".xlsx,.csv,.txt"
              className="sr-only"
              data-testid="import-file"
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
          </label>
          <Button variant="ghost" onClick={() => downloadText('modele-inscriptions.csv', importTemplateCsv())}>
            <Download /> Modèle CSV
          </Button>
          {fileName ? (
            <span className="flex items-center gap-1 text-sm text-muted-foreground">
              <FileSpreadsheet className="size-4" /> {fileName}
              {sheet ? ` · ${sheet.records.length} ligne(s)` : ''}
            </span>
          ) : null}
        </div>
        {reading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Lecture du fichier…
          </p>
        ) : null}
        <ErrorAlert error={readError} title="Fichier illisible" />

        {mapping ? (
          <section className="flex flex-col gap-2">
            <h4 className="text-sm font-semibold">Colonnes reconnues</h4>
            <div className="flex flex-wrap gap-1.5">
              {FIELDS.map((field) => {
                const header = mapping.mapping[field];
                const required = REQUIRED_IMPORT_FIELDS.includes(field);
                return (
                  <Badge key={field} variant={header ? 'success' : required ? 'destructive' : 'outline'} title={header ? `Colonne « ${header} »` : undefined}>
                    {IMPORT_COLUMNS[field].label}
                    {header ? '' : required ? ' : absente' : ' : absente (facultative)'}
                  </Badge>
                );
              })}
            </div>
            {mapping.ignored.length ? (
              <p className="text-xs text-muted-foreground">Colonnes ignorées : {mapping.ignored.join(', ')}</p>
            ) : null}
            {mapping.missing.length ? (
              <Alert variant="destructive">
                <AlertTitle>Colonnes obligatoires absentes</AlertTitle>
                <AlertDescription>
                  Ajoutez au fichier : {mapping.missing.map((f) => IMPORT_COLUMNS[f].label).join(', ')}. Utilisez le modèle CSV
                  pour les intitulés attendus.
                </AlertDescription>
              </Alert>
            ) : null}
          </section>
        ) : null}

        {mapping && !blocked ? (
          <section className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={createMissingClubs} onChange={(e) => changeOption(() => setCreateMissingClubs(e.target.checked))} />
              Créer les clubs absents de la base (sinon : ligne en erreur)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={skipInvalid} onChange={(e) => changeOption(() => setSkipInvalid(e.target.checked))} />
              Importer les lignes correctes même si d&apos;autres sont en erreur (sinon : rien n&apos;est importé tant qu&apos;une
              ligne est en erreur)
            </label>
          </section>
        ) : null}

        <ErrorAlert error={run.error} />

        {report ? (
          <section className="flex flex-col gap-3">
            {report.committed ? (
              <Alert variant="info">
                <CheckCircle2 className="size-4" />
                <AlertTitle>Import enregistré</AlertTitle>
                <AlertDescription>
                  {report.totals.registrations} inscription(s), {report.totals.newAthletes} nouvel(s) athlète(s),{' '}
                  {report.totals.newClubs} nouveau(x) club(s).
                  {report.totals.errors ? ` ${report.totals.errors} ligne(s) en erreur non importée(s).` : ''}
                </AlertDescription>
              </Alert>
            ) : (
              <Alert variant={report.totals.errors ? 'warning' : 'info'}>
                <ShieldCheck className="size-4" />
                <AlertTitle>Contrôle terminé — rien n&apos;est encore enregistré</AlertTitle>
                <AlertDescription>
                  {report.totals.ok} ligne(s) correcte(s) sur {report.totals.rows}, {report.totals.errors} en erreur. À créer :{' '}
                  {report.totals.newAthletes} athlète(s), {report.totals.newClubs} club(s).
                  {report.totals.errors && !skipInvalid
                    ? ' Corrigez le fichier, ou cochez l’option pour importer seulement les lignes correctes.'
                    : ''}
                </AlertDescription>
              </Alert>
            )}
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
              Afficher seulement les lignes en erreur ou avec avertissement
            </label>
            <div className="max-h-80 overflow-y-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">Ligne</TableHead>
                    <TableHead className="w-24">Résultat</TableHead>
                    <TableHead>Inscription</TableHead>
                    <TableHead>Erreurs et avertissements</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleRows.map((row) => (
                    <TableRow key={row.row}>
                      <TableCell className="tabular-nums">{row.row}</TableCell>
                      <TableCell>
                        <Badge variant={row.status === 'OK' ? 'success' : 'destructive'}>{row.status === 'OK' ? 'OK' : 'Erreur'}</Badge>
                      </TableCell>
                      <TableCell className="text-sm">
                        {row.summary ?? '—'}
                        {row.athlete === 'NEW' ? <span className="text-xs text-muted-foreground"> · nouvel athlète</span> : null}
                        {row.club === 'NEW' ? <span className="text-xs text-muted-foreground"> · nouveau club</span> : null}
                      </TableCell>
                      <TableCell className="text-sm">
                        {row.errors.map((e) => (
                          <div key={e} className="text-destructive">
                            {e}
                          </div>
                        ))}
                        {row.warnings.map((w) => (
                          <div key={w} className="text-warning-foreground">
                            {w}
                          </div>
                        ))}
                      </TableCell>
                    </TableRow>
                  ))}
                  {visibleRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="py-6 text-center text-sm text-muted-foreground">
                        Aucune ligne à signaler.
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
          </section>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={run.isPending}>
            {report?.committed ? 'Terminer' : 'Annuler'}
          </Button>
          {!report?.committed ? (
            <>
              <Button variant="outline" disabled={blocked || run.isPending} onClick={() => run.mutate(true)}>
                {run.isPending && run.variables === true ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
                Contrôler le fichier
              </Button>
              <Button disabled={!canCommit || run.isPending} onClick={() => run.mutate(false)}>
                {run.isPending && run.variables === false ? <Loader2 className="animate-spin" /> : <Upload />}
                Importer {report?.dryRun ? `${report.totals.ok} ligne(s)` : ''}
              </Button>
            </>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
