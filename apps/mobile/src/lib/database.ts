import type { SqlDatabase } from '@wcp/sync';
import * as SQLite from 'expo-sqlite';

/** Base SQLite locale de l'appareil (file d'attente des saisies et journal). */
export async function openAppDatabase(): Promise<SqlDatabase> {
  const db = await SQLite.openDatabaseAsync('wcp-officiels.db');
  await db.execAsync('PRAGMA journal_mode = WAL;');
  return {
    async exec(sql) {
      await db.execAsync(sql);
    },
    async run(sql, params = []) {
      const result = await db.runAsync(sql, [...params]);
      return { changes: result.changes };
    },
    async all<T>(sql: string, params: readonly (string | number | null)[] = []) {
      return db.getAllAsync<T>(sql, [...params]);
    },
  };
}
