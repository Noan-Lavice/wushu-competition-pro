import 'reflect-metadata';
import { X509Certificate } from 'node:crypto';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:https';
import { afterAll, describe, expect, it } from 'vitest';
import { CA_CERT_FILE, ensureTlsMaterial } from './local-ca.js';

const dir = mkdtempSync(join(tmpdir(), 'wcp-tls-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const hosts = { dns: ['localhost', 'poste-table'], ips: ['127.0.0.1', '192.168.1.20'] };

describe('certificats HTTPS locaux', () => {
  it('crée une autorité locale et un certificat serveur couvrant noms et adresses', async () => {
    const material = await ensureTlsMaterial(dir, hosts);
    expect(material.renewed).toBe(true);
    const server = new X509Certificate(material.cert);
    const ca = new X509Certificate(material.caCertPem);
    expect(ca.ca).toBe(true);
    expect(server.ca).toBe(false);
    expect(server.verify(ca.publicKey)).toBe(true);
    expect(server.subjectAltName).toContain('IP Address:192.168.1.20');
    expect(server.subjectAltName).toContain('DNS:poste-table');
    expect(server.checkIP('192.168.1.20')).toBe('192.168.1.20');
    const days = (new Date(server.validTo).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeLessThanOrEqual(398);
    expect(material.caFingerprint).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    if (process.platform !== 'win32') expect(statSync(join(dir, 'autorite-locale.key')).mode & 0o077).toBe(0);
  });

  it('garde le même certificat tant que les adresses ne changent pas, le refait sinon (même AC)', async () => {
    const first = await ensureTlsMaterial(dir, hosts);
    expect(first.renewed).toBe(false);
    const moved = await ensureTlsMaterial(dir, { ...hosts, ips: [...hosts.ips, '10.0.0.5'] });
    expect(moved.renewed).toBe(true);
    expect(moved.caFingerprint).toBe(first.caFingerprint);
    expect(new X509Certificate(moved.cert).checkIP('10.0.0.5')).toBe('10.0.0.5');
    const later = await ensureTlsMaterial(dir, { ...hosts, ips: [...hosts.ips, '10.0.0.5'] }, new Date(Date.now() + 380 * 86_400_000));
    expect(later.renewed).toBe(true);
  });

  it('une vraie connexion TLS est acceptée par un client qui fait confiance à l’AC', async () => {
    const material = await ensureTlsMaterial(dir, hosts);
    const server = createServer({ key: material.key, cert: material.cert }, (_req, res) => res.end('ok'));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    const body = await new Promise<string>((resolve, reject) => {
      request({ host: '127.0.0.1', port, path: '/', ca: material.caCertPem, servername: 'localhost' }, (res) => {
        let data = '';
        res.on('data', (c: Buffer) => (data += c.toString()));
        res.on('end', () => resolve(data));
      })
        .on('error', reject)
        .end();
    });
    const refused = await new Promise<string>((resolve) => {
      request({ host: '127.0.0.1', port, path: '/' }, () => resolve('accepté'))
        .on('error', (error: NodeJS.ErrnoException) => resolve(error.code ?? 'erreur'))
        .end();
    });
    server.close();
    expect(body).toBe('ok');
    expect(refused).not.toBe('accepté');
    expect(CA_CERT_FILE).toBe('autorite-locale.crt');
  });
});
