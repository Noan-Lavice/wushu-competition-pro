import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasAllPermissions, hasPermissionAnywhere } from '@wcp/shared';
import type { Request } from 'express';
import { type PermissionRequirement, REQUIRED_PERMISSIONS_KEY } from './decorators.js';

/**
 * Vérifie les permissions déclarées par @RequirePermissions, dans le contexte
 * (compétition, aire) de la ressource demandée. Toute route authentifiée sans
 * déclaration reste accessible à tout utilisateur connecté (ex. /auth/me) :
 * les routes métier déclarent toujours leurs permissions.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const requirement = this.reflector.getAllAndOverride<PermissionRequirement | undefined>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requirement) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const grants = request.auth?.grants ?? [];

    const allowed = requirement.anywhere
      ? requirement.permissions.every((p) => hasPermissionAnywhere(grants, p))
      : hasAllPermissions(grants, requirement.permissions, requirement.context?.(request) ?? {});

    if (!allowed) {
      throw new ForbiddenException(
        `Permission insuffisante (${requirement.permissions.join(', ')})`,
      );
    }
    return true;
  }
}
