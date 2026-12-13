import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createApi, isOfflineError } from './api';

afterEach(() => {
  vi.unstubAllGlobals();
});

function respond(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
}

describe('client REST de l’application', () => {
  it('envoie le jeton de session et l’en-tête anti-CSRF exigé par le serveur', async () => {
    const fetchMock = respond(200, { ok: true });
    vi.stubGlobal('fetch', fetchMock);
    const api = createApi('http://192.168.1.10:4000/', () => 'jeton');
    await expect(api('/auth/me')).resolves.toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://192.168.1.10:4000/api/auth/me');
    const headers = new Headers(init.headers);
    expect(headers.get('authorization')).toBe('Bearer jeton');
    expect(headers.get('x-wcp-request')).toBe('1');
  });

  it('signale la fin de session sur un 401 quand un officiel était connecté', async () => {
    vi.stubGlobal('fetch', respond(401, { message: 'Session expirée' }));
    const onUnauthorized = vi.fn();
    const api = createApi('http://serveur:4000', () => 'jeton', onUnauthorized);
    const error = await api('/sanda/my-arenas').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(401);
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it('ne ferme pas de session sur un 401 sans jeton (mauvais mot de passe)', async () => {
    vi.stubGlobal('fetch', respond(401, { message: 'Identifiants invalides' }));
    const onUnauthorized = vi.fn();
    const api = createApi('http://serveur:4000', () => null, onUnauthorized);
    await expect(api('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('distingue un serveur injoignable (status 0) d’une erreur du serveur', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    const api = createApi('http://serveur:4000', () => 'jeton');
    const error = await api('/health').catch((e: unknown) => e);
    expect(isOfflineError(error)).toBe(true);

    vi.stubGlobal('fetch', respond(500, { message: 'Erreur interne' }));
    const serverError = await api('/health').catch((e: unknown) => e);
    expect(isOfflineError(serverError)).toBe(false);
    expect((serverError as ApiError).status).toBe(500);
  });
});
