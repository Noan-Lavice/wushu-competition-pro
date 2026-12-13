import { describe, expect, it } from 'vitest';
import { BACKUP_STATUS_LABELS, BACKUP_TYPE_LABELS, backupContentLabel, formatBytes } from './backups';

describe('sauvegardes : mise en forme', () => {
  it('affiche une taille lisible en unités françaises', () => {
    expect(formatBytes(null)).toBe('—');
    expect(formatBytes(0)).toBe('0 octets');
    expect(formatBytes(512)).toBe('512 octets');
    expect(formatBytes(1536)).toBe('1,5 Ko');
    expect(formatBytes(150 * 1024 * 1024)).toBe('150 Mo');
    expect(formatBytes(3.25 * 1024 ** 3)).toBe('3,3 Go');
  });

  it('nomme chaque type et chaque état', () => {
    expect(BACKUP_TYPE_LABELS.PRE_RESTORE).toBe('Avant restauration');
    expect(BACKUP_TYPE_LABELS.IMPORTED).toBe('Importée');
    expect(BACKUP_STATUS_LABELS.CORRUPTED).toBe('Abîmée');
    expect(BACKUP_STATUS_LABELS.VERIFIED).toBe('Vérifiée');
  });

  it('décrit le contenu : base complète ou une compétition', () => {
    expect(backupContentLabel({ scope: 'FULL', competitionName: null })).toBe('Base complète');
    expect(backupContentLabel({ scope: 'COMPETITION', competitionName: 'Open 2027' })).toContain('Open 2027');
  });
});
