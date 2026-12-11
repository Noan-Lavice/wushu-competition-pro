import { decimalKgSchema } from '@wcp/rules-engine';
import { z } from 'zod';
import { optionalText } from './common.js';
import { countryCodeSchema } from './competitions.js';

/**
 * Import des inscriptions depuis un fichier CSV ou Excel.
 *
 * Le fichier est lu dans le navigateur (aucun envoi de fichier brut au
 * serveur) ; chaque ligne est transmise sous forme d'objet « colonne → texte ».
 * Le serveur revalide tout, ligne par ligne, et renvoie un rapport.
 */

/** Colonnes reconnues, avec les intitulés acceptés (sans accents ni casse). */
export const IMPORT_COLUMNS = {
  lastName: { label: 'Nom', aliases: ['nom', 'nom de famille', 'last name', 'lastname'] },
  firstName: { label: 'Prénom', aliases: ['prenom', 'first name', 'firstname'] },
  birthDate: { label: 'Date de naissance', aliases: ['date de naissance', 'naissance', 'date naissance', 'birth date', 'birthdate', 'ddn'] },
  sex: { label: 'Sexe', aliases: ['sexe', 'genre', 'sex'] },
  club: { label: 'Club', aliases: ['club'] },
  licenseNumber: { label: 'Licence', aliases: ['licence', 'numero de licence', 'n licence', 'license', 'license number'] },
  nationality: { label: 'Nationalité', aliases: ['nationalite', 'nationality', 'pays'] },
  categoryCode: { label: 'Catégorie', aliases: ['categorie', 'code categorie', 'category'] },
  declaredWeightKg: { label: 'Poids déclaré', aliases: ['poids', 'poids declare', 'weight'] },
} as const;

export type ImportField = keyof typeof IMPORT_COLUMNS;
export const REQUIRED_IMPORT_FIELDS: readonly ImportField[] = ['lastName', 'firstName', 'birthDate', 'sex', 'categoryCode'];

export function normalizeHeader(header: string): string {
  return header
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[°º.:_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Associe chaque colonne du fichier à un champ connu. */
export function mapImportHeaders(headers: readonly string[]): {
  mapping: Partial<Record<ImportField, string>>;
  missing: ImportField[];
  ignored: string[];
} {
  const mapping: Partial<Record<ImportField, string>> = {};
  const ignored: string[] = [];
  for (const header of headers) {
    const normalized = normalizeHeader(header);
    const field = (Object.keys(IMPORT_COLUMNS) as ImportField[]).find(
      (key) => !mapping[key] && (IMPORT_COLUMNS[key].aliases as readonly string[]).includes(normalized),
    );
    if (field) mapping[field] = header;
    else if (header.trim() !== '') ignored.push(header);
  }
  const missing = REQUIRED_IMPORT_FIELDS.filter((field) => !mapping[field]);
  return { mapping, missing, ignored };
}

/** Convertit JJ/MM/AAAA, JJ-MM-AAAA, JJ.MM.AAAA ou AAAA-MM-JJ en AAAA-MM-JJ. */
export function parseFlexibleDate(value: string): string | null {
  const text = value.trim();
  let year: number;
  let month: number;
  let day: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (match) {
    [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else {
    match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
    if (!match) return null;
    [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  }
  const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || !date.toISOString().startsWith(iso)) return null;
  return iso;
}

export function parseSex(value: string): 'MALE' | 'FEMALE' | null {
  const text = normalizeHeader(value);
  if (['m', 'h', 'homme', 'masculin', 'male', 'garcon'].includes(text)) return 'MALE';
  if (['f', 'femme', 'feminin', 'female', 'fille'].includes(text)) return 'FEMALE';
  return null;
}

const text = (max: number) => z.preprocess((v) => (v == null ? '' : String(v)), z.string().trim().max(max));

/** Une ligne d'import, après association des colonnes. */
export const importRowSchema = z.object({
  lastName: text(100).pipe(z.string().min(1, { message: 'Nom manquant' })),
  firstName: text(100).pipe(z.string().min(1, { message: 'Prénom manquant' })),
  birthDate: text(20).transform((value, ctx) => {
    const iso = parseFlexibleDate(value);
    if (!iso) {
      ctx.addIssue({ code: 'custom', message: `Date de naissance illisible : « ${value} » (attendu JJ/MM/AAAA)` });
      return z.NEVER;
    }
    return iso;
  }),
  sex: text(20).transform((value, ctx) => {
    const sex = parseSex(value);
    if (!sex) {
      ctx.addIssue({ code: 'custom', message: `Sexe illisible : « ${value} » (attendu M ou F)` });
      return z.NEVER;
    }
    return sex;
  }),
  club: z.preprocess((v) => (v == null ? undefined : String(v)), optionalText(200)),
  licenseNumber: z.preprocess((v) => (v == null ? undefined : String(v)), optionalText(60)),
  nationality: z.preprocess(
    (v) => (v == null || String(v).trim() === '' ? undefined : String(v)),
    countryCodeSchema.optional(),
  ),
  categoryCode: text(40).pipe(z.string().min(1, { message: 'Catégorie manquante' })),
  declaredWeightKg: z.preprocess(
    (v) => (v == null || String(v).trim() === '' ? undefined : String(v)),
    decimalKgSchema.optional(),
  ),
});
export type ImportRow = z.infer<typeof importRowSchema>;

export const importRegistrationsSchema = z.object({
  rows: z.array(z.record(z.string(), z.unknown())).min(1, { message: 'Le fichier ne contient aucune ligne' }).max(5000),
  /** true : contrôle seulement, rien n'est enregistré. */
  dryRun: z.boolean(),
  /** Créer les clubs absents de la base (sinon : ligne en erreur). */
  createMissingClubs: z.boolean().default(true),
  /** false : rien n'est enregistré si une seule ligne est en erreur. */
  skipInvalid: z.boolean().default(false),
});
export type ImportRegistrationsInput = z.infer<typeof importRegistrationsSchema>;

/** Convertit une ligne brute (en-têtes du fichier) en ligne de champs connus. */
export function applyImportMapping(
  record: Record<string, unknown>,
  mapping: Partial<Record<ImportField, string>>,
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const [field, header] of Object.entries(mapping)) {
    if (header !== undefined) row[field] = record[header];
  }
  return row;
}

/** Modèle CSV proposé au téléchargement (séparateur point-virgule, comme Excel en français). */
export function importTemplateCsv(): string {
  const headers = (Object.keys(IMPORT_COLUMNS) as ImportField[]).map((key) => IMPORT_COLUMNS[key].label);
  return `${headers.join(';')}\n`;
}
