/**
 * Accès minimal à une base SQLite, pour que la file d'attente fonctionne avec
 * expo-sqlite (application mobile) comme avec node:sqlite (tests).
 */
export type SqlValue = string | number | null;

export interface SqlDatabase {
  /** Exécute une ou plusieurs instructions sans paramètres. */
  exec(sql: string): Promise<void>;
  /** Exécute une instruction et renvoie le nombre de lignes modifiées. */
  run(sql: string, params?: readonly SqlValue[]): Promise<{ changes: number }>;
  /** Exécute une requête et renvoie toutes les lignes. */
  all<T>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
}

/** Version du schéma local, enregistrée dans PRAGMA user_version. */
export const OUTBOX_SCHEMA_VERSION = 1;

const MIGRATIONS: Record<number, string> = {
  1: `
    CREATE TABLE IF NOT EXISTS outbox (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      client_event_id TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL,
      competition_id TEXT NOT NULL,
      target_id TEXT NOT NULL,
      server_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      summary TEXT NOT NULL,
      event TEXT NOT NULL,
      status TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      confirmed_at TEXT,
      next_attempt_at TEXT,
      acknowledged INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS outbox_status_idx ON outbox (status, user_id, seq);
    CREATE TABLE IF NOT EXISTS sync_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      level TEXT NOT NULL,
      message TEXT NOT NULL,
      client_event_id TEXT
    );
  `,
};

/** Crée ou met à jour les tables locales. Sans effet si elles sont déjà à jour. */
export async function migrateOutbox(db: SqlDatabase): Promise<void> {
  const rows = await db.all<{ user_version: number }>('PRAGMA user_version');
  let version = rows[0]?.user_version ?? 0;
  while (version < OUTBOX_SCHEMA_VERSION) {
    const next = version + 1;
    const sql = MIGRATIONS[next];
    if (!sql) throw new Error(`Migration locale ${next} introuvable`);
    await db.exec(sql);
    await db.exec(`PRAGMA user_version = ${next}`);
    version = next;
  }
}
