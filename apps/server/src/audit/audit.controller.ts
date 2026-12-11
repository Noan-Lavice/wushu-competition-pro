import { Controller, Get, Query } from '@nestjs/common';
import { PERMISSIONS } from '@wcp/shared';
import type { AuditLogDto, LoginEventDto, Paginated } from '@wcp/types';
import {
  type AuditQuery,
  auditQuerySchema,
  type LoginEventsQuery,
  loginEventsQuerySchema,
} from '@wcp/validation';
import { RequirePermissions } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AuditService } from './audit.service.js';

@Controller()
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  /** Journal des actions (périmètre global ; le filtrage par compétition arrive en phase 2). */
  @Get('audit-logs')
  @RequirePermissions(PERMISSIONS.AUDIT_READ)
  list(@Query(new ZodValidationPipe(auditQuerySchema)) query: AuditQuery): Promise<Paginated<AuditLogDto>> {
    return this.audit.list(query);
  }

  /** Journal des connexions. */
  @Get('login-events')
  @RequirePermissions(PERMISSIONS.AUDIT_READ)
  loginEvents(
    @Query(new ZodValidationPipe(loginEventsQuerySchema)) query: LoginEventsQuery,
  ): Promise<Paginated<LoginEventDto>> {
    return this.audit.listLoginEvents(query);
  }
}
