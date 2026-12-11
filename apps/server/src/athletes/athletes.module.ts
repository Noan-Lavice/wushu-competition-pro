import { Module } from '@nestjs/common';
import { RegistrationsCoreModule } from '../registrations/registrations-core.module.js';
import { AthletesController } from './athletes.controller.js';
import { AthletesService } from './athletes.service.js';

@Module({
  imports: [RegistrationsCoreModule],
  controllers: [AthletesController],
  providers: [AthletesService],
  exports: [AthletesService],
})
export class AthletesModule {}
