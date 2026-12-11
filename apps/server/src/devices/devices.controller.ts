import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { PERMISSIONS } from '@wcp/shared';
import type { DeviceDto } from '@wcp/types';
import { optionalText, z } from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { DevicesService } from './devices.service.js';

const revokeSchema = z.object({ reason: optionalText(300) });

@Controller('devices')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.DEVICES_READ)
  list(): Promise<DeviceDto[]> {
    return this.devices.list();
  }

  @Post(':id/authorize')
  @RequirePermissions(PERMISSIONS.DEVICES_MANAGE)
  authorize(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DeviceDto> {
    return this.devices.authorize(auth, id, meta);
  }

  @Post(':id/revoke')
  @RequirePermissions(PERMISSIONS.DEVICES_MANAGE)
  revoke(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(revokeSchema)) body: { reason?: string },
    @ReqMeta() meta: RequestMeta,
  ): Promise<DeviceDto> {
    return this.devices.revoke(auth, id, body.reason, meta);
  }
}
