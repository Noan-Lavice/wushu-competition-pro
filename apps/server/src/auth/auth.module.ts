import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { GrantsService } from './grants.service.js';
import { PermissionsGuard } from './permissions.guard.js';
import { SessionEvents } from './session-events.js';
import { SessionsService } from './sessions.service.js';

@Global()
@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionsService,
    GrantsService,
    SessionEvents,
    // Ordre important : authentification puis permissions.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
  exports: [AuthService, SessionsService, GrantsService, SessionEvents],
})
export class AuthModule {}
