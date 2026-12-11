import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';

/** Adaptateur Socket.IO avec les origines CORS issues de la configuration. */
export class ConfiguredIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly corsOrigins: string[],
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, {
      ...(options ?? {}),
      cors: this.corsOrigins.length > 0 ? { origin: this.corsOrigins, credentials: true } : undefined,
      // Détection rapide des déconnexions Wi-Fi.
      pingInterval: 10_000,
      pingTimeout: 8_000,
    } as ServerOptions);
  }
}
