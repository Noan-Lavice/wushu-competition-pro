import { DatabaseSync } from 'node:sqlite';
import type { SqlDatabase, SqlValue } from './storage.js';

/**
 * Adaptateur node:sqlite (Node 22+) de l'interface SqlDatabase. Sert aux tests
 * et aux appareils simulés ; l'application mobile utilise expo-sqlite.
 */
export function openNodeSqlite(path = ':memory:'): SqlDatabase & { close(): void } {
  const db = new DatabaseSync(path);
  return {
    async exec(sql) {
      db.exec(sql);
    },
    async run(sql, params: readonly SqlValue[] = []) {
      const result = db.prepare(sql).run(...params);
      return { changes: Number(result.changes) };
    },
    async all<T>(sql: string, params: readonly SqlValue[] = []) {
      return db.prepare(sql).all(...params) as T[];
    },
    close() {
      db.close();
    },
  };
}
