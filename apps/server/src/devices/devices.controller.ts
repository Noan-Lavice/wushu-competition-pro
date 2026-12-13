import { Body, Controller, Get, Headers, HttpCode, HttpException, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { PERMISSIONS } from '@wcp/shared';
import type {
  CreatedPairingSessionDto,
  DeviceDto,
  DeviceRegistrationDto,
  DeviceSelfDto,
  DeviceSyncEventDto,
  PairingSessionDto,
} from '@wcp/types';
import {
  type CreatePairingSessionInput,
  createPairingSessionSchema,
  optionalText,
  type PairDeviceInput,
  pairDeviceSchema,
  type RegisterDeviceInput,
  registerDeviceSchema,
  z,
} from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, Public, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import { SlidingWindowRateLimiter } from '../common/rate-limiter.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { DEVICE_SECRET_HEADER, DevicesService } from './devices.service.js';

const revokeSchema = z.object({ reason: optionalText(300) });
const uuid = new ParseUUIDPipe();

@Controller('devices')
export class DevicesController {
  /** Appairage et enregistrement sans compte : limités par adresse IP. */
  private readonly registrationLimiter = new SlidingWindowRateLimiter(20, 60_000);

  constructor(private readonly devices: DevicesService) {}

  private limit(meta: RequestMeta): void {
    if (!this.registrationLimiter.hit(meta.ip ?? 'inconnu')) {
      throw new HttpException('Trop de demandes d’appairage depuis cet appareil. Patientez une minute.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  @Get()
  @RequirePermissions(PERMISSIONS.DEVICES_READ)
  list(): Promise<DeviceDto[]> {
    return this.devices.list();
  }

  // --- Appairage (application mobile) --------------------------------------

  @Public()
  @Post('pair')
  pair(@Body(new ZodValidationPipe(pairDeviceSchema)) body: PairDeviceInput, @ReqMeta() meta: RequestMeta): Promise<DeviceRegistrationDto> {
    this.limit(meta);
    return this.devices.pair(body, meta);
  }

  @Public()
  @Post('register')
  register(@Body(new ZodValidationPipe(registerDeviceSchema)) body: RegisterDeviceInput, @ReqMeta() meta: RequestMeta): Promise<DeviceRegistrationDto> {
    this.limit(meta);
    return this.devices.register(body, meta);
  }

  /** L'appareil consulte son propre état (en attente, autorisé) avec son secret. */
  @Public()
  @Get('self')
  self(@Headers(DEVICE_SECRET_HEADER) secret: string | undefined, @ReqMeta() meta: RequestMeta): Promise<DeviceSelfDto> {
    return this.devices.self(secret, meta);
  }

  // --- QR codes d'appairage (administration) -------------------------------

  @Get('pairing-sessions')
  @RequirePermissions(PERMISSIONS.DEVICES_MANAGE)
  pairingSessions(): Promise<PairingSessionDto[]> {
    return this.devices.listPairingSessions();
  }

  @Post('pairing-sessions')
  @RequirePermissions(PERMISSIONS.DEVICES_MANAGE)
  createPairingSession(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createPairingSessionSchema)) body: CreatePairingSessionInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<CreatedPairingSessionDto> {
    return this.devices.createPairingSession(auth, body, meta);
  }

  @Post('pairing-sessions/:id/revoke')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.DEVICES_MANAGE)
  revokePairingSession(@CurrentAuth() auth: AuthContext, @Param('id', uuid) id: string, @ReqMeta() meta: RequestMeta): Promise<PairingSessionDto> {
    return this.devices.revokePairingSession(auth, id, meta);
  }

  // --- Un appareil -----------------------------------------------------------

  @Get(':id/sync-events')
  @RequirePermissions(PERMISSIONS.DEVICES_READ)
  syncEvents(@Param('id', uuid) id: string): Promise<DeviceSyncEventDto[]> {
    return this.devices.syncEvents(id);
  }

  @Post(':id/authorize')
  @RequirePermissions(PERMISSIONS.DEVICES_MANAGE)
  authorize(@CurrentAuth() auth: AuthContext, @Param('id', uuid) id: string, @ReqMeta() meta: RequestMeta): Promise<DeviceDto> {
    return this.devices.authorize(auth, id, meta);
  }

  @Post(':id/revoke')
  @RequirePermissions(PERMISSIONS.DEVICES_MANAGE)
  revoke(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(revokeSchema)) body: { reason?: string },
    @ReqMeta() meta: RequestMeta,
  ): Promise<DeviceDto> {
    return this.devices.revoke(auth, id, body.reason, meta);
  }
}
