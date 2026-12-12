import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway } from '@nestjs/websockets';
import { hasPermission, type PermissionCode, PERMISSIONS, REALTIME_EVENTS, REALTIME_NAMESPACE } from '@wcp/shared';
import type { Socket } from 'socket.io';
import { GrantsService } from '../auth/grants.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

type JoinAck = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function idOf(body: unknown, key: string): string | null {
  const value = (body as Record<string, unknown> | undefined)?.[key];
  return typeof value === 'string' && UUID.test(value) ? value : null;
}

/**
 * Abonnements temps réel des combats, des aires et des compétitions (Sanda et
 * Taolu). La connexion est déjà authentifiée par le canal commun
 * (RealtimeGateway) ; ici on vérifie, à chaque demande, que le compte peut
 * consulter le combat, l'aire ou la compétition.
 */
@WebSocketGateway({ namespace: REALTIME_NAMESPACE })
export class SandaGateway {
  constructor(
    private readonly prisma: PrismaService,
    private readonly grants: GrantsService,
  ) {}

  private async allowed(
    socket: Socket,
    context: { competitionId: string; arenaId?: string | null },
    permissions: PermissionCode[] = [PERMISSIONS.MATCHES_READ, PERMISSIONS.TAOLU_READ],
  ): Promise<boolean> {
    const userId = (socket.data as { userId?: string }).userId;
    if (!userId) return false;
    const grants = await this.grants.forUser(userId);
    return permissions.some((permission) => hasPermission(grants, permission, context));
  }

  @SubscribeMessage(REALTIME_EVENTS.MATCH_JOIN)
  async joinMatch(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<JoinAck> {
    const matchId = idOf(body, 'matchId');
    if (!matchId) return { ok: false, error: 'Combat invalide' };
    const match = await this.prisma.db.match.findUnique({ where: { id: matchId }, select: { competitionId: true, arenaId: true } });
    if (!match || !(await this.allowed(socket, match, [PERMISSIONS.MATCHES_READ]))) return { ok: false, error: 'Accès refusé' };
    await socket.join(`match:${matchId}`);
    return { ok: true };
  }

  @SubscribeMessage(REALTIME_EVENTS.MATCH_LEAVE)
  async leaveMatch(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<JoinAck> {
    const matchId = idOf(body, 'matchId');
    if (matchId) await socket.leave(`match:${matchId}`);
    return { ok: true };
  }

  @SubscribeMessage(REALTIME_EVENTS.ARENA_JOIN)
  async joinArena(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<JoinAck> {
    const arenaId = idOf(body, 'arenaId');
    if (!arenaId) return { ok: false, error: 'Aire invalide' };
    const arena = await this.prisma.db.arena.findUnique({ where: { id: arenaId }, select: { competitionId: true } });
    if (!arena || !(await this.allowed(socket, { competitionId: arena.competitionId, arenaId }))) return { ok: false, error: 'Accès refusé' };
    await socket.join(`arena:${arenaId}`);
    return { ok: true };
  }

  @SubscribeMessage(REALTIME_EVENTS.ARENA_LEAVE)
  async leaveArena(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<JoinAck> {
    const arenaId = idOf(body, 'arenaId');
    if (arenaId) await socket.leave(`arena:${arenaId}`);
    return { ok: true };
  }

  @SubscribeMessage(REALTIME_EVENTS.COMPETITION_JOIN)
  async joinCompetition(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<JoinAck> {
    const competitionId = idOf(body, 'competitionId');
    if (!competitionId || !(await this.allowed(socket, { competitionId }))) return { ok: false, error: 'Accès refusé' };
    await socket.join(`competition:${competitionId}`);
    return { ok: true };
  }

  @SubscribeMessage(REALTIME_EVENTS.COMPETITION_LEAVE)
  async leaveCompetition(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<JoinAck> {
    const competitionId = idOf(body, 'competitionId');
    if (competitionId) await socket.leave(`competition:${competitionId}`);
    return { ok: true };
  }
}
