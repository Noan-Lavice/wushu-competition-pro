import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { PERMISSIONS } from '@wcp/shared';
import type { PermissionDto, RoleDto } from '@wcp/types';
import { type CreateRoleInput, createRoleSchema, type UpdateRoleInput, updateRoleSchema } from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { RolesService } from './roles.service.js';

@Controller()
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get('permissions')
  @RequirePermissions(PERMISSIONS.ROLES_READ, { anywhere: true })
  permissions(): Promise<PermissionDto[]> {
    return this.roles.listPermissions();
  }

  @Get('roles')
  @RequirePermissions(PERMISSIONS.ROLES_READ, { anywhere: true })
  list(): Promise<RoleDto[]> {
    return this.roles.list();
  }

  @Post('roles')
  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createRoleSchema)) body: CreateRoleInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RoleDto> {
    return this.roles.create(auth, body, meta);
  }

  @Patch('roles/:id')
  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateRoleSchema)) body: UpdateRoleInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RoleDto> {
    return this.roles.update(auth, id, body, meta);
  }

  @Delete('roles/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  remove(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.roles.remove(auth, id, meta);
  }
}
