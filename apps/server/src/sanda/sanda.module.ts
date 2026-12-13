import { Module } from '@nestjs/common';
import { BracketsService } from './brackets.service.js';
import { MatchLiveService } from './match-live.service.js';
import { MatchesService } from './matches.service.js';
import { OfficialsService } from './officials.service.js';
import { MyArenasController, SandaController } from './sanda.controller.js';
import { SandaGateway } from './sanda.gateway.js';

@Module({
  controllers: [SandaController, MyArenasController],
  providers: [BracketsService, MatchesService, OfficialsService, MatchLiveService, SandaGateway],
  exports: [BracketsService, MatchLiveService],
})
export class SandaModule {}
