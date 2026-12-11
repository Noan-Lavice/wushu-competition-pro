import { Module } from '@nestjs/common';
import { ArenasService } from './arenas.service.js';
import { CompetitionsController } from './competitions.controller.js';
import { CompetitionsService } from './competitions.service.js';

@Module({
  controllers: [CompetitionsController],
  providers: [CompetitionsService, ArenasService],
  exports: [CompetitionsService],
})
export class CompetitionsModule {}
