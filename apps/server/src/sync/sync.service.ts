import { ForbiddenException, HttpException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@wcp/database';
import type { SyncBatchResultDto, SyncEventResultDto, SyncResultStatus } from '@wcp/types';
import type { SyncBatchInput, SyncEventInput } from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MatchLiveService } from '../sanda/match-live.service.js';
import { PerformanceLiveService } from '../taolu/performance-live.service.js';

/** Message lisible d'une erreur renvoyée par un service métier. */
function errorMessage(error: unknown): string {
  if (error instanceof HttpException) {
    const body = error.getResponse();
    if (typeof body === 'string') return body;
    const message = (body as { message?: unknown }).message;
    if (Array.isArray(message)) return message.join(' ; ');
    if (typeof message === 'string') return message;
    return error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

/** Classement d'une erreur : refus définitif (CONFLICT, REJECTED) ou passager (RETRY). */
function classify(error: unknown): Exclude<SyncResultStatus, 'APPLIED' | 'DUPLICATE'> {
  if (error instanceof HttpException) {
    const status = error.getStatus();
    if (status === 409) return 'CONFLICT';
    if (status === 429 || status >= 500) return 'RETRY';
    return 'REJECTED';
  }
  return 'RETRY';
}

/**
 * Réception des saisies faites sur un appareil, en ligne ou après une coupure.
 *
 * Chaque saisie est journalisée dans `sync_events` (identifiant unique de
 * l'appareil), puis confiée au service métier habituel, avec les mêmes
 * contrôles qu'une saisie en direct : un renvoi ne crée jamais de doublon, et
 * une saisie qui arrive alors que l'état officiel a changé est refusée avec son
 * motif, jamais appliquée à un autre round ou passage.
 */
@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly matches: MatchLiveService,
    private readonly performances: PerformanceLiveService,
  ) {}

  async receive(auth: AuthContext, input: SyncBatchInput, meta: RequestMeta): Promise<SyncBatchResultDto> {
    const deviceId = auth.session.deviceId;
    if (!deviceId) throw new ForbiddenException('La synchronisation est réservée aux appareils appairés.');
    const results: SyncEventResultDto[] = [];
    // Une par une, dans l'ordre de saisie : l'ordre des événements d'un combat compte.
    for (const event of input.events) results.push(await this.receiveOne(auth, deviceId, event));
    await this.prisma.db.device.update({ where: { id: deviceId }, data: { lastSeenAt: new Date(), ...(meta.ip ? { lastIp: meta.ip } : {}) } });
    return { results, serverTime: Date.now() };
  }

  private async receiveOne(auth: AuthContext, deviceId: string, event: SyncEventInput): Promise<SyncEventResultDto> {
    const { clientEventId } = event;
    const existing = await this.prisma.db.syncEvent.findUnique({ where: { clientEventId } });
    if (existing) {
      if (existing.deviceId !== deviceId) {
        return { clientEventId, status: 'REJECTED', message: 'Identifiant de saisie déjà utilisé par un autre appareil.' };
      }
      if (existing.status === 'APPLIED' || existing.status === 'DUPLICATE') return { clientEventId, status: 'DUPLICATE', message: null };
      if (existing.status === 'CONFLICT' || existing.status === 'REJECTED') {
        return { clientEventId, status: existing.status, message: existing.error };
      }
      // RECEIVED : le traitement précédent s'est arrêté en route (erreur passagère) : on reprend.
    } else {
      try {
        await this.prisma.db.syncEvent.create({
          data: {
            clientEventId,
            deviceId,
            userId: auth.user.id,
            kind: event.kind,
            payload: event as unknown as Prisma.InputJsonValue,
            clientCreatedAt: new Date(event.clientCreatedAt),
          },
        });
      } catch (error) {
        // Même saisie reçue deux fois en même temps (deux envois parallèles) : la première gagne.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          return { clientEventId, status: 'RETRY', message: 'Saisie en cours de traitement.' };
        }
        throw error;
      }
    }

    try {
      const entity = await this.apply(auth, event);
      await this.prisma.db.syncEvent.update({
        where: { clientEventId },
        data: { status: 'APPLIED', processedAt: new Date(), error: null, resultEntityType: entity.type, resultEntityId: entity.id },
      });
      return { clientEventId, status: 'APPLIED', message: null };
    } catch (error) {
      const status = classify(error);
      const message = errorMessage(error);
      if (status === 'RETRY') {
        this.logger.warn(`Saisie ${clientEventId} (${event.kind}) à renvoyer : ${message}`);
        await this.prisma.db.syncEvent.update({ where: { clientEventId }, data: { error: message } });
        return { clientEventId, status, message: 'Erreur passagère du serveur : la saisie sera renvoyée.' };
      }
      await this.prisma.db.syncEvent.update({ where: { clientEventId }, data: { status, processedAt: new Date(), error: message } });
      return { clientEventId, status, message };
    }
  }

  private async apply(auth: AuthContext, event: SyncEventInput): Promise<{ type: string; id: string }> {
    switch (event.kind) {
      case 'sanda.event':
        await this.matches.recordEvent(auth, event.competitionId, event.matchId, { clientEventId: event.clientEventId, ...event.payload });
        return { type: 'match', id: event.matchId };
      case 'taolu.score':
        await this.performances.submitScore(auth, event.competitionId, event.performanceId, { clientEventId: event.clientEventId, ...event.payload });
        return { type: 'performance', id: event.performanceId };
      case 'taolu.deduction':
        await this.performances.addHeadDeduction(auth, event.competitionId, event.performanceId, { clientEventId: event.clientEventId, ...event.payload });
        return { type: 'performance', id: event.performanceId };
    }
  }
}
