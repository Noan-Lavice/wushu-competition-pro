import type { SqlDatabase } from '@wcp/sync';
// Version asm.js de SQLite (sans fichier .wasm à charger) : même moteur SQL que sur mobile.
import initSqlJs from 'sql.js/dist/sql-asm.js';

const STORAGE_KEY = 'wcp-officiels.db';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Version navigateur (tests automatisés uniquement) : SQLite en mémoire,
 * recopiée dans localStorage après chaque écriture pour survivre à un
 * rechargement de la page, comme la base de l'application survit à sa fermeture.
 */
export async function openAppDatabase(): Promise<SqlDatabase> {
  const SQL = await initSqlJs();
  const saved = globalThis.localStorage?.getItem(STORAGE_KEY);
  const db = saved ? new SQL.Database(fromBase64(saved)) : new SQL.Database();
  const persist = () => globalThis.localStorage?.setItem(STORAGE_KEY, toBase64(db.export()));
  return {
    async exec(sql) {
      db.exec(sql);
      persist();
    },
    async run(sql, params = []) {
      db.run(sql, [...params]);
      const changes = db.getRowsModified();
      persist();
      return { changes };
    },
    async all<T>(sql: string, params: readonly (string | number | null)[] = []) {
      const statement = db.prepare(sql);
      statement.bind([...params]);
      const rows: T[] = [];
      while (statement.step()) rows.push(statement.getAsObject() as T);
      statement.free();
      return rows;
    },
  };
}
