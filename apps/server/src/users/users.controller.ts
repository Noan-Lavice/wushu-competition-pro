import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PERMISSIONS } from '@wcp/shared';
import type { Paginated, SessionDto, UserSummaryDto } from '@wcp/types';
import {
  type AssignRoleInput,
  assignRoleSchema,
  type CreateUserInput,
  createUserSchema,
  type ListUsersQuery,
  listUsersQuerySchema,
  type ResetPasswordInput,
  resetPasswordSchema,
  type UpdateUserInput,
  updateUserSchema,
} from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { UsersService } from './users.service.js';

const uuid = new ParseUUIDPipe();

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /**
   * Liste des comptes : accessible à quiconque détient users.read dans au moins
   * un périmètre (un organisateur de compétition doit pouvoir choisir les
   * officiels à qui attribuer un rôle).
   */
  @Get()
  @RequirePermissions(PERMISSIONS.USERS_READ, { anywhere: true })
  list(@Query(new ZodValidationPipe(listUsersQuerySchema)) query: ListUsersQuery): Promise<Paginated<UserSummaryDto>> {
    return this.users.list(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.USERS_READ, { anywhere: true })
  get(@Param('id', uuid) id: string): Promise<UserSummaryDto> {
    return this.users.get(id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createUserSchema)) body: CreateUserInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<UserSummaryDto> {
    return this.users.create(auth, body, meta);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) body: UpdateUserInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<UserSummaryDto> {
    return this.users.update(auth, id, body, meta);
  }

  @Post(':id/reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  resetPassword(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(resetPasswordSchema)) body: ResetPasswordInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.users.resetPassword(auth, id, body, meta);
  }

  @Post(':id/unlock')
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  unlock(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<UserSummaryDto> {
    return this.users.unlock(auth, id, meta);
  }

  /** Le contrôle fin (périmètre + anti-escalade) est fait par le service. */
  @Post(':id/roles')
  @RequirePermissions(PERMISSIONS.ROLES_ASSIGN, { anywhere: true })
  assignRole(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(assignRoleSchema)) body: AssignRoleInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<UserSummaryDto> {
    return this.users.assignRole(auth, id, body, meta);
  }

  @Delete(':id/roles/:grantId')
  @RequirePermissions(PERMISSIONS.ROLES_ASSIGN, { anywhere: true })
  removeRole(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Param('grantId', uuid) grantId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<UserSummaryDto> {
    return this.users.removeRole(auth, id, grantId, meta);
  }

  @Get(':id/sessions')
  @RequirePermissions(PERMISSIONS.SESSIONS_MANAGE)
  sessions(@Param('id', uuid) id: string): Promise<SessionDto[]> {
    return this.users.listSessions(id);
  }

  @Delete(':id/sessions')
  @RequirePermissions(PERMISSIONS.SESSIONS_MANAGE)
  revokeSessions(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<{ revoked: number }> {
    return this.users.revokeSessions(auth, id, meta);
  }
}
