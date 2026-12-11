import { ALL_PERMISSION_CODES } from '@wcp/shared';
import { z } from 'zod';
import { passwordSchema, usernameSchema } from './auth.js';
import { idSchema, optionalText, paginationSchema } from './common.js';

const emailSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.email({ message: 'Adresse e-mail invalide' }).max(200).optional(),
);

export const createUserSchema = z.object({
  username: usernameSchema,
  displayName: z.string().trim().min(1, { message: 'Nom affiché requis' }).max(120),
  email: emailSchema,
  password: passwordSchema,
  mustChangePassword: z.boolean().default(true),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    displayName: z.string().trim().min(1).max(120).optional(),
    email: emailSchema.nullable(),
    isActive: z.boolean().optional(),
  })
  .partial();

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const resetPasswordSchema = z.object({
  newPassword: passwordSchema,
  mustChangePassword: z.boolean().default(true),
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const listUsersQuerySchema = paginationSchema.extend({
  search: optionalText(100),
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === 'true')),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export const assignRoleSchema = z
  .object({
    roleCode: z.string().trim().min(1).max(60),
    competitionId: idSchema.optional().nullable(),
    arenaId: idSchema.optional().nullable(),
  })
  .refine((data) => !data.arenaId || !!data.competitionId, {
    message: "Une attribution d'aire doit préciser la compétition",
    path: ['competitionId'],
  });

export type AssignRoleInput = z.infer<typeof assignRoleSchema>;

const permissionCodeSchema = z
  .string()
  .refine((value) => (ALL_PERMISSION_CODES as readonly string[]).includes(value), {
    message: 'Permission inconnue',
  });

const roleScopeSchema = z.enum(['GLOBAL', 'COMPETITION', 'ARENA']);

export const createRoleSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{2,59}$/, {
      message: 'Code en majuscules, chiffres et _ (3 à 60 caractères)',
    }),
  label: z.string().trim().min(1).max(120),
  description: optionalText(500),
  allowedScopes: z.array(roleScopeSchema).min(1).max(3),
  permissions: z.array(permissionCodeSchema).min(1).max(200),
});

export type CreateRoleInput = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = createRoleSchema.omit({ code: true }).partial();

export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
