import { describe, expect, it } from 'vitest';
import type { BackupDto, BackupSettingsDto } from '@wcp/types';
import { competitionExportFileName, fileTimestamp, fullBackupFileName, slugify } from './backup-files.js';
import { buildAlerts } from './backups.service.js';
import { parseDatabaseUrl, parseMigrationsFromCopy, summarizeStderr } from './pg-tools.js';

const settings: BackupSettingsDto = {
  directory: '/sauvegardes',
  defaultDirectory: '/sauvegardes',
  copyDirectory: null,
  automatic: { enabled: true, intervalMinutes: 30, keep: 48 },
};
const dir = { path: '/sauvegardes', exists: true, writable: true, freeBytes: 50 * 1024 ** 3, totalBytes: 100 * 1024 ** 3, error: null };
const backup = (startedAt: string, extra: Partial<BackupDto> = {}) => ({ startedAt, error: null, copyError: null, ...extra }) as BackupDto;

describe('sauvegardes : noms de fichiers', () => {
  it('produit des noms triables, sans accents ni caractères interdits sous Windows', () => {
    const date = new Date(2026, 11, 13, 9, 5, 7);
    expect(fileTimestamp(date)).toBe('2026-12-13_09-05-07');
    expect(fullBackupFileName('AUTOMATIC', date)).toMatch(/^wcp-complete-2026-12-13_09-05-07-auto-[0-9a-f]{4}\.dump$/);
    expect(competitionExportFileName('Open de Lyon : Wushu « 2027 »', date)).toMatch(/^wcp-competition-open-de-lyon-wushu-2027-2026-12-13_09-05-07-[0-9a-f]{4}\.json$/);
    expect(slugify('***')).toBe('competition');
  });
});

describe('sauvegardes : outils PostgreSQL', () => {
  it('lit les paramètres de connexion, mot de passe encodé compris', () => {
    expect(parseDatabaseUrl('postgresql://wcp:p%40ss%3Aw@127.0.0.1:5433/wushu?schema=public')).toEqual({
      host: '127.0.0.1',
      port: '5433',
      user: 'wcp',
      password: 'p@ss:w',
      database: 'wushu',
      schema: 'public',
    });
  });

  it('retrouve la version du schéma dans le contenu de _prisma_migrations', () => {
    const copy = [
      'SET statement_timeout = 0;',
      'COPY public._prisma_migrations (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count) FROM stdin;',
      'a\tc1\t2026-12-11 13:22:51+00\t20261211120000_init\t\\N\t\\N\t2026-12-11 13:22:51+00\t1',
      'b\tc2\t\\N\t20261212000000_echec\t\\N\t\\N\t2026-12-12 10:00:00+00\t0',
      'c\tc3\t2026-12-12 11:00:00+00\t20261212100000_annulee\t\\N\t2026-12-12 12:00:00+00\t2026-12-12 11:00:00+00\t1',
      'd\tc4\t2026-12-13 12:00:00+00\t20261213120000_phase6\t\\N\t\\N\t2026-12-13 12:00:00+00\t1',
      '\\.',
    ].join('\n');
    expect(parseMigrationsFromCopy(copy)).toEqual(['20261211120000_init', '20261213120000_phase6']);
    expect(parseMigrationsFromCopy('rien')).toEqual([]);
  });

  it('résume une erreur PostgreSQL sur ses dernières lignes', () => {
    expect(summarizeStderr('pg_dump: error: connection failed\npg_dump: detail: password authentication failed\n')).toBe(
      'pg_dump: error: connection failed · pg_dump: detail: password authentication failed',
    );
  });
});

describe('sauvegardes : alertes', () => {
  const base = {
    settings,
    directory: dir,
    copyDirectory: null,
    toolsError: null,
    schedulerEnabled: true,
    serverStartedAt: new Date('2026-12-13T08:00:00Z'),
  };

  it('aucune alerte quand tout va bien', () => {
    expect(
      buildAlerts({ ...base, lastSuccess: backup('2026-12-13T09:50:00Z'), lastFailure: null, now: new Date('2026-12-13T10:00:00Z') }),
    ).toEqual([]);
  });

  it('signale un échec plus récent que la dernière réussite, et un dossier de copie débranché', () => {
    const alerts = buildAlerts({
      ...base,
      copyDirectory: { ...dir, path: 'E:\\', exists: false, writable: false, error: 'Dossier introuvable : E:\\' },
      lastSuccess: backup('2026-12-13T09:30:00Z'),
      lastFailure: backup('2026-12-13T09:50:00Z', { error: 'disque plein' }),
      now: new Date('2026-12-13T10:00:00Z'),
    });
    expect(alerts).toEqual([
      { level: 'warning', message: 'Dossier de copie indisponible (clé USB ou dossier réseau) : Dossier introuvable : E:\\' },
      { level: 'error', message: 'La dernière sauvegarde a échoué : disque plein' },
    ]);
  });

  it('prévient quand aucune sauvegarde n’a réussi depuis plus de deux intervalles', () => {
    const alerts = buildAlerts({ ...base, lastSuccess: null, lastFailure: null, now: new Date('2026-12-13T09:10:00Z') });
    expect(alerts).toEqual([{ level: 'warning', message: 'Aucune sauvegarde réussie pour l’instant.' }]);
    expect(buildAlerts({ ...base, lastSuccess: null, lastFailure: null, now: new Date('2026-12-13T08:20:00Z') })).toEqual([]);
  });

  it('erreur bloquante si les outils PostgreSQL manquent ou si le dossier est inutilisable', () => {
    const alerts = buildAlerts({
      ...base,
      toolsError: 'pg_dump introuvable dans C:\\WCP\\pgsql\\bin',
      directory: { ...dir, writable: false, error: 'Accès refusé au dossier D:\\' },
      lastSuccess: backup('2026-12-13T09:55:00Z'),
      lastFailure: null,
      now: new Date('2026-12-13T10:00:00Z'),
    });
    expect(alerts.map((a) => a.level)).toEqual(['error', 'error']);
  });
});
