import { CSRF_HEADER_NAME } from '@wcp/shared';
import type { ApiErrorBody } from '@wcp/types';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly issues: ApiErrorBody['issues'] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Erreurs de validation indexées par champ. */
  get fieldErrors(): Record<string, string> {
    return firstErrorPerField((this.issues ?? []).map((issue) => ({ path: [issue.path], message: issue.message })));
  }
}

/**
 * Transforme une liste d'erreurs de validation en message par champ.
 * Seule la première erreur d'un champ est gardée (la plus élémentaire :
 * « trop court » avant « doit contenir un chiffre »).
 */
export function firstErrorPerField(issues: readonly { path: readonly PropertyKey[]; message: string }[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join('.');
    if (!(key in errors)) errors[key] = issue.message;
  }
  return errors;
}

type QueryValue = string | number | boolean | undefined | null;

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, QueryValue>;
}

export function buildUrl(path: string, query?: Record<string, QueryValue>, origin = 'http://local'): string {
  const url = new URL(`/api${path}`, origin);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  return `${url.pathname}${url.search}`;
}

/**
 * Appel de l'API locale. Même origine que l'interface : le cookie de session
 * httpOnly est envoyé automatiquement ; l'en-tête anti-CSRF est ajouté.
 */
export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      headers: {
        [CSRF_HEADER_NAME]: '1',
        ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      'Serveur injoignable. Vérifiez que cet appareil est connecté au réseau de la compétition et que le serveur est démarré.',
    );
  }

  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as (ApiErrorBody & T) | null;
  if (!response.ok) {
    throw new ApiError(response.status, data?.message ?? `Erreur ${response.status}`, data?.issues);
  }
  return data as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Erreur inconnue';
}
