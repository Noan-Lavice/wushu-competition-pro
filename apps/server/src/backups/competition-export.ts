import type { PrismaClient } from '@wcp/database';

/**
 * Export complet d'une compétition au format JSON (lecture seule, pour
 * archive ou traitement externe). Les tables sont lues par PostgreSQL en JSON
 * et assemblées telles quelles : les nombres décimaux (notes Taolu) gardent
 * leur écriture exacte.
 *
 * Exclus : mots de passe, jetons et empreintes de jetons, appareils et
 * appairages, sessions, fichiers des documents d'athlètes.
 */

export const COMPETITION_EXPORT_FORMAT = 'wushu-competition-pro/export-competition';
export const COMPETITION_EXPORT_VERSION = 1;

/** Comment retrouver les lignes d'une table pour la compétition $1. */
interface TableQuery {
  table: string;
  where: string;
  orderBy?: string;
  /** Colonnes retirées de l'export (secrets). */
  omit?: string[];
}

const IN_MATCHES = 'match_id IN (SELECT id FROM matches WHERE competition_id = $1)';
const IN_PERFORMANCES = 'performance_id IN (SELECT id FROM taolu_performances WHERE competition_id = $1)';

export const COMPETITION_TABLES: TableQuery[] = [
  { table: 'competitions', where: 'id = $1' },
  { table: 'competition_settings', where: 'competition_id = $1', orderBy: 'key' },
  { table: 'age_categories', where: 'competition_id = $1' },
  { table: 'weight_categories', where: 'competition_id = $1' },
  { table: 'categories', where: 'competition_id = $1' },
  { table: 'arenas', where: 'competition_id = $1' },
  { table: 'arena_assignments', where: 'arena_id IN (SELECT id FROM arenas WHERE competition_id = $1)' },
  { table: 'registrations', where: 'competition_id = $1' },
  { table: 'weigh_ins', where: 'competition_id = $1' },
  { table: 'brackets', where: 'competition_id = $1' },
  { table: 'bracket_entries', where: 'bracket_id IN (SELECT id FROM brackets WHERE competition_id = $1)' },
  { table: 'matches', where: 'competition_id = $1' },
  { table: 'match_rounds', where: IN_MATCHES },
  { table: 'match_clock_events', where: IN_MATCHES },
  { table: 'score_events', where: IN_MATCHES },
  { table: 'penalties', where: IN_MATCHES },
  { table: 'judges', where: 'competition_id = $1' },
  { table: 'referees', where: 'competition_id = $1' },
  { table: 'judge_assignments', where: 'competition_id = $1' },
  { table: 'taolu_performances', where: 'competition_id = $1' },
  { table: 'judge_scores', where: IN_PERFORMANCES },
  {
    table: 'score_components',
    where: `judge_score_id IN (SELECT id FROM judge_scores WHERE ${IN_PERFORMANCES})`,
  },
  { table: 'deductions', where: IN_PERFORMANCES },
  { table: 'rankings', where: 'competition_id = $1' },
  {
    table: 'result_revisions',
    where: `entity_id::text IN (
      SELECT id::text FROM matches WHERE competition_id = $1
      UNION SELECT id::text FROM taolu_performances WHERE competition_id = $1
      UNION SELECT id::text FROM rankings WHERE competition_id = $1)`,
  },
  { table: 'public_display_settings', where: 'competition_id = $1', omit: ['access_token_hash'] },
  { table: 'user_roles', where: 'competition_id = $1' },
  { table: 'audit_logs', where: 'competition_id = $1' },
];

/** Données de référence utilisées par la compétition (athlètes, clubs, règlements…). */
export const REFERENCE_TABLES: TableQuery[] = [
  { table: 'athletes', where: 'id IN (SELECT athlete_id FROM registrations WHERE competition_id = $1)' },
  {
    table: 'clubs',
    where: `id IN (
      SELECT club_id FROM registrations WHERE competition_id = $1 AND club_id IS NOT NULL
      UNION SELECT a.club_id FROM athletes a JOIN registrations r ON r.athlete_id = a.id WHERE r.competition_id = $1 AND a.club_id IS NOT NULL
      UNION SELECT club_id FROM rankings WHERE competition_id = $1 AND club_id IS NOT NULL)`,
  },
  // Toutes les fédérations (peu nombreuses) ; $1 reste présent pour une requête uniforme.
  { table: 'federations', where: '$1::uuid IS NOT NULL' },
  {
    table: 'rule_versions',
    where: `id IN (
      SELECT sanda_rule_version_id FROM competitions WHERE id = $1
      UNION SELECT taolu_rule_version_id FROM competitions WHERE id = $1
      UNION SELECT rule_version_id FROM age_categories WHERE competition_id = $1
      UNION SELECT rule_version_id FROM weight_categories WHERE competition_id = $1
      UNION SELECT rule_version_id FROM matches WHERE competition_id = $1
      UNION SELECT rule_version_id FROM taolu_performances WHERE competition_id = $1)`,
  },
  {
    table: 'rule_sets',
    where: `id IN (SELECT rule_set_id FROM rule_versions WHERE id IN (
      SELECT sanda_rule_version_id FROM competitions WHERE id = $1
      UNION SELECT taolu_rule_version_id FROM competitions WHERE id = $1
      UNION SELECT rule_version_id FROM matches WHERE competition_id = $1
      UNION SELECT rule_version_id FROM taolu_performances WHERE competition_id = $1))`,
  },
];

