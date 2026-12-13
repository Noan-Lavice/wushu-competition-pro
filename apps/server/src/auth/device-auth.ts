import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Device } from '@wcp/database';
import type { PrismaService } from '../prisma/prisma.service.js';
import { hashToken } from './sessions.service.js';

/** Appareil désigné par son secret (null si inconnu ou révoqué : le secret est effacé à la révocation). */
export async function deviceBySecret(prisma: PrismaService, secret: string | undefined | null): Promise<Device | null> {
  if (!secret || secret.length < 20 || secret.length > 200) return null;
  return prisma.db.device.findUnique({ where: { tokenHash: hashToken(secret) } });
}

/** Contrôle d'un appareil au moment où un officiel s'y connecte. */
export async function deviceForLogin(prisma: PrismaService, secret: string | undefined): Promise<Device> {
  const device = await deviceBySecret(prisma, secret);
  if (!device) throw new UnauthorizedException('Appareil inconnu ou révoqué : appairez-le à nouveau.');
  if (device.status === 'PENDING') {
    throw new ForbiddenException('Appareil en attente d’autorisation : demandez à un administrateur de l’autoriser (menu Appareils).');
  }
  if (device.status !== 'AUTHORIZED') throw new UnauthorizedException('Appareil révoqué : appairez-le à nouveau.');
  return device;
}
