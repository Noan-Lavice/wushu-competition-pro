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
  'config.sanda.timing.roundsCount': 'Sanda — nombre de rounds',
  'config.sanda.timing.roundDurationSec': 'Sanda — durée d’un round',
  'config.sanda.timing.restDurationSec': 'Sanda — durée du repos',
  'config.sanda.judging.mode': 'Sanda — feuilles de jugement',
  'config.sanda.judging.judgesCount': 'Sanda — nombre de juges de côté',
  'config.sanda.decision.unit': 'Sanda — le combat se gagne',
  'config.sanda.decision.voteRule': 'Sanda — règle de vote',
  'config.sanda.decision.roundsToWin': 'Sanda — rounds gagnés pour la victoire',
  'config.sanda.decision.extraRounds': 'Sanda — rounds supplémentaires',
  'config.sanda.bracket.thirdPlace': 'Sanda — 3e place',
  'config.taolu': 'Taolu — règles de notation',
  'config.taolu.panels': 'Taolu — groupes de juges',
  'config.taolu.headJudge.required': 'Taolu — juge-arbitre obligatoire',
  'config.taolu.final.rounding.decimals': 'Taolu — note finale, décimales',
  'config.taolu.final.rounding.mode': 'Taolu — note finale, arrondi',
  'config.taolu.final.minimum': 'Taolu — note finale minimale',
  'config.taolu.ranking.unresolvedTie': 'Taolu — égalité qui subsiste',
};

const TAOLU_PANEL_FIELDS: Record<string, string> = {
  code: 'code',
  label: 'libellé',
  judgesCount: 'nombre de juges',
  entry: 'saisie des juges',
  minScore: 'note minimale',
  maxScore: 'note maximale',
  step: 'pas de saisie',
  aggregation: 'calcul',
  dropHighest: 'notes hautes exclues',
  dropLowest: 'notes basses exclues',
  agreementMin: 'accord des juges',
  'rounding.decimals': 'décimales',
  'rounding.mode': 'arrondi',
  weight: 'coefficient',
  components: 'composantes',
  deductionTypes: 'déductions',
};

const SANDA_EVENT_FIELDS: Record<string, string> = {
  code: 'code',
  label: 'libellé',
  kind: 'nature',
  enteredBy: 'saisi par',
  points: 'points',
  beneficiary: 'points attribués',
  'limit.atCount': 'limite — nombre',
  'limit.per': 'limite — période',
  'limit.outcome': 'limite — conséquence',
};

const SANDA_OVERRIDE_FIELDS: Record<string, string> = {
  ageCategoryCode: "catégorie d'âge",
  roundsCount: 'nombre de rounds',
  roundDurationSec: 'durée d’un round',
  restDurationSec: 'durée du repos',
};

/** Messages de validation plus parlants pour un formulaire. */
export function friendlyIssueMessage(message: string): string {
  if (message.startsWith('Entrée invalide : nombre attendu')) return 'nombre requis';
  if (message.startsWith('Option invalide')) return 'choix requis';
  return message;
}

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
  const sanda = /^config\.sanda\.(eventTypes|timingOverrides|decision\.roundTieBreakers|decision\.matchTieBreakers)\.(\d+)\.?(.*)$/.exec(path);
  if (sanda) {
    const n = Number(sanda[2]) + 1;
    if (sanda[1] === 'eventTypes') return `Sanda — événement n°${n}${sanda[3] ? ` — ${SANDA_EVENT_FIELDS[sanda[3]] ?? sanda[3]}` : ''}`;
    if (sanda[1] === 'timingOverrides') return `Sanda — durées par âge n°${n}${sanda[3] ? ` — ${SANDA_OVERRIDE_FIELDS[sanda[3]] ?? sanda[3]}` : ''}`;
    const which = sanda[1].endsWith('roundTieBreakers') ? 'départage d’un round' : 'départage du combat';
    return `Sanda — ${which} n°${n}`;
  }
  const panel = /^config\.taolu\.panels\.(\d+)\.?(.*)$/.exec(path);
  if (panel) {
    const rest = panel[2] ?? '';
    const sub = /^(components|deductionTypes)\.(\d+)\.(.*)$/.exec(rest);
    const field = sub
      ? `${sub[1] === 'components' ? 'composante' : 'déduction'} n°${Number(sub[2]) + 1} — ${sub[3] === 'value' ? 'valeur' : sub[3] === 'label' ? 'libellé' : sub[3]}`
      : (TAOLU_PANEL_FIELDS[rest] ?? rest);
    return `Taolu — groupe de juges n°${Number(panel[1]) + 1}${field ? ` — ${field}` : ''}`;
  }
  const taolu = /^config\.taolu\.(headDeductionTypes|ranking\.tieBreakers)\.(\d+)\.?(.*)$/.exec(path);
  if (taolu) {
    const n = Number(taolu[2]) + 1;
    return taolu[1] === 'headDeductionTypes' ? `Taolu — déduction du juge-arbitre n°${n}${taolu[3] ? ` — ${taolu[3]}` : ''}` : `Taolu — critère de départage n°${n}`;
  }
  if (path.startsWith('config.taolu')) return `Taolu (${path.slice('config.taolu.'.length) || 'règles'})`;
  if (path.startsWith('config.sanda')) return `Sanda (${path.slice('config.sanda.'.length) || 'règles'})`;
  return path;
}
