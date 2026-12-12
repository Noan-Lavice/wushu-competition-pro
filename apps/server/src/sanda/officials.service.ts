import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { hasPermission, OFFICIAL_FUNCTION_LABELS, PERMISSIONS, type PermissionCode } from '@wcp/shared';
import type { ArenaOfficialDto, OfficialFunction } from '@wcp/types';
import type { ArenaOfficialInput } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { GrantsService } from '../auth/grants.service.js';
import { assertCompetitionEditable } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { REALTIME_EVENTS } from '@wcp/shared';
import { competitionSandaRules } from './sanda-common.js';

/** Permission que doit détenir un officiel pour tenir sa fonction sur l'aire. */
export const REQUIRED_PERMISSION: Partial<Record<OfficialFunction, PermissionCode>> = {
  CENTRAL_REFEREE: PERMISSIONS.MATCHES_EVENTS_VALIDATE,
  SANDA_JUDGE: PERMISSIONS.MATCHES_JUDGE_DECISION,
  TABLE_SECRETARY: PERMISSIONS.MATCHES_EVENTS_RECORD,
  TIMEKEEPER: PERMISSIONS.MATCHES_TIMER_CONTROL,
  ARENA_MANAGER: PERMISSIONS.MATCHES_MANAGE,
};

/** Jury d'une aire : arbitre central, juges de côté (sièges), table. */
@Injectable()
export class OfficialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly grants: GrantsService,
    private readonly realtime: RealtimeService,
  ) {}

  async list(competitionId: string, arenaId: string): Promise<ArenaOfficialDto[]> {
    await this.arena(competitionId, arenaId);
    const rows = await this.prisma.db.arenaAssignment.findMany({
      where: { arenaId },
      include: { user: { select: { displayName: true } } },
      orderBy: [{ function: 'asc' }, { seatNumber: 'asc' }, { createdAt: 'asc' }],
    });
    const grantsByUser = new Map<string, Awaited<ReturnType<GrantsService['forUser']>>>();
    for (const userId of new Set(rows.map((r) => r.userId))) grantsByUser.set(userId, await this.grants.forUser(userId));
    return rows.map((row) => {
      const permission = REQUIRED_PERMISSION[row.function];
      return {
        id: row.id,
        arenaId: row.arenaId,
        userId: row.userId,
        userName: row.user.displayName,
        function: row.function,
        seatNumber: row.seatNumber,
        hasRequiredRole: permission ? hasPermission(grantsByUser.get(row.userId) ?? [], permission, { competitionId, arenaId }) : true,
      };
    });
  }

  async add(auth: AuthContext, competitionId: string, arenaId: string, input: ArenaOfficialInput, meta: RequestMeta): Promise<ArenaOfficialDto[]> {
    const arena = await this.arena(competitionId, arenaId);
    assertCompetitionEditable(arena.competition);
    const user = await this.prisma.db.user.findUnique({ where: { id: input.userId }, select: { id: true, isActive: true, displayName: true } });
    if (!user || !user.isActive) throw new BadRequestException('Compte introuvable ou désactivé');

    if (input.function === 'SANDA_JUDGE') {
      const rules = await competitionSandaRules(this.prisma, competitionId).catch(() => null);
      const count = rules?.rules.judging.mode === 'JUDGES' ? rules.rules.judging.judgesCount : null;
      if (rules && rules.rules.judging.mode === 'TABLE') {
        throw new ConflictException('Le règlement de la compétition ne prévoit pas de juges de côté (feuille unique tenue par la table).');
      }
      if (count !== null && input.seatNumber! > count) {
        throw new BadRequestException(`Le règlement prévoit ${count} juge(s) de côté : siège 1 à ${count}.`);
      }
    }
    if (input.function === 'CENTRAL_REFEREE') {
      const existing = await this.prisma.db.arenaAssignment.findFirst({ where: { arenaId, function: 'CENTRAL_REFEREE' } });
      if (existing) throw new ConflictException('Cette aire a déjà un arbitre central : retirez-le d’abord.');
    }
    const taken = await this.prisma.db.arenaAssignment.findFirst({
      where: {
        arenaId,
        OR: [
          { userId: input.userId, function: input.function },
          ...(input.seatNumber !== null ? [{ function: input.function, seatNumber: input.seatNumber }] : []),
        ],
      },
    });
    if (taken) {
      throw new ConflictException(
        taken.userId === input.userId && taken.function === input.function
          ? `${user.displayName} est déjà ${OFFICIAL_FUNCTION_LABELS[input.function].toLowerCase()} sur cette aire.`
          : `Le siège ${input.seatNumber} est déjà occupé.`,
      );
    }
    await this.prisma.db.$transaction(async (tx) => {
      const created = await tx.arenaAssignment.create({
        data: { arenaId, userId: input.userId, function: input.function, seatNumber: input.seatNumber },
      });
      await this.audit.log(
        { action: 'arena.official.add', actorUserId: auth.user.id, entityType: 'arena', entityId: arenaId, competitionId, after: { assignmentId: created.id, ...input } },
        meta,
        tx,
      );
    });
    this.notify(arenaId);
    return this.list(competitionId, arenaId);
  }

  async remove(auth: AuthContext, competitionId: string, arenaId: string, assignmentId: string, meta: RequestMeta): Promise<ArenaOfficialDto[]> {
    const arena = await this.arena(competitionId, arenaId);
    assertCompetitionEditable(arena.competition);
    const row = await this.prisma.db.arenaAssignment.findFirst({ where: { id: assignmentId, arenaId } });
    if (!row) throw new NotFoundException('Affectation introuvable');
    await this.prisma.db.$transaction(async (tx) => {
      await tx.arenaAssignment.delete({ where: { id: assignmentId } });
      await this.audit.log(
        {
          action: 'arena.official.remove',
          actorUserId: auth.user.id,
          entityType: 'arena',
          entityId: arenaId,
          competitionId,
          before: { userId: row.userId, function: row.function, seatNumber: row.seatNumber },
        },
        meta,
        tx,
      );
    });
    this.notify(arenaId);
    return this.list(competitionId, arenaId);
  }

  private notify(arenaId: string): void {
    this.realtime.emitToRoom(`arena:${arenaId}`, REALTIME_EVENTS.ARENA_CHANGED, { arenaId });
  }

  private async arena(competitionId: string, arenaId: string) {
    const arena = await this.prisma.db.arena.findFirst({
      where: { id: arenaId, competitionId },
      select: { id: true, competition: { select: { status: true } } },
    });
    if (!arena) throw new NotFoundException('Aire introuvable');
    return arena;
  }
}
