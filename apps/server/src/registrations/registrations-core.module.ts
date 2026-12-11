import { Module } from '@nestjs/common';
import { EligibilityService } from './eligibility.service.js';

/** Services partagés par les athlètes, les inscriptions et les pesées. */
@Module({
  providers: [EligibilityService],
  exports: [EligibilityService],
})
export class RegistrationsCoreModule {}
