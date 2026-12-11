import { Module } from '@nestjs/common';
import { ServerIdentityService } from './server-identity.service.js';
import { SystemController } from './system.controller.js';

@Module({
  controllers: [SystemController],
  providers: [ServerIdentityService],
  exports: [ServerIdentityService],
})
export class SystemModule {}
