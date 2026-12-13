import { describe, expect, it } from 'vitest';
import { compareMigrations, migrationChecksum, readMigrationFiles, stripPrismaParams } from './migrate.js';

const file = (name: string, checksum = `c-${name}`) => ({ name, checksum, sql: '' });
const done = (name: string, checksum = `c-${name}`) => ({
  name,
  checksum,
  finishedAt: new Date(),
  rolledBackAt: null,
});

describe('migrations sans Prisma CLI', () => {
  it('calcule la même empreinte que Prisma (SHA-256 du fichier)', () => {

    expect(migrationChecksum('a')).toBe('ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb');
  });

  it('lit les migrations livrées dans l’ordre chronologique', () => {
    const files = readMigrationFiles();
    expect(files.length).toBeGreaterThanOrEqual(6);
    expect(files[0]?.name).toBe('20261211120000_init');
    expect(files.map((f) => f.name)).toEqual([...files.map((f) => f.name)].sort());
  });

  it('distingue migrations en attente, inconnues, en échec et modifiées', () => {
    const status = compareMigrations(
      [file('001_a'), file('002_b'), file('003_c')],
      [
        done('001_a', 'autre'),
        { name: '002_b', checksum: 'c-002_b', finishedAt: null, rolledBackAt: null },
        done('009_futur'),
        { name: '003_c', checksum: 'c-003_c', finishedAt: null, rolledBackAt: new Date() },
      ],
    );
    expect(status.pending).toEqual(['002_b', '003_c']);
    expect(status.unknown).toEqual(['009_futur']);
    expect(status.failed).toEqual(['002_b']);
    expect(status.modified).toEqual(['001_a']);
    expect(status.latestApplied).toBe('009_futur');
  });

  it('retire le paramètre schema propre à Prisma', () => {
    expect(stripPrismaParams('postgresql://u:p@localhost:5432/db?schema=public')).toBe('postgresql://u:p@localhost:5432/db');
  });
});
