import type { Request } from 'express';

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

/**
 * Adresse IP et agent utilisateur de la requête. Le serveur est exposé
 * directement sur le réseau local (pas de proxy) : on ne fait pas confiance
 * à X-Forwarded-For.
 */
export function getRequestMeta(request: Request): RequestMeta {
  const rawIp = request.socket?.remoteAddress ?? request.ip ?? null;
  const ip = rawIp?.startsWith('::ffff:') ? rawIp.slice(7) : rawIp;
  const userAgent = request.headers['user-agent'];
  return {
    ip: ip ?? null,
    userAgent: userAgent ? userAgent.slice(0, 400) : null,
  };
}
