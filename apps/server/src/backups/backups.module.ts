import { Module } from '@nestjs/common';
import { SystemModule } from '../system/system.module.js';
import { BackupSchedulerService } from './backup-scheduler.service.js';
import { BackupsController, MaintenanceController } from './backups.controller.js';
import { BackupsService } from './backups.service.js';
import { RestoreService } from './restore.service.js';

@Module({
  imports: [SystemModule],
  controllers: [BackupsController, MaintenanceController],
  providers: [BackupsService, RestoreService, BackupSchedulerService],
  exports: [BackupsService],
})
export class BackupsModule {}