/** Utilisateurs cités (seulement identifiant et nom affiché). */
const USERS_QUERY = `
  SELECT COALESCE(json_agg(json_build_object('id', u.id, 'display_name', u.display_name) ORDER BY u.display_name), '[]'::json)::text AS rows
  FROM users u WHERE u.id IN (
    SELECT user_id FROM user_roles WHERE competition_id = $1
    UNION SELECT user_id FROM judges WHERE competition_id = $1 AND user_id IS NOT NULL
    UNION SELECT user_id FROM referees WHERE competition_id = $1 AND user_id IS NOT NULL
    UNION SELECT actor_user_id FROM audit_logs WHERE competition_id = $1 AND actor_user_id IS NOT NULL
    UNION SELECT result_validated_by_id FROM matches WHERE competition_id = $1 AND result_validated_by_id IS NOT NULL
    UNION SELECT validated_by_id FROM taolu_performances WHERE competition_id = $1 AND validated_by_id IS NOT NULL
    UNION SELECT published_by_id FROM rankings WHERE competition_id = $1 AND published_by_id IS NOT NULL
    UNION SELECT officer_id FROM weigh_ins WHERE competition_id = $1 AND officer_id IS NOT NULL
    UNION SELECT author_user_id FROM score_events WHERE ${IN_MATCHES} AND author_user_id IS NOT NULL
    UNION SELECT author_user_id FROM judge_scores WHERE ${IN_PERFORMANCES} AND author_user_id IS NOT NULL
  )`;

function tableQuery(query: TableQuery): string {
  const row = query.omit && query.omit.length > 0 ? `to_jsonb(t) - ${query.omit.map((c) => `'${c}'`).join(' - ')}` : 'to_jsonb(t)';
  const order = query.orderBy ? `ORDER BY ${query.orderBy}` : 'ORDER BY 1';
  return `SELECT COALESCE(json_agg(x.j), '[]'::json)::text AS rows, COUNT(*)::int AS count
          FROM (SELECT ${row} AS j FROM ${query.table} t WHERE ${query.where} ${order}) x`;
}

export interface CompetitionExportContent {
  json: string;
  counts: Record<string, number>;
}

export async function buildCompetitionExport(
  db: PrismaClient,
  competitionId: string,
  header: Record<string, unknown>,
): Promise<CompetitionExportContent> {
  const counts: Record<string, number> = {};

  // Lecture dans une transaction en lecture seule « repeatable read » : un
  // instantané cohérent même si des saisies arrivent pendant l'export.
  return db.$transaction(
    async (tx) => {
      const client = tx;
      const readTx = async (query: TableQuery): Promise<string> => {
        const rows = await client.$queryRawUnsafe<{ rows: string; count: number }[]>(tableQuery(query), competitionId);
        counts[query.table] = rows[0]?.count ?? 0;
        return rows[0]?.rows ?? '[]';
      };
      const parts: string[] = [];
      for (const query of COMPETITION_TABLES) parts.push(`    ${JSON.stringify(query.table)}: ${await readTx(query)}`);
      const references: string[] = [];
      for (const query of REFERENCE_TABLES) references.push(`    ${JSON.stringify(query.table)}: ${await readTx(query)}`);
      const users = await client.$queryRawUnsafe<{ rows: string }[]>(USERS_QUERY, competitionId);
      references.push(`    "users": ${users[0]?.rows ?? '[]'}`);

      const head = JSON.stringify(
        {
          format: COMPETITION_EXPORT_FORMAT,
          formatVersion: COMPETITION_EXPORT_VERSION,
          ...header,
          counts,
          excluded: [
            'mots de passe, jetons et empreintes de jetons',
            'appareils, appairages et sessions',
            'fichiers des documents des athlètes',
          ],
          notice:
            'Contient des données personnelles (athlètes, officiels) : à conserver en lieu sûr et à supprimer quand elles ne sont plus nécessaires.',
        },
        null,
        2,
      );
      const json = `${head.slice(0, -2)},\n  "tables": {\n${parts.join(',\n')}\n  },\n  "references": {\n${references.join(',\n')}\n  }\n}\n`;
      return { json, counts };
    },
    { isolationLevel: 'RepeatableRead', timeout: 120_000, maxWait: 10_000 },
  );
}
