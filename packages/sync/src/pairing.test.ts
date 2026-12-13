import type { HealthDto } from '@wcp/types';
import { describe, expect, it } from 'vitest';
import { estimateServerOffset, normalizeServerUrl, parsePairingQr, pickReachableServer } from './pairing.js';
import { SyncTransportError, createHttpTransport, requestJson, type FetchLike } from './transport.js';

const health = (serverId: string): HealthDto => ({
  status: 'ok',
  serverTime: new Date().toISOString(),
  database: 'up',
  serverId,
  appName: 'Wushu Competition Pro',
  version: '0.5.0',
});

describe('adresse du serveur saisie à la main', () => {
  it.each([
    ['192.168.1.20', 'http://192.168.1.20:4000'],
    [' 192.168.1.20:4100 ', 'http://192.168.1.20:4100'],
    ['http://192.168.1.20:4000/', 'http://192.168.1.20:4000'],
    ['HTTP://Serveur.Local:4000', 'http://serveur.local:4000'],
    ['https://wcp.lan', 'https://wcp.lan'],
    ['[fe80::1]:4000', 'http://[fe80::1]:4000'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeServerUrl(input)).toBe(expected);
  });

  it.each(['', 'ftp://192.168.1.20', '192.168.1.20:99999', 'http://192.168.1.20:4000/api', 'serveur wushu'])('refuse « %s »', (input) => {
    expect(() => normalizeServerUrl(input)).toThrow();
  });
});

describe('QR code d’appairage', () => {
  const now = new Date('2026-12-13T10:00:00.000Z');
  const qr = (payload: unknown) => `wcp1:${JSON.stringify(payload)}`;
  const valid = { s: 'srv', u: ['http://192.168.1.20:4000', 'http://10.0.0.5:4000', 'http://192.168.1.20:4000'], t: 'a'.repeat(43), e: '2026-12-13T10:30:00.000Z' };

  it('lit le QR code et dédoublonne les adresses', () => {
    expect(parsePairingQr(qr(valid), now)).toEqual({
      payload: valid,
      urls: ['http://192.168.1.20:4000', 'http://10.0.0.5:4000'],
    });
  });

  it('refuse un QR code étranger, illisible, incomplet ou expiré', () => {
    expect(() => parsePairingQr('https://exemple.fr', now)).toThrow(/n’est pas un QR code d’appairage/);
    expect(() => parsePairingQr('wcp1:{pas du json', now)).toThrow(/illisible/);
    expect(() => parsePairingQr(qr({ ...valid, t: undefined }), now)).toThrow(/incomplet/);
    expect(() => parsePairingQr(qr({ ...valid, u: [] }), now)).toThrow(/incomplet/);
    expect(() => parsePairingQr(qr({ ...valid, e: '2026-12-13T09:59:59.000Z' }), now)).toThrow(/expiré/);
    expect(() => parsePairingQr(qr({ ...valid, u: ['ftp://x'] }), now)).toThrow(/aucune adresse/);
  });
});

describe('choix de l’adresse qui répond', () => {
  it('garde la première adresse du bon serveur', async () => {
    const result = await pickReachableServer(['http://a:4000', 'http://b:4000', 'http://c:4000'], async (url) => {
      if (url === 'http://a:4000') throw new Error('ECONNREFUSED');
      if (url === 'http://b:4000') return health('autre');
      return health('srv');
    }, { expectedServerId: 'srv' });
    expect(result.url).toBe('http://c:4000');
    expect(result.health.serverId).toBe('srv');
  });

  it('explique pourquoi aucune adresse ne convient', async () => {
    await expect(
      pickReachableServer(['http://a:4000', 'http://b:4000'], async (url) => {
        if (url === 'http://a:4000') throw new Error('ECONNREFUSED');
        return health('autre');
      }, { expectedServerId: 'srv' }),
    ).rejects.toThrow(/http:\/\/a:4000 : ECONNREFUSED[\s\S]*http:\/\/b:4000 : un autre serveur/);
  });
});

describe('écart d’horloge', () => {
  it('prend le milieu de l’aller-retour', () => {
    expect(estimateServerOffset(1_000, 1_100, 5_050)).toBe(4_000);
  });
});

describe('envoi HTTP', () => {
  const ok = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

  it('envoie le lot avec le jeton de session', async () => {
    const calls: Array<{ url: string; headers: Record<string, string>; body?: string }> = [];
    const fetch: FetchLike = async (url, init) => {
      calls.push({ url, headers: init.headers, body: init.body });
      return ok({ results: [], serverTime: 1 });
    };
    const transport = createHttpTransport({ baseUrl: 'http://srv:4000/', getToken: () => 'jeton', fetch });
    await transport.send([]);
    expect(calls[0]?.url).toBe('http://srv:4000/api/sync/events');
    expect(calls[0]?.headers.Authorization).toBe('Bearer jeton');
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({ events: [] });
  });

  it('classe les échecs : réseau, délai, erreur HTTP avec le message du serveur', async () => {
    await expect(requestJson(async () => { throw new TypeError('Network request failed'); }, 'http://x', { method: 'GET' }, 1_000)).rejects.toMatchObject({
      kind: 'network',
    });
    const never: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    await expect(requestJson(never, 'http://x', { method: 'GET' }, 10)).rejects.toMatchObject({ kind: 'timeout' });
    const error = await requestJson(async () => ok({ message: 'Appareil révoqué' }, 403), 'http://x', { method: 'GET' }, 1_000).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SyncTransportError);
    expect(error).toMatchObject({ kind: 'http', status: 403, message: 'Appareil révoqué' });
  });

  it('refuse d’envoyer sans officiel connecté', async () => {
    const transport = createHttpTransport({ baseUrl: 'http://srv:4000', getToken: () => null, fetch: async () => ok({}) });
    await expect(transport.send([])).rejects.toMatchObject({ kind: 'http', status: 401 });
  });
});
