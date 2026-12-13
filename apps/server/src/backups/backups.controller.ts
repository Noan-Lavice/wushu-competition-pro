import { tmpdir } from 'node:os';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { PERMISSIONS } from '@wcp/shared';
import type {
  BackupDirectoryCheckDto,
  BackupDto,
  BackupSettingsDto,
  BackupStatusSummaryDto,
  BackupVerificationDto,
  MaintenanceStatusDto,
  RestoreResultDto,
} from '@wcp/types';
import {
  type BackupSettingsInput,
  backupSettingsSchema,
  type CheckDirectoryInput,
  checkDirectorySchema,
  type CompetitionExportInput,
  competitionExportSchema,
  type RestoreBackupInput,
  restoreBackupSchema,
  type VerifyBackupInput,
  verifyBackupSchema,
} from '@wcp/validation';
import type { Response } from 'express';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth, Public, ReqMeta, RequirePermissions } from '../auth/decorators.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { MaintenanceService } from '../maintenance/maintenance.service.js';
import { actorOf, BackupsService } from './backups.service.js';
import { RestoreService } from './restore.service.js';

const uuid = new ParseUUIDPipe();
/** Taille maximale d'un fichier de sauvegarde envoyé depuis le navigateur. */
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;

interface UploadedBackupFile {
  path: string;
  originalname: string;
  size: number;
}

/** Sauvegardes, exports et restauration (administration du serveur). */
@Controller('backups')
export class BackupsController {
  constructor(
    private readonly backups: BackupsService,
    private readonly restoreService: RestoreService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  list(): Promise<BackupDto[]> {
    return this.backups.list();
  }

  @Get('status')
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  status(): Promise<BackupStatusSummaryDto> {
    return this.backups.status();
  }

  @Get('settings')
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  settings(): Promise<BackupSettingsDto> {
    return this.backups.getSettings();
  }

  @Put('settings')
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  updateSettings(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(backupSettingsSchema)) body: BackupSettingsInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<BackupSettingsDto> {
    return this.backups.updateSettings(auth, body, meta);
  }

  @Post('check-directory')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  checkDirectory(@Body(new ZodValidationPipe(checkDirectorySchema)) body: CheckDirectoryInput): Promise<BackupDirectoryCheckDto> {
    return this.backups.checkDirectory(body.path);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  create(@CurrentAuth() auth: AuthContext, @ReqMeta() meta: RequestMeta): Promise<BackupDto> {
    return this.backups.createFull('MANUAL', actorOf(auth), meta);
  }

  @Post('competition-export')
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  exportCompetition(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(competitionExportSchema)) body: CompetitionExportInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<BackupDto> {
    return this.backups.exportCompetition(body.competitionId, actorOf(auth), meta);
  }

  @Post('rescan')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  rescan(): Promise<{ added: number; updated: number; imported: number }> {
    return this.backups.runExclusive('relecture du dossier', () => this.backups.rescan());
  }

  @Post('import')
  @RequirePermissions(PERMISSIONS.BACKUPS_RESTORE)
  @UseInterceptors(FileInterceptor('file', { dest: tmpdir(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  importFile(
    @CurrentAuth() auth: AuthContext,
    @UploadedFile() file: UploadedBackupFile | undefined,
    @ReqMeta() meta: RequestMeta,
  ): Promise<BackupDto> {
    if (!file) throw new BadRequestException('Aucun fichier reçu (champ « file »).');
    return this.backups.importUploaded(file.path, file.originalname, actorOf(auth), meta);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  get(@Param('id', uuid) id: string): Promise<BackupDto> {
    return this.backups.get(id);
  }

  @Post(':id/verify')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  verify(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(verifyBackupSchema)) body: VerifyBackupInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<BackupVerificationDto> {
    return this.backups.verify(id, body.trialRestore, actorOf(auth), meta);
  }

  @Get(':id/download')
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  async download(@Param('id', uuid) id: string, @Res() res: Response): Promise<void> {
    const file = await this.backups.filePath(id);
    res.setHeader('Content-Type', file.contentType);
    res.download(file.path, file.fileName);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions([PERMISSIONS.BACKUPS_MANAGE, PERMISSIONS.BACKUPS_RESTORE])
  restore(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(restoreBackupSchema)) _body: RestoreBackupInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RestoreResultDto> {
    return this.restoreService.restore(id, actorOf(auth), meta);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  remove(@CurrentAuth() auth: AuthContext, @Param('id', uuid) id: string, @ReqMeta() meta: RequestMeta): Promise<void> {
    return this.backups.remove(id, auth, meta);
  }
}

/** État de maintenance (public : les appareils savent pourquoi le serveur ne répond pas). */
@Controller('system')
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Public()
  @Get('maintenance')
  status(): MaintenanceStatusDto {
    return this.maintenance.status();
  }
}
