import { Logger, type OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { parseCookie } from 'cookie';
import { REALTIME_EVENTS, REALTIME_NAMESPACE, SESSION_COOKIE_NAME } from '@wcp/shared';
import type { TimeSyncResponse } from '@wcp/types';
import type { Namespace, Socket } from 'socket.io';
import { SessionEvents } from '../auth/session-events.js';
import { SessionsService } from '../auth/sessions.service.js';
import { DISPLAY_INACTIVE, RealtimeService } from './realtime.service.js';

interface SocketAuth {
  userId: string;
  sessionId: string;
  /** Écran public (lecture seule) : pas de compte, pas de session. */
  displayId?: string;
}

function extractDisplayToken(socket: Socket): string | null {
  const token = (socket.handshake.auth as { displayToken?: unknown } | undefined)?.displayToken;
  return typeof token === 'string' && token.length >= 20 && token.length <= 200 ? token : null;
}

function extractSocketToken(socket: Socket): string | null {
  const authToken = (socket.handshake.auth as { token?: unknown } | undefined)?.token;
  if (typeof authToken === 'string' && authToken) return authToken;
  const header = socket.handshake.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7).trim();
  const cookieHeader = socket.handshake.headers.cookie;
  if (cookieHeader) return parseCookie(cookieHeader)[SESSION_COOKIE_NAME] ?? null;
  return null;
}

/**
 * Canal temps réel (Socket.IO). Toute connexion doit porter une session
 * valide (cookie ou jeton), ou le jeton d'un écran public actif (lecture seule). Phase 1 : synchronisation d'horloge et
 * déconnexion immédiate en cas de révocation. Les phases suivantes ajoutent le
 * chronomètre officiel, les scores et l'affichage public.
 */
@WebSocketGateway({ namespace: REALTIME_NAMESPACE })
export class RealtimeGateway implements OnGatewayInit, OnModuleDestroy {
  private readonly logger = new Logger(RealtimeGateway.name);
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly sessions: SessionsService,
    private readonly sessionEvents: SessionEvents,
    private readonly realtime: RealtimeService,
  ) {}

  afterInit(namespace: Namespace): void {
    this.realtime.attach(namespace);

    namespace.use(async (socket, next) => {
      try {
        const displayToken = extractDisplayToken(socket);
        if (displayToken) {
          const grant = await this.realtime.authenticateDisplay(displayToken);
          if (!grant) return next(new Error('DISPLAY_UNAUTHORIZED'));
          if (grant === DISPLAY_INACTIVE) return next(new Error(DISPLAY_INACTIVE));
          (socket.data as SocketAuth).displayId = grant.displayId;
          await socket.join(grant.rooms);
          return next();
        }
        const token = extractSocketToken(socket);
        const session = token ? await this.sessions.validate(token) : null;
        if (!session) return next(new Error('UNAUTHORIZED'));
        if (session.user.mustChangePassword) return next(new Error('PASSWORD_CHANGE_REQUIRED'));
        (socket.data as SocketAuth).userId = session.user.id;
        (socket.data as SocketAuth).sessionId = session.id;
        await socket.join([`user:${session.user.id}`, `session:${session.id}`]);
        return next();
      } catch (error) {
        this.logger.error(error);
        return next(new Error('INTERNAL_ERROR'));
      }
    });

    namespace.on('connection', (socket) => {
      socket.emit(REALTIME_EVENTS.WELCOME, { serverTime: Date.now() });
    });

    this.unsubscribe = this.sessionEvents.onRevoked(({ sessionIds, reason }) => {
      for (const sessionId of sessionIds) {
        this.realtime.emitToSession(sessionId, REALTIME_EVENTS.SESSION_REVOKED, { reason });
        this.realtime.disconnectSession(sessionId);
      }
    });
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }

  /**
   * Synchronisation d'horloge de type NTP : le client mesure l'aller-retour et
   * en déduit son décalage par rapport à l'heure officielle du serveur.
   */
  @SubscribeMessage(REALTIME_EVENTS.TIME_SYNC)
  timeSync(
    @ConnectedSocket() _socket: Socket,
    @MessageBody() body: { clientSentAt?: unknown } | undefined,
  ): TimeSyncResponse {
    const serverReceivedAt = Date.now();
    const clientSentAt = Number(body?.clientSentAt);
    return {
      clientSentAt: Number.isFinite(clientSentAt) ? clientSentAt : 0,
      serverReceivedAt,
      serverSentAt: Date.now(),
    };
  }
}
