import { Module } from '@nestjs/common';
import { ImportService } from './import.service.js';
import { RegistrationsCoreModule } from './registrations-core.module.js';
import { RegistrationsController } from './registrations.controller.js';
import { RegistrationsService } from './registrations.service.js';
import { WeighInsService } from './weigh-ins.service.js';

@Module({
  imports: [RegistrationsCoreModule],
  controllers: [RegistrationsController],
  providers: [RegistrationsService, WeighInsService, ImportService],
})
export class RegistrationsModule {}
