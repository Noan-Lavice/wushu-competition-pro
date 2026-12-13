import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway } from '@nestjs/websockets';
import { hasPermission, PERMISSIONS, REALTIME_EVENTS, REALTIME_NAMESPACE } from '@wcp/shared';
import type { Socket } from 'socket.io';
import { GrantsService } from '../auth/grants.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

type JoinAck = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Suivi temps réel d'un passage Taolu. Les messages du salon ne contiennent
 * que l'identifiant du passage : chaque appareil relit l'état par l'API, qui
 * filtre les notes selon les droits du compte.
 */
@WebSocketGateway({ namespace: REALTIME_NAMESPACE })
export class TaoluGateway {
  constructor(
    private readonly prisma: PrismaService,
    private readonly grants: GrantsService,
  ) {}

  @SubscribeMessage(REALTIME_EVENTS.PERFORMANCE_JOIN)
  async join(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<JoinAck> {
    const performanceId = (body as { performanceId?: unknown } | undefined)?.performanceId;
    if (typeof performanceId !== 'string' || !UUID.test(performanceId)) return { ok: false, error: 'Passage invalide' };
    const userId = (socket.data as { userId?: string }).userId;
    if (!userId) return { ok: false, error: 'Accès refusé' };
    const row = await this.prisma.db.taoluPerformance.findUnique({ where: { id: performanceId }, select: { competitionId: true, arenaId: true } });
    if (!row) return { ok: false, error: 'Passage introuvable' };
    const grants = await this.grants.forUser(userId);
    if (!hasPermission(grants, PERMISSIONS.TAOLU_READ, row)) return { ok: false, error: 'Accès refusé' };
    await socket.join(`performance:${performanceId}`);
    return { ok: true };
  }

  @SubscribeMessage(REALTIME_EVENTS.PERFORMANCE_LEAVE)
  async leave(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<JoinAck> {
    const performanceId = (body as { performanceId?: unknown } | undefined)?.performanceId;
    if (typeof performanceId === 'string' && UUID.test(performanceId)) await socket.leave(`performance:${performanceId}`);
    return { ok: true };
  }
}
