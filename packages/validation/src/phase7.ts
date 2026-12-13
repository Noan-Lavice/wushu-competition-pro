import { z } from 'zod';
import { idSchema } from './common.js';

// -----------------------------------------------------------------------------
// Phase 7 : sauvegardes et restauration
// -----------------------------------------------------------------------------

/** Chemin de dossier : absolu (C:\…, D:\…, \\serveur\partage ou /…). */
const directoryPath = z
  .string()
  .trim()
  .min(1, 'Indiquez un dossier')
  .max(500, 'Chemin trop long (500 caractères au plus)')
  .refine((value) => /^([a-zA-Z]:[\\/]|\\\\[^\\]+\\[^\\]+|\/)/.test(value), {
    message: 'Indiquez un chemin complet (par exemple D:\\Sauvegardes ou \\\\serveur\\partage)',
  });

export const backupAutomaticSchema = z.object({
  enabled: z.boolean(),
  intervalMinutes: z.coerce.number().int().min(5, '5 minutes au minimum').max(1440, '24 heures au maximum'),
  keep: z.coerce.number().int().min(1, 'Conservez au moins une sauvegarde').max(500, '500 au maximum'),
});

export const backupSettingsSchema = z.object({
  directory: directoryPath,
  copyDirectory: directoryPath.nullable(),
  automatic: backupAutomaticSchema,
});
export type BackupSettingsInput = z.infer<typeof backupSettingsSchema>;

export const checkDirectorySchema = z.object({ path: directoryPath });
export type CheckDirectoryInput = z.infer<typeof checkDirectorySchema>;

export const competitionExportSchema = z.object({ competitionId: idSchema });
export type CompetitionExportInput = z.infer<typeof competitionExportSchema>;

export const verifyBackupSchema = z.object({
  /** Restauration d'essai dans une base temporaire, sans toucher aux données en service. */
  trialRestore: z.boolean().default(true),
});
export type VerifyBackupInput = z.infer<typeof verifyBackupSchema>;

/** Mot à recopier pour confirmer une restauration (remplace toutes les données). */
export const RESTORE_CONFIRMATION_WORD = 'RESTAURER';

export const restoreBackupSchema = z.object({
  confirmation: z.literal(RESTORE_CONFIRMATION_WORD, {
    message: `Recopiez le mot ${RESTORE_CONFIRMATION_WORD} pour confirmer`,
  }),
});
export type RestoreBackupInput = z.infer<typeof restoreBackupSchema>;
