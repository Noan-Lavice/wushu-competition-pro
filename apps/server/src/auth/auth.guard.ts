import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CSRF_HEADER_NAME, SESSION_COOKIE_NAME } from '@wcp/shared';
import type { Request } from 'express';
import { ALLOW_PASSWORD_CHANGE_REQUIRED_KEY, IS_PUBLIC_KEY } from './decorators.js';
import { GrantsService } from './grants.service.js';
import { SessionsService } from './sessions.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function extractToken(request: Request): { token: string; via: 'cookie' | 'bearer' } | null {
  const header = request.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    return { token: header.slice(7).trim(), via: 'bearer' };
  }
  const cookie = (request.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE_NAME];
  if (cookie) return { token: cookie, via: 'cookie' };
  return null;
}

/**
 * Garde global :
 *  1. protection CSRF : toute requête modifiante sans jeton Bearer doit porter
 *     l'en-tête `x-wcp-request` (impossible à ajouter depuis un site tiers) ;
 *  2. authentification par cookie httpOnly (interface web) ou jeton Bearer
 *     (application mobile) ;
 *  3. blocage tant que le mot de passe provisoire n'a pas été changé.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    private readonly grants: GrantsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<Request>();
    const extracted = extractToken(request);

    if (!SAFE_METHODS.has(request.method) && extracted?.via !== 'bearer') {
      if (request.headers[CSRF_HEADER_NAME] !== '1') {
        throw new ForbiddenException(`En-tête ${CSRF_HEADER_NAME} manquant (protection CSRF)`);
      }
    }

    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    if (!extracted) throw new UnauthorizedException('Authentification requise');
    const session = await this.sessions.validate(extracted.token);
    if (!session) throw new UnauthorizedException('Session expirée ou invalide');

    request.auth = {
      user: {
        id: session.user.id,
        username: session.user.username,
        displayName: session.user.displayName,
        email: session.user.email,
        mustChangePassword: session.user.mustChangePassword,
        lastLoginAt: session.user.lastLoginAt,
      },
      session: {
        id: session.id,
        client: session.client,
        deviceId: session.deviceId,
        expiresAt: session.expiresAt,
      },
      grants: await this.grants.forUser(session.user.id),
      via: extracted.via,
    };

    if (
      session.user.mustChangePassword &&
      !this.reflector.getAllAndOverride<boolean>(ALLOW_PASSWORD_CHANGE_REQUIRED_KEY, targets)
    ) {
      throw new ForbiddenException('Vous devez changer votre mot de passe avant de continuer');
    }
    return true;
  }
}
