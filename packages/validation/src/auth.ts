import { PASSWORD_MIN_LENGTH } from '@wcp/shared';
import { z } from 'zod';

/**
 * Politique de mot de passe : au moins 10 caractères, avec au moins une
 * lettre et un chiffre. Volontairement simple pour une saisie sur tablette,
 * mais assez robuste pour un réseau local partagé.
 */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, {
    message: `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères`,
  })
  .max(200, { message: 'Mot de passe trop long' })
  .refine((value) => /[A-Za-zÀ-ÿ]/.test(value) && /\d/.test(value), {
    message: 'Le mot de passe doit contenir au moins une lettre et un chiffre',
  });

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, { message: "L'identifiant doit contenir au moins 3 caractères" })
  .max(50, { message: "L'identifiant est trop long" })
  .regex(/^[a-z0-9._-]+$/, {
    message: "L'identifiant ne peut contenir que des lettres minuscules, chiffres, points, tirets",
  });

export const loginSchema = z
  .object({
    username: z.string().trim().toLowerCase().min(1, { message: 'Identifiant requis' }).max(50),
    password: z.string().min(1, { message: 'Mot de passe requis' }).max(200),
    /**
     * `web` : la session est posée dans un cookie httpOnly.
     * `device` : le jeton est renvoyé dans la réponse (application mobile) ;
     * l'appareil doit être appairé et autorisé (secret d'appareil).
     */
    client: z.enum(['web', 'device']).default('web'),
    /** Secret remis à l'appareil lors de son appairage (client `device`). */
    deviceSecret: z.string().trim().min(20).max(200).optional(),
  })
  .refine((v) => v.client !== 'device' || v.deviceSecret, {
    message: 'Cet appareil doit d’abord être appairé au serveur',
    path: ['deviceSecret'],
  });

export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, { message: 'Mot de passe actuel requis' }).max(200),
    newPassword: passwordSchema,
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: "Le nouveau mot de passe doit être différent de l'actuel",
    path: ['newPassword'],
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
