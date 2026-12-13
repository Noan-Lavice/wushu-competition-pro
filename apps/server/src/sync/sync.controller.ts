import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import type { SyncBatchResultDto } from '@wcp/types';
import { type SyncBatchInput, syncBatchSchema } from '@wcp/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, ReqMeta } from '../auth/decorators.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { SyncService } from './sync.service.js';

@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  /**
   * Saisies d'un appareil (file d'attente locale). Les droits sont contrôlés
   * saisie par saisie par les services métier, comme pour une saisie en direct.
   */
  @Post('events')
  @HttpCode(HttpStatus.OK)
  receive(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(syncBatchSchema)) body: SyncBatchInput, @ReqMeta() meta: RequestMeta): Promise<SyncBatchResultDto> {
    return this.sync.receive(auth, body, meta);
  }
}
