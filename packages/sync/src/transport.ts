import type { SyncBatchResultDto } from '@wcp/types';
import type { SyncEventInput } from '@wcp/validation';

/**
 * Échec d'un envoi :
 *  - network : serveur injoignable (Wi-Fi coupé, serveur arrêté) ;
 *  - timeout : pas de réponse à temps (la requête a pu arriver : le renvoi est sans risque) ;
 *  - http : le serveur a répondu avec une erreur (status renseigné).
 */
export class SyncTransportError extends Error {
  constructor(
    readonly kind: 'network' | 'timeout' | 'http',
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'SyncTransportError';
  }
}

export interface SyncTransport {
  send(events: SyncEventInput[]): Promise<SyncBatchResultDto>;
}

export type FetchLike = (input: string, init: {
  method: string;
  headers: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

export interface HttpTransportOptions {
  /** Adresse du serveur, par exemple http://192.168.1.20:4000 */
  baseUrl: string;
  /** Jeton de la session de l'officiel connecté sur l'appareil. */
  getToken: () => string | null | Promise<string | null>;
  fetch?: FetchLike;
  timeoutMs?: number;
}

/** Extrait le message d'erreur français renvoyé par le serveur. */
export function serverErrorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === 'object') {
    const message = (body as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
    if (Array.isArray(message) && message.length) return message.map(String).join(', ');
  }
  return fallback;
}

/** Requête JSON avec délai maximal, qui classe les échecs (réseau, délai, HTTP). */
export async function requestJson<T>(
  fetchImpl: FetchLike,
  url: string,
  init: { method: string; headers?: Record<string, string>; body?: unknown },
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  let response: Awaited<ReturnType<FetchLike>>;
  try {
    response = await fetchImpl(url, {
      method: init.method,
      headers: { Accept: 'application/json', ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    if (timedOut) throw new SyncTransportError('timeout', 'Le serveur ne répond pas (délai dépassé).');
    throw new SyncTransportError('network', `Serveur injoignable : ${error instanceof Error ? error.message : String(error)}`);
  }
  let body: unknown = null;
  try {
    const text = await response.text();
    body = text ? JSON.parse(text) : null;
  } catch (error) {
    clearTimeout(timer);
    if (timedOut) throw new SyncTransportError('timeout', 'Le serveur ne répond pas (délai dépassé).');
    if (!response.ok) throw new SyncTransportError('http', `Erreur ${response.status} du serveur`, response.status);
    throw new SyncTransportError('network', `Réponse illisible du serveur : ${error instanceof Error ? error.message : String(error)}`);
  }
  clearTimeout(timer);
  if (!response.ok) {
    throw new SyncTransportError('http', serverErrorMessage(body, `Erreur ${response.status} du serveur`), response.status);
  }
  return body as T;
}

/** Envoi des saisies au serveur : POST /api/sync/events avec le jeton de session. */
export function createHttpTransport(options: HttpTransportOptions): SyncTransport {
  const fetchImpl = options.fetch ?? (globalThis.fetch as unknown as FetchLike);
  const base = options.baseUrl.replace(/\/+$/, '');
  return {
    async send(events) {
      const token = await options.getToken();
      if (!token) throw new SyncTransportError('http', 'Aucun officiel connecté sur cet appareil.', 401);
      return requestJson<SyncBatchResultDto>(
        fetchImpl,
        `${base}/api/sync/events`,
        { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: { events } },
        options.timeoutMs ?? 10_000,
      );
    },
  };
}
