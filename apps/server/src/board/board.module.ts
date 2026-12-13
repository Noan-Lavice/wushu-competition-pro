import { Module } from '@nestjs/common';
import { SandaModule } from '../sanda/sanda.module.js';
import { TaoluModule } from '../taolu/taolu.module.js';
import { BoardController } from './board.controller.js';
import { BoardService } from './board.service.js';

@Module({
  imports: [SandaModule, TaoluModule],
  controllers: [BoardController],
  providers: [BoardService],
  exports: [BoardService],
})
export class BoardModule {}
