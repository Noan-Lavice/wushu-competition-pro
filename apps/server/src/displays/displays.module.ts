import { Module } from '@nestjs/common';
import { RankingsModule } from '../rankings/rankings.module.js';
import { SandaModule } from '../sanda/sanda.module.js';
import { TaoluModule } from '../taolu/taolu.module.js';
import { DisplaySocketAuth } from './display-socket-auth.js';
import { DisplayViewService } from './display-view.service.js';
import { DisplayViewController, DisplaysController } from './displays.controller.js';
import { DisplaysService } from './displays.service.js';

@Module({
  imports: [SandaModule, TaoluModule, RankingsModule],
  controllers: [DisplaysController, DisplayViewController],
  providers: [DisplaysService, DisplayViewService, DisplaySocketAuth],
  exports: [DisplayViewService],
})
export class DisplaysModule {}
