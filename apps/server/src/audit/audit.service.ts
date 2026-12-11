import { Injectable } from '@nestjs/common';
import { Prisma } from '@wcp/database';
import type { AuditLogDto, LoginEventDto, Paginated } from '@wcp/types';
import type { AuditQuery, LoginEventsQuery } from '@wcp/validation';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface AuditEntry {
  action: string;
  actorUserId?: string | null;
  actorDeviceId?: string | null;
  entityType?: string;
  entityId?: string;
  competitionId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
}

type TxClient = Prisma.TransactionClient;

function toJson(value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull | undefined {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.JsonNull;
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/**
 * Journal d'audit en ajout seul. Les écritures peuvent participer à une
 * transaction métier (paramètre `tx`) : l'action et sa trace sont alors
 * enregistrées ensemble ou pas du tout.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditEntry, meta?: RequestMeta, tx?: TxClient): Promise<void> {
    const client = tx ?? this.prisma.db;
    await client.auditLog.create({
      data: {
        action: entry.action,
        actorUserId: entry.actorUserId ?? null,
        actorDeviceId: entry.actorDeviceId ?? null,
        entityType: entry.entityType ?? null,
        entityId: entry.entityId ?? null,
        competitionId: entry.competitionId ?? null,
        before: toJson(entry.before),
        after: toJson(entry.after),
        metadata: toJson(entry.metadata),
        ip: meta?.ip ?? null,
        userAgent: meta?.userAgent ?? null,
      },
    });
  }

  async list(query: AuditQuery): Promise<Paginated<AuditLogDto>> {
    const where: Prisma.AuditLogWhereInput = {
      ...(query.action ? { action: { startsWith: query.action } } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
      ...(query.competitionId ? { competitionId: query.competitionId } : {}),
      ...(query.from || query.to
        ? { at: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lte: query.to } : {}) } }
        : {}),
    };
    const [total, rows] = await this.prisma.db.$transaction([
      this.prisma.db.auditLog.count({ where }),
      this.prisma.db.auditLog.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { actor: { select: { id: true, username: true, displayName: true } } },
      }),
    ]);
    return {
      total,
      page: query.page,
      pageSize: query.pageSize,
      items: rows.map((row) => ({
        id: row.id.toString(),
        at: row.at.toISOString(),
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        competitionId: row.competitionId,
        actor: row.actor,
        ip: row.ip,
        before: row.before,
        after: row.after,
        metadata: row.metadata,
      })),
    };
  }

  async listLoginEvents(query: LoginEventsQuery): Promise<Paginated<LoginEventDto>> {
    const where: Prisma.LoginEventWhereInput = {
      ...(query.username ? { username: { contains: query.username.toLowerCase() } } : {}),
      ...(query.success !== undefined ? { success: query.success } : {}),
    };
    const [total, rows] = await this.prisma.db.$transaction([
      this.prisma.db.loginEvent.count({ where }),
      this.prisma.db.loginEvent.findMany({
        where,
        orderBy: { at: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return {
      total,
      page: query.page,
      pageSize: query.pageSize,
      items: rows.map((row) => ({
        id: row.id,
        at: row.at.toISOString(),
        username: row.username,
        userId: row.userId,
        success: row.success,
        reason: row.reason,
        ip: row.ip,
        userAgent: row.userAgent,
      })),
    };
  }
}
