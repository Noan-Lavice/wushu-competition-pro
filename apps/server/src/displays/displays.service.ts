import { randomBytes } from 'node:crypto';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import { DISPLAY_APP_PATH, REALTIME_EVENTS } from '@wcp/shared';
import type { DisplayAccessDto, DisplayConfig, DisplayDto, DisplayMode, DisplayRevokedCode, DisplayRevokedPayload } from '@wcp/types';
import type { CreateDisplayInput, UpdateDisplayInput } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { hashToken } from '../auth/sessions.service.js';
import { assertCompetitionEditable } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { serverUrls } from '../system/network.js';
import { readDisplayConfig } from './display-config.js';
import { DisplayViewService } from './display-view.service.js';

const DISPLAY_INCLUDE = {
  arena: { select: { name: true } },
  createdBy: { select: { displayName: true } },
} as const satisfies Prisma.PublicDisplaySettingInclude;

type DisplayRow = Prisma.PublicDisplaySettingGetPayload<{ include: typeof DISPLAY_INCLUDE }>;

const newToken = () => randomBytes(32).toString('base64url');

/** Écrans publics d'une compétition : création, réglages, lien d'accès en lecture seule. */
@Injectable()
export class DisplaysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    private readonly views: DisplayViewService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async list(competitionId: string): Promise<DisplayDto[]> {
    await this.competition(competitionId);
    const rows = await this.prisma.db.publicDisplaySetting.findMany({
      where: { competitionId },
      include: DISPLAY_INCLUDE,
      orderBy: [{ mode: 'asc' }, { name: 'asc' }],
    });
    return rows.map((row) => this.toDto(row));
  }

  async create(auth: AuthContext, competitionId: string, input: CreateDisplayInput, meta: RequestMeta): Promise<DisplayAccessDto> {
    assertCompetitionEditable(await this.competition(competitionId));
    const arenaId = input.mode === 'GENERAL' ? null : (input.arenaId ?? null);
    await this.assertArena(competitionId, input.mode, arenaId);
    const config: DisplayConfig = { ...readDisplayConfig(null), ...(input.config ?? {}) };
    const token = newToken();
    const row = await this.prisma.db.$transaction(async (tx) => {
      const created = await tx.publicDisplaySetting.create({
        data: {
          competitionId,
          arenaId,
          name: input.name,
          mode: input.mode,
          config: config as unknown as Prisma.InputJsonValue,
          accessTokenHash: hashToken(token),
          tokenCreatedAt: new Date(),
          createdById: auth.user.id,
        },
        include: DISPLAY_INCLUDE,
      });
      await this.audit.log(
        { action: 'display.create', actorUserId: auth.user.id, entityType: 'display', entityId: created.id, competitionId, after: { name: input.name, mode: input.mode, arenaId, config } },
        meta,
        tx,
      );
      return created;
    });
    return { display: this.toDto(row), token, urls: this.urls(token) };
  }

  async update(auth: AuthContext, competitionId: string, id: string, input: UpdateDisplayInput, meta: RequestMeta): Promise<DisplayDto> {
    assertCompetitionEditable(await this.competition(competitionId));
    const current = await this.row(competitionId, id);
    const mode = input.mode ?? current.mode;
    const arenaId = mode === 'GENERAL' ? null : input.arenaId !== undefined ? input.arenaId : current.arenaId;
    await this.assertArena(competitionId, mode, arenaId);
    const config: DisplayConfig = { ...readDisplayConfig(current.config), ...(input.config ?? {}) };
    const row = await this.prisma.db.$transaction(async (tx) => {
      const updated = await tx.publicDisplaySetting.update({
        where: { id },
        data: { name: input.name, mode, arenaId, isActive: input.isActive, config: config as unknown as Prisma.InputJsonValue },
        include: DISPLAY_INCLUDE,
      });
      await this.audit.log(
        {
          action: 'display.update',
          actorUserId: auth.user.id,
          entityType: 'display',
          entityId: id,
          competitionId,
          before: { name: current.name, mode: current.mode, arenaId: current.arenaId, isActive: current.isActive, config: readDisplayConfig(current.config) },
          after: { name: updated.name, mode, arenaId, isActive: updated.isActive, config },
        },
        meta,
        tx,
      );
      return updated;
    });
    this.views.forget(id);
    if (!row.isActive) {
      // Mise en pause : le téléviseur garde son lien et reprend seul à la réactivation.
      this.revokeConnections(id, 'Écran désactivé par l’organisation', 'DEACTIVATED');
    } else {
      if (current.arenaId !== row.arenaId) {
        // Les téléviseurs déjà connectés suivent la nouvelle aire sans se reconnecter.
        this.realtime.moveRoomMembers(`display:${id}`, current.arenaId ? [`arena:${current.arenaId}`] : [], row.arenaId ? [`arena:${row.arenaId}`] : []);
      }
      this.realtime.emitToRoom(`display:${id}`, REALTIME_EVENTS.DISPLAY_CHANGED, { displayId: id });
    }
    return this.toDto(row);
  }

  /** Nouveau lien d'accès : l'ancien cesse de fonctionner, les écrans ouverts avec lui sont déconnectés. */
  async regenerateToken(auth: AuthContext, competitionId: string, id: string, meta: RequestMeta): Promise<DisplayAccessDto> {
    assertCompetitionEditable(await this.competition(competitionId));
    await this.row(competitionId, id);
    const token = newToken();
    const row = await this.prisma.db.$transaction(async (tx) => {
      const updated = await tx.publicDisplaySetting.update({
        where: { id },
        data: { accessTokenHash: hashToken(token), tokenCreatedAt: new Date(), lastSeenAt: null, lastIp: null },
        include: DISPLAY_INCLUDE,
      });
      await this.audit.log({ action: 'display.token_regenerate', actorUserId: auth.user.id, entityType: 'display', entityId: id, competitionId }, meta, tx);
      return updated;
    });
    this.views.forget(id);
    this.revokeConnections(id, 'Le lien de cet écran a été remplacé', 'TOKEN_REPLACED');
    return { display: this.toDto(row), token, urls: this.urls(token) };
  }

  async remove(auth: AuthContext, competitionId: string, id: string, meta: RequestMeta): Promise<void> {
    assertCompetitionEditable(await this.competition(competitionId));
    const current = await this.row(competitionId, id);
    await this.prisma.db.$transaction(async (tx) => {
      await tx.publicDisplaySetting.delete({ where: { id } });
      await this.audit.log(
        { action: 'display.delete', actorUserId: auth.user.id, entityType: 'display', entityId: id, competitionId, before: { name: current.name, mode: current.mode, arenaId: current.arenaId } },
        meta,
        tx,
      );
    });
    this.views.forget(id);
    this.revokeConnections(id, 'Écran supprimé par l’organisation', 'DELETED');
  }

  /**
   * Coupe les téléviseurs ouverts sur cet écran. `code` dit à l'écran s'il doit
   * oublier son lien (remplacé, supprimé) ou attendre sa réactivation (désactivé).
   */
  private revokeConnections(id: string, reason: string, code: DisplayRevokedCode): void {
    const payload: DisplayRevokedPayload = { reason, code };
    this.realtime.emitToRoom(`display:${id}`, REALTIME_EVENTS.DISPLAY_REVOKED, payload);
    this.realtime.disconnectRoom(`display:${id}`);
  }

  private urls(token: string): string[] {
    return serverUrls(this.config).map((url) => `${url}${DISPLAY_APP_PATH}/?t=${token}`);
  }

  private toDto(row: DisplayRow): DisplayDto {
    return {
      id: row.id,
      competitionId: row.competitionId,
      name: row.name,
      mode: row.mode as DisplayMode,
      arenaId: row.arenaId,
      arenaName: row.arena?.name ?? null,
      config: readDisplayConfig(row.config),
      isActive: row.isActive,
      hasToken: !!row.accessTokenHash,
      tokenCreatedAt: row.tokenCreatedAt?.toISOString() ?? null,
      lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
      lastIp: row.lastIp,
      connected: this.realtime.roomSize(`display:${row.id}`),
      createdAt: row.createdAt.toISOString(),
      createdByName: row.createdBy?.displayName ?? null,
    };
  }

  private async assertArena(competitionId: string, mode: DisplayMode, arenaId: string | null): Promise<void> {
    if (mode === 'GENERAL') return;
    if (!arenaId) throw new BadRequestException('Choisissez l’aire de cet écran');
    const arena = await this.prisma.db.arena.findFirst({ where: { id: arenaId, competitionId }, select: { id: true } });
    if (!arena) throw new BadRequestException('Aire introuvable dans cette compétition');
  }

  private async row(competitionId: string, id: string): Promise<DisplayRow> {
    const row = await this.prisma.db.publicDisplaySetting.findFirst({ where: { id, competitionId }, include: DISPLAY_INCLUDE });
    if (!row) throw new NotFoundException('Écran introuvable');
    return row;
  }

  private async competition(competitionId: string) {
    const competition = await this.prisma.db.competition.findUnique({ where: { id: competitionId }, select: { id: true, status: true } });
    if (!competition) throw new NotFoundException('Compétition introuvable');
    return competition;
  }
}
