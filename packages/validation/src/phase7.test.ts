import { describe, expect, it } from 'vitest';
import { backupSettingsSchema, restoreBackupSchema } from './phase7.js';

const automatic = { enabled: true, intervalMinutes: 30, keep: 48 };

describe('réglages des sauvegardes', () => {
  it('accepte les chemins Windows, réseau et Linux', () => {
    for (const directory of ['D:\\Sauvegardes', 'C:/Wushu/sauvegardes', '\\\\nas\\wushu', '/var/backups/wcp']) {
      expect(backupSettingsSchema.safeParse({ directory, copyDirectory: null, automatic }).success).toBe(true);
    }
  });

  it('refuse un chemin relatif et des valeurs hors bornes', () => {
    expect(backupSettingsSchema.safeParse({ directory: 'sauvegardes', copyDirectory: null, automatic }).success).toBe(false);
    expect(
      backupSettingsSchema.safeParse({ directory: 'D:\\S', copyDirectory: null, automatic: { ...automatic, intervalMinutes: 1 } }).success,
    ).toBe(false);
  });

  it('exige le mot de confirmation exact pour restaurer', () => {
    expect(restoreBackupSchema.safeParse({ confirmation: 'RESTAURER' }).success).toBe(true);
    expect(restoreBackupSchema.safeParse({ confirmation: 'restaurer' }).success).toBe(false);
  });
});
