import type { SessionClient } from '@wcp/database';
import type { GrantDto } from '@wcp/types';

export interface AuthenticatedUser {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
}

export interface AuthenticatedSession {
  id: string;
  client: SessionClient;
  deviceId: string | null;
  expiresAt: Date;
}

/** Contexte d'authentification attaché à chaque requête après le garde. */
export interface AuthContext {
  user: AuthenticatedUser;
  session: AuthenticatedSession;
  grants: GrantDto[];
  /** Mode d'authentification utilisé par la requête. */
  via: 'cookie' | 'bearer';
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}
