import { randomBytes } from 'node:crypto';
import { PERMISSION_DEFINITIONS, SYSTEM_ROLE_CODES, SYSTEM_ROLES } from '@wcp/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { hashPassword } from '../password.js';

export interface SeedOptions {
  adminUsername: string;
  /** Si absent, un mot de passe aléatoire est généré et renvoyé. */
  adminPassword?: string;
}

export interface SeedResult {
  permissions: number;
  roles: number;
  admin:
    | { created: true; username: string; generatedPassword: string | null }
    | { created: false; reason: string };
}

function generatePassword(): string {
  // 16 caractères lisibles + garantie lettre/chiffre pour la politique.
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = randomBytes(16);
  let out = '';
  for (const byte of bytes) out += alphabet[byte % alphabet.length];
  return `${out}7a`;
}

/**
 * Initialise les données de référence. Idempotent : peut être relancé à
 * chaque mise à jour du logiciel.
 *  - synchronise le catalogue des permissions ;
 *  - synchronise les rôles système et leurs permissions ;
 *  - crée le compte administrateur initial s'il n'existe aucun administrateur.
 *
 * Aucune donnée sportive fictive n'est créée.
 */
export async function seedDatabase(prisma: PrismaClient, options: SeedOptions): Promise<SeedResult> {
  return prisma.$transaction(async (tx) => {
    for (const def of PERMISSION_DEFINITIONS) {
      await tx.permission.upsert({
        where: { code: def.code },
        create: {
          code: def.code,
          module: def.module,
          label: def.label,
          description: def.description,
          sensitive: def.sensitive,
        },
        update: {
          module: def.module,
          label: def.label,
          description: def.description,
          sensitive: def.sensitive,
        },
      });
    }

    const permissions = await tx.permission.findMany({ select: { id: true, code: true } });
    const permissionIdByCode = new Map(permissions.map((p) => [p.code, p.id]));

    for (const def of SYSTEM_ROLES) {
      const role = await tx.role.upsert({
        where: { code: def.code },
        create: {
          code: def.code,
          label: def.label,
          description: def.description,
          isSystem: true,
          allowedScopes: [...def.allowedScopes],
        },
        update: {
          label: def.label,
          description: def.description,
          isSystem: true,
          allowedScopes: [...def.allowedScopes],
        },
      });
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      await tx.rolePermission.createMany({
        data: def.permissions.map((code) => {
          const permissionId = permissionIdByCode.get(code);
          if (!permissionId) throw new Error(`Permission absente du catalogue : ${code}`);
          return { roleId: role.id, permissionId };
        }),
      });
    }

    const adminRole = await tx.role.findUniqueOrThrow({ where: { code: SYSTEM_ROLE_CODES.ADMIN } });
    const existingAdmins = await tx.userRole.count({
      where: { roleId: adminRole.id, competitionId: null, arenaId: null, user: { isActive: true } },
    });

    let admin: SeedResult['admin'];
    if (existingAdmins > 0) {
      admin = { created: false, reason: 'Un administrateur actif existe déjà.' };
    } else {
      const username = options.adminUsername.trim().toLowerCase();
      const existingUser = await tx.user.findUnique({ where: { username } });
      if (existingUser) {
        admin = {
          created: false,
          reason: `Le compte « ${username} » existe déjà sans rôle administrateur : attribuez-le manuellement.`,
        };
      } else {
        const generatedPassword = options.adminPassword ? null : generatePassword();
        const password = options.adminPassword ?? generatedPassword!;
        const user = await tx.user.create({
          data: {
            username,
            displayName: 'Administrateur',
            passwordHash: await hashPassword(password),
            mustChangePassword: true,
          },
        });
        await tx.userRole.create({ data: { userId: user.id, roleId: adminRole.id } });
        await tx.auditLog.create({
          data: {
            action: 'system.seed.admin_created',
            entityType: 'user',
            entityId: user.id,
            after: { username },
          },
        });
        admin = { created: true, username, generatedPassword };
      }
    }

    return { permissions: PERMISSION_DEFINITIONS.length, roles: SYSTEM_ROLES.length, admin };
  });
}
