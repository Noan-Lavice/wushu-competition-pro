import { CSRF_HEADER_NAME } from '@wcp/shared';
import { requestJson, SyncTransportError, type FetchLike } from '@wcp/sync';

/** Erreur d'appel au serveur. status = 0 : serveur injoignable ou sans réponse. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export type Api = <T>(path: string, options?: ApiOptions) => Promise<T>;

const fetchImpl = (...args: Parameters<FetchLike>) => (globalThis.fetch as unknown as FetchLike)(...args);

/** Appels REST au serveur appairé, avec le jeton de session de l'officiel. */
export function createApi(baseUrl: string, getToken: () => string | null, onUnauthorized?: () => void): Api {
  const base = baseUrl.replace(/\/+$/, '');
  return async <T>(path: string, options: ApiOptions = {}) => {
    const token = getToken();
    try {
      return await requestJson<T>(
        fetchImpl,
        `${base}/api${path}`,
        {
          method: options.method ?? 'GET',
          headers: { [CSRF_HEADER_NAME]: '1', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
          body: options.body,
        },
        options.timeoutMs ?? 10_000,
      );
    } catch (error) {
      if (error instanceof SyncTransportError) {
        const status = error.kind === 'http' ? (error.status ?? 500) : 0;
        if (status === 401 && token) onUnauthorized?.();
        throw new ApiError(error.message, status);
      }
      throw error;
    }
  };
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export function isOfflineError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 0;
}
