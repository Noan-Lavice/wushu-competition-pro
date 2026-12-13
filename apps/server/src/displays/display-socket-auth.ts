import { Injectable, type OnModuleInit } from '@nestjs/common';
import { DISPLAY_INACTIVE, RealtimeService } from '../realtime/realtime.service.js';
import { DisplayViewService } from './display-view.service.js';

/**
 * Connexion temps réel d'un écran public : le jeton du lien remplace la
 * session. L'écran rejoint seulement les salons qui le concernent (son écran,
 * sa compétition, son aire), dont les messages ne portent que des identifiants ;
 * il relit ensuite sa vue publique.
 */
@Injectable()
export class DisplaySocketAuth implements OnModuleInit {
  constructor(
    private readonly realtime: RealtimeService,
    private readonly views: DisplayViewService,
  ) {}

  onModuleInit(): void {
    this.realtime.setDisplayAuthenticator(async (token) => {
      const display = await this.views.identify(token);
      if (!display) return null;
      if (!display.isActive) return DISPLAY_INACTIVE;
      const rooms = [`display:${display.id}`, `competition:${display.competitionId}`];
      if (display.arenaId) rooms.push(`arena:${display.arenaId}`);
      return { displayId: display.id, rooms };
    });
  }
}
