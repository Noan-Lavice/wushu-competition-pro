import { Module } from '@nestjs/common';
import { TlsService } from '../tls/tls.service.js';
import { ServerIdentityService } from './server-identity.service.js';
import { CertificateController, SystemController } from './system.controller.js';

@Module({
  controllers: [SystemController, CertificateController],
  providers: [ServerIdentityService, TlsService],
  exports: [ServerIdentityService, TlsService],
})
export class SystemModule {}
