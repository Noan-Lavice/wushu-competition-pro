/**
 * Lecture des fichiers d'import (CSV ou Excel .xlsx) dans le navigateur.
 * Le fichier ne quitte pas le poste : seules les lignes lues sont envoyées
 * au serveur, qui les revalide.
 */

export interface SheetRecords {
  headers: string[];
  records: Record<string, string>[];
}

/** Convertit une cellule en texte (les dates Excel deviennent AAAA-MM-JJ). */
export function cellToText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    // Excel n'a pas de fuseau : la date lue correspond à minuit UTC.
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'oui' : 'non';
  return String(value).trim();
}

/**
 * Tableau brut → en-têtes + lignes. La première ligne non vide donne les
 * en-têtes ; les lignes entièrement vides sont ignorées. Une colonne sans
 * en-tête est ignorée ; un en-tête répété reçoit un suffixe (« Nom (2) »).
 */
export function tableToRecords(table: readonly (readonly unknown[])[]): SheetRecords {
  const rows = table.map((row) => row.map(cellToText));
  const headerIndex = rows.findIndex((row) => row.some((cell) => cell !== ''));
  if (headerIndex === -1) return { headers: [], records: [] };

  const seen = new Map<string, number>();
  const headers = rows[headerIndex]!.map((raw) => {
    const header = raw.replace(/^﻿/, '').trim();
    if (header === '') return '';
    const count = (seen.get(header) ?? 0) + 1;
    seen.set(header, count);
    return count === 1 ? header : `${header} (${count})`;
  });

  const records: Record<string, string>[] = [];
  for (const row of rows.slice(headerIndex + 1)) {
    if (!row.some((cell) => cell !== '')) continue;
    const record: Record<string, string> = {};
    headers.forEach((header, index) => {
      if (header !== '') record[header] = row[index] ?? '';
    });
    records.push(record);
  }
  return { headers: headers.filter((h) => h !== ''), records };
}

/**
 * Décode un CSV : UTF-8 d'abord, sinon Windows-1252 (encodage par défaut
 * d'Excel en français lorsqu'on enregistre en « CSV (séparateur : point-virgule) »).
 */
export function decodeCsv(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

export async function parseCsvText(text: string): Promise<SheetRecords> {
  const { default: Papa } = await import('papaparse');
  const result = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy', delimitersToGuess: [';', ',', '\t', '|'] });
  return tableToRecords(result.data);
}

export async function readSpreadsheet(file: File): Promise<SheetRecords> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx')) {
    const { readSheet } = await import('read-excel-file/browser');
    // worker: false — la politique de sécurité du serveur n'autorise pas les workers « blob: ».
    const data = await readSheet(file, { worker: false });
    return tableToRecords(data);
  }
  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    return parseCsvText(decodeCsv(await file.arrayBuffer()));
  }
  if (name.endsWith('.xls')) {
    throw new Error('Ancien format Excel (.xls) non pris en charge : enregistrez le fichier en .xlsx ou en CSV.');
  }
  throw new Error('Format non reconnu : utilisez un fichier .xlsx ou .csv.');
}

/** Propose un fichier texte au téléchargement (BOM UTF-8 pour Excel). */
export function downloadText(filename: string, content: string, type = 'text/csv;charset=utf-8'): void {
  const blob = new Blob(['﻿', content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
