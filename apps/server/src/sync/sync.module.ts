import { Module } from '@nestjs/common';
import { SandaModule } from '../sanda/sanda.module.js';
import { TaoluModule } from '../taolu/taolu.module.js';
import { SyncController } from './sync.controller.js';
import { SyncService } from './sync.service.js';

@Module({
  imports: [SandaModule, TaoluModule],
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
