import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** Paramètres de connexion extraits de DATABASE_URL. */
export interface PgConnection {
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
  /** Schéma de l'application (paramètre Prisma `schema`, public par défaut). */
  schema: string;
}

export function parseDatabaseUrl(url: string): PgConnection {
  const parsed = new URL(url);
  return {
    host: parsed.hostname || 'localhost',
    port: parsed.port || '5432',
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
    schema: parsed.searchParams.get('schema') || 'public',
  };
}

/**
 * Variables d'environnement lues par les outils PostgreSQL : le mot de passe
 * ne passe jamais sur la ligne de commande (visible dans la liste des processus).
 */
export function pgEnv(connection: PgConnection, database = connection.database): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PGHOST: connection.host,
    PGPORT: connection.port,
    PGUSER: connection.user,
    PGPASSWORD: connection.password,
    PGDATABASE: database,
    PGAPPNAME: 'wushu-competition-pro-sauvegarde',
    PGCONNECT_TIMEOUT: '10',
  };
}

/** Identifiant SQL entre guillemets (noms de schéma et de base). */
export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export class PgToolError extends Error {
  constructor(
    message: string,
    readonly stderr: string,
  ) {
    super(message);
    this.name = 'PgToolError';
  }
}

/** Dernières lignes utiles d'une sortie d'erreur PostgreSQL, pour l'utilisateur. */
export function summarizeStderr(stderr: string, max = 600): string {
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('pg_restore: warning: errors ignored'));
  const text = lines.slice(-4).join(' · ');
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/**
 * Lancement des outils pg_dump / pg_restore livrés avec PostgreSQL. Sous
 * Windows, le paquet installé les fournit (PG_BIN_DIR) ; sinon ils sont
 * cherchés dans le PATH.
 */
export class PgTools {
  constructor(private readonly binDir: string | null) {}

  command(name: 'pg_dump' | 'pg_restore' | 'psql'): string {
    if (!this.binDir) return name;
    const exe = process.platform === 'win32' ? `${name}.exe` : name;
    return join(this.binDir, exe);
  }

  /** Vérifie la présence des outils et renvoie la version de pg_dump. */
  async version(): Promise<{ available: boolean; version: string | null; error: string | null }> {
    for (const tool of ['pg_dump', 'pg_restore'] as const) {
      const cmd = this.command(tool);
      if (this.binDir && !existsSync(cmd)) {
        return { available: false, version: null, error: `${tool} introuvable dans ${this.binDir}` };
      }
    }
    try {
      const dump = await this.run('pg_dump', ['--version'], { timeoutMs: 10_000 });
      await this.run('pg_restore', ['--version'], { timeoutMs: 10_000 });
      return { available: true, version: dump.stdout.trim().replace(/^pg_dump \(PostgreSQL\)\s*/, ''), error: null };
    } catch (error) {
      return { available: false, version: null, error: error instanceof Error ? error.message : String(error) };
    }
  }

  run(
    tool: 'pg_dump' | 'pg_restore' | 'psql',
    args: string[],
    options: { env?: NodeJS.ProcessEnv; timeoutMs?: number; maxOutputBytes?: number } = {},
  ): Promise<RunResult> {
    const maxOutput = options.maxOutputBytes ?? 8 * 1024 * 1024;
    return new Promise((resolve, reject) => {
      const child = spawn(this.command(tool), args, {
        env: options.env ?? process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      let stdout = '';
      let stderr = '';
      let killedByTimeout = false;
      const timer = options.timeoutMs
        ? setTimeout(() => {
            killedByTimeout = true;
            child.kill();
          }, options.timeoutMs)
        : null;
      child.stdout.on('data', (chunk: Buffer) => {
        if (stdout.length < maxOutput) stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk: Buffer) => {
        if (stderr.length < 256 * 1024) stderr += chunk.toString('utf8');
      });
      child.on('error', (error: NodeJS.ErrnoException) => {
        if (timer) clearTimeout(timer);
        reject(
          new PgToolError(
            error.code === 'ENOENT'
              ? `Outil ${tool} introuvable. Vérifiez l'installation de PostgreSQL (réglage PG_BIN_DIR).`
              : `Impossible de lancer ${tool} : ${error.message}`,
            '',
          ),
        );
      });
      child.on('close', (code) => {
        if (timer) clearTimeout(timer);
        if (killedByTimeout) {
          reject(new PgToolError(`${tool} a dépassé le temps maximal et a été arrêté.`, stderr));
          return;
        }
        if (code !== 0) {
          reject(new PgToolError(`${tool} a échoué : ${summarizeStderr(stderr) || `code ${code}`}`, stderr));
          return;
        }
        resolve({ code: code ?? 0, stdout, stderr });
      });
    });
  }
}

/**
 * Lit les migrations enregistrées dans une sauvegarde (table _prisma_migrations)
 * à partir du texte produit par `pg_restore --data-only --table=_prisma_migrations -f -`.
 * Renvoie les noms des migrations terminées et non annulées, triés.
 */
export function parseMigrationsFromCopy(sql: string): string[] {
  const lines = sql.split(/\r?\n/);
  const header = lines.findIndex((line) => /^COPY\s+\S*_prisma_migrations\s*\(/.test(line));
  if (header < 0) return [];
  const columns = (/\(([^)]*)\)/.exec(lines[header] ?? '')?.[1] ?? '').split(',').map((c) => c.trim().replace(/"/g, ''));
  const nameIdx = columns.indexOf('migration_name');
  const finishedIdx = columns.indexOf('finished_at');
  const rolledIdx = columns.indexOf('rolled_back_at');
  const names: string[] = [];
  for (const line of lines.slice(header + 1)) {
    if (line === '\\.' || line.startsWith('--')) break;
    const cells = line.split('\t');
    const name = cells[nameIdx];
    if (!name) continue;
    if (finishedIdx >= 0 && cells[finishedIdx] === '\\N') continue;
    if (rolledIdx >= 0 && cells[rolledIdx] !== '\\N' && cells[rolledIdx] !== undefined) continue;
    names.push(name);
  }
  return [...new Set(names)].sort();
}
