import { Module } from '@nestjs/common';
import { PerformanceLiveService } from './performance-live.service.js';
import { TaoluController } from './taolu.controller.js';
import { TaoluGateway } from './taolu.gateway.js';
import { TaoluProgrammeService } from './taolu-programme.service.js';

@Module({
  controllers: [TaoluController],
  providers: [TaoluProgrammeService, PerformanceLiveService, TaoluGateway],
  exports: [PerformanceLiveService],
})
export class TaoluModule {}
