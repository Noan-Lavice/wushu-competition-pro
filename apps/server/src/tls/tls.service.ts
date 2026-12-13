import type { Server as HttpServer } from 'node:http';
import { createServer, type Server as HttpsServer } from 'node:https';
import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { TlsInfoDto } from '@wcp/types';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { currentHosts, ensureTlsMaterial, type TlsMaterial } from './local-ca.js';

/** Vérifie les adresses de l'ordinateur toutes les 5 minutes (changement de Wi-Fi, DHCP). */
const REFRESH_MS = 5 * 60_000;

/**
 * HTTPS local, en plus de HTTP : un second port (4443 par défaut) qui sert la
 * même application. Les requêtes et les connexions temps réel reçues en HTTPS
 * sont confiées au serveur HTTP de Nest : une seule application, deux portes.
 */
@Injectable()
export class TlsService implements OnModuleDestroy {
  private readonly logger = new Logger(TlsService.name);
  private material: TlsMaterial | null = null;
  private server: HttpsServer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastError: string | null = null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  get enabled(): boolean {
    return this.config.tls.enabled;
  }

  /** Démarre le port HTTPS (appelé par main.ts après le démarrage HTTP). */
  async listen(httpServer: HttpServer, host: string): Promise<HttpsServer | null> {
    if (!this.enabled) return null;
    try {
      this.material = await ensureTlsMaterial(this.config.tls.directory);
    } catch (error) {
      this.lastError = `Certificats impossibles à préparer : ${error instanceof Error ? error.message : String(error)}`;
      this.logger.error(this.lastError);
      return null;
    }
    const server = createServer({ key: this.material.key, cert: this.material.cert, minVersion: 'TLSv1.2' });
    server.on('request', (req, res) => httpServer.emit('request', req, res));
    server.on('upgrade', (req, socket, head) => httpServer.emit('upgrade', req, socket, head));
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(this.config.tls.port, host, () => {
        server.off('error', reject);
        resolve();
      });
    }).catch((error: unknown) => {
      this.lastError = `Port HTTPS ${this.config.tls.port} indisponible : ${error instanceof Error ? error.message : String(error)}`;
      this.logger.error(this.lastError);
      throw error;
    });
    this.server = server;
    this.timer = setInterval(() => void this.refresh(), REFRESH_MS);
    this.timer.unref?.();
    return server;
  }

  /** Refait le certificat serveur si les adresses ont changé, sans couper le service. */
  async refresh(): Promise<boolean> {
    if (!this.server) return false;
    try {
      const material = await ensureTlsMaterial(this.config.tls.directory, currentHosts());
      if (material.renewed) {
        this.server.setSecureContext({ key: material.key, cert: material.cert, minVersion: 'TLSv1.2' });
        this.logger.log(`Certificat HTTPS refait pour : ${[...material.hosts.dns, ...material.hosts.ips].join(', ')}`);
      }
      this.material = material;
      this.lastError = null;
      return material.renewed;
    } catch (error) {
      this.lastError = `Renouvellement du certificat impossible : ${error instanceof Error ? error.message : String(error)}`;
      this.logger.error(this.lastError);
      return false;
    }
  }

  /** Autorité locale à installer sur les appareils (null si HTTPS désactivé). */
  authority(): { pem: string; der: Buffer; fingerprint: string } | null {
    if (!this.material) return null;
    return { pem: this.material.caCertPem, der: this.material.caCertDer, fingerprint: this.material.caFingerprint };
  }

  info(): TlsInfoDto {
    const material = this.material;
    const ips = material?.hosts.ips.filter((ip) => ip !== '127.0.0.1' && ip !== '::1') ?? [];
    return {
      enabled: this.enabled && this.server !== null,
      httpsPort: this.server ? this.config.tls.port : null,
      caFingerprint: material?.caFingerprint ?? null,
      caSubject: material?.caSubject ?? null,
      serverNotAfter: material?.serverNotAfter.toISOString() ?? null,
      hosts: material?.hosts ?? null,
      httpsUrls: this.server ? ips.map((ip) => `https://${ip}:${this.config.tls.port}`) : [],
      error: this.lastError,
    };
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.server?.close();
    this.server = null;
  }
}
