import { Controller, Get } from '@nestjs/common';
import { hasPermission, hasPermissionAnywhere, PERMISSIONS } from '@wcp/shared';
import type { DashboardSummaryDto } from '@wcp/types';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth } from '../auth/decorators.js';
import { SessionsService } from '../auth/sessions.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
  ) {}

  /** Résumé adapté aux permissions de l'utilisateur connecté. */
  @Get('summary')
  async summary(@CurrentAuth() auth: AuthContext): Promise<DashboardSummaryDto> {
    const g = auth.grants;
    const db = this.prisma.db;
    const canUsers = hasPermissionAnywhere(g, PERMISSIONS.USERS_READ);
    const canAudit = hasPermission(g, PERMISSIONS.AUDIT_READ);
    const canDevices = hasPermission(g, PERMISSIONS.DEVICES_READ);
    const canCompetitions = hasPermissionAnywhere(g, PERMISSIONS.COMPETITIONS_READ);

    const [users, devices, competitions, loginFailures, recent, activeSessions, ping] = await Promise.all([
      canUsers
        ? Promise.all([
            db.user.count({ where: { anonymizedAt: null } }),
            db.user.count({ where: { anonymizedAt: null, isActive: true } }),
            db.user.count({ where: { lockedUntil: { gt: new Date() } } }),
          ]).then(([total, active, locked]) => ({ total, active, locked }))
        : null,
      canDevices
        ? db.device
            .groupBy({ by: ['status'], _count: { _all: true } })
            .then((rows) => {
              const count = (s: string) => rows.find((r) => r.status === s)?._count._all ?? 0;
              return { authorized: count('AUTHORIZED'), pending: count('PENDING'), revoked: count('REVOKED') };
            })
        : null,
      canCompetitions
        ? db.competition.groupBy({ by: ['status'], _count: { _all: true } }).then((rows) => ({
            total: rows.reduce((sum, r) => sum + r._count._all, 0),
            byStatus: Object.fromEntries(rows.map((r) => [r.status, r._count._all])),
          }))
        : null,
      canAudit
        ? db.loginEvent.count({ where: { success: false, at: { gt: new Date(Date.now() - 86_400_000) } } })
        : null,
      canAudit ? this.audit.list({ page: 1, pageSize: 8 }).then((p) => p.items) : null,
      canAudit ? this.sessions.countActive() : null,
      this.prisma.ping(),
    ]);

    return {
      users,
      activeSessions,
      devices,
      competitions,
      loginFailuresLast24h: loginFailures,
      recentActions: recent,
      database: { connected: ping.connected, latencyMs: ping.latencyMs },
    };
  }
}
