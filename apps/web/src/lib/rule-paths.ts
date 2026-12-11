/** Libellés lisibles des emplacements d'erreur dans une version de règlement. */

const FIELD_LABELS: Record<string, string> = {
  version: 'Numéro de version',
  sourceTitle: 'Titre du texte',
  sourceEdition: 'Édition',
  sourceReference: 'Référence',
  effectiveFrom: "Date d'application",
  notes: 'Notes',
  'config.ageCalculationMode': "Calcul de l'âge",
  'config.weighIn.toleranceAboveMaxKg': 'Pesée — tolérance au-dessus du maximum',
  'config.weighIn.toleranceBelowMinKg': 'Pesée — tolérance en dessous du minimum',
};

/** « config.ageCategories.2.code » → « Catégorie d'âge n°3 — code ». */
export function describeConfigPath(path: string): string {
  if (FIELD_LABELS[path]) return FIELD_LABELS[path];
  const match = /^config\.(ageCategories|weightCategories)\.(\d+)\.?(.*)$/.exec(path);
  if (match) {
    const what = match[1] === 'ageCategories' ? "Catégorie d'âge" : 'Catégorie de poids';
    const field: Record<string, string> = {
      code: 'code',
      name: 'nom',
      sex: 'sexe',
      minAge: 'âge minimum',
      maxAge: 'âge maximum',
      ageCategoryCode: "catégorie d'âge",
      minWeightKg: 'poids minimum',
      maxWeightKg: 'poids maximum',
    };
    return `${what} n°${Number(match[2]) + 1}${match[3] ? ` — ${field[match[3]] ?? match[3]}` : ''}`;
  }
  return path;
}
