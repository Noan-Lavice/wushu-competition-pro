import { createParamDecorator, type ExecutionContext, SetMetadata, UnauthorizedException } from '@nestjs/common';
import type { AccessContext, PermissionCode } from '@wcp/shared';
import type { Request } from 'express';
import { getRequestMeta, type RequestMeta } from '../common/request-meta.js';
import type { AuthContext } from './auth.types.js';

export const IS_PUBLIC_KEY = 'wcp:isPublic';
export const ALLOW_PASSWORD_CHANGE_REQUIRED_KEY = 'wcp:allowPasswordChangeRequired';
export const REQUIRED_PERMISSIONS_KEY = 'wcp:requiredPermissions';

/** Route accessible sans authentification. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Route accessible même si l'utilisateur doit changer son mot de passe
 * (première connexion ou réinitialisation par un administrateur).
 */
export const AllowWhilePasswordChangeRequired = () =>
  SetMetadata(ALLOW_PASSWORD_CHANGE_REQUIRED_KEY, true);

export interface PermissionRequirement {
  permissions: PermissionCode[];
  /**
   * Contexte de la ressource (compétition, aire) extrait de la requête.
   * Par défaut : contexte global.
   */
  context?: (request: Request) => AccessContext;
  /** Il suffit de détenir la permission dans au moins un périmètre. */
  anywhere?: boolean;
}

/** Exige des permissions pour accéder à la route. */
export const RequirePermissions = (
  permissions: PermissionCode | PermissionCode[],
  options: Omit<PermissionRequirement, 'permissions'> = {},
) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, {
    permissions: Array.isArray(permissions) ? permissions : [permissions],
    ...options,
  } satisfies PermissionRequirement);

/** Injecte le contexte d'authentification de la requête. */
export const CurrentAuth = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthContext => {
  const request = ctx.switchToHttp().getRequest<Request>();
  if (!request.auth) throw new UnauthorizedException('Authentification requise');
  return request.auth;
});

/** Injecte l'adresse IP et l'agent utilisateur de la requête. */
export const ReqMeta = createParamDecorator((_data: unknown, ctx: ExecutionContext): RequestMeta => {
  return getRequestMeta(ctx.switchToHttp().getRequest<Request>());
});
