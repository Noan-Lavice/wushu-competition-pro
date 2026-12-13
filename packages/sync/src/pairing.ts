import { PAIRING_QR_PREFIX, type HealthDto, type PairingQrPayload } from '@wcp/types';

/** Port par défaut du serveur Wushu Competition Pro. */
export const DEFAULT_SERVER_PORT = 4000;

const URL_PATTERN = /^(https?):\/\/(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?)(?::(\d{1,5}))?\/*$/i;

/**
 * Transforme ce que l'utilisateur a saisi (« 192.168.1.20 », « 192.168.1.20:4000 »,
 * « http://serveur.local:4000/ ») en adresse de serveur « http://hôte:port ».
 * N'utilise pas l'objet URL, incomplet dans certains moteurs JavaScript mobiles.
 */
export function normalizeServerUrl(input: string, defaultPort = DEFAULT_SERVER_PORT): string {
  const raw = input.trim();
  if (!raw) throw new Error('Saisissez l’adresse du serveur.');
  const hasScheme = /^[a-z]+:\/\//i.test(raw);
  const candidate = hasScheme ? raw : `http://${raw}`;
  const match = URL_PATTERN.exec(candidate);
  if (!match) {
    throw new Error('Adresse du serveur invalide. Exemple : 192.168.1.20:4000');
  }
  const scheme = (match[1] ?? 'http').toLowerCase();
  const host = (match[2] ?? '').toLowerCase();
  let port = match[3] ? Number(match[3]) : null;
  if (port !== null && (port < 1 || port > 65535)) throw new Error('Numéro de port invalide (1 à 65535).');
  // Sans schéma ni port, on suppose le port du serveur Wushu Competition Pro.
  if (port === null && !hasScheme) port = defaultPort;
  return `${scheme}://${host}${port !== null ? `:${port}` : ''}`;
}

export interface ParsedPairingQr {
  payload: PairingQrPayload;
  /** Adresses normalisées, dans l'ordre du QR code. */
  urls: string[];
}

/** Lit et vérifie le contenu d'un QR code d'appairage. */
export function parsePairingQr(text: string, now: Date = new Date()): ParsedPairingQr {
  const raw = text.trim();
  if (!raw.startsWith(PAIRING_QR_PREFIX)) {
    throw new Error('Ce QR code n’est pas un QR code d’appairage Wushu Competition Pro.');
  }
  let data: unknown;
  try {
    data = JSON.parse(raw.slice(PAIRING_QR_PREFIX.length));
  } catch {
    throw new Error('QR code d’appairage illisible : générez-en un nouveau.');
  }
  const p = data as Partial<PairingQrPayload> | null;
  if (
    !p ||
    typeof p.s !== 'string' ||
    typeof p.t !== 'string' ||
    typeof p.e !== 'string' ||
    !Array.isArray(p.u) ||
    !p.u.length ||
    !p.u.every((u) => typeof u === 'string')
  ) {
    throw new Error('QR code d’appairage incomplet : générez-en un nouveau.');
  }
  const expiresAt = Date.parse(p.e);
  if (Number.isNaN(expiresAt)) throw new Error('QR code d’appairage illisible : générez-en un nouveau.');
  if (expiresAt <= now.getTime()) throw new Error('Ce QR code d’appairage a expiré : demandez-en un nouveau.');
  const urls: string[] = [];
  for (const u of p.u) {
    try {
      const url = normalizeServerUrl(u);
      if (!urls.includes(url)) urls.push(url);
    } catch {
      // Adresse illisible ignorée : les autres peuvent fonctionner.
    }
  }
  if (!urls.length) throw new Error('Le QR code ne contient aucune adresse de serveur utilisable.');
  return { payload: { s: p.s, t: p.t, e: p.e, u: p.u }, urls };
}

export interface ReachableServer {
  url: string;
  health: HealthDto;
  latencyMs: number;
}

/**
 * Essaie toutes les adresses en parallèle et garde la première qui répond avec
 * le bon identifiant de serveur. Sinon, l'erreur liste ce qui a échoué.
 */
export async function pickReachableServer(
  urls: readonly string[],
  probe: (url: string) => Promise<HealthDto>,
  options: { expectedServerId?: string; clock?: () => number } = {},
): Promise<ReachableServer> {
  const clock = options.clock ?? (() => Date.now());
  if (!urls.length) throw new Error('Aucune adresse de serveur à essayer.');
  const failures: string[] = [];
  return new Promise<ReachableServer>((resolve, reject) => {
    let remaining = urls.length;
    let settled = false;
    const fail = (url: string, reason: string) => {
      failures.push(`${url} : ${reason}`);
      remaining -= 1;
      if (remaining === 0 && !settled) {
        settled = true;
        reject(new Error(`Serveur injoignable.\n${failures.join('\n')}`));
      }
    };
    for (const url of urls) {
      const start = clock();
      probe(url).then(
        (health) => {
          if (settled) return;
          if (!health || typeof health.serverId !== 'string') return fail(url, 'ce n’est pas un serveur Wushu Competition Pro');
          if (options.expectedServerId && health.serverId !== options.expectedServerId) {
            return fail(url, 'un autre serveur Wushu Competition Pro répond à cette adresse');
          }
          settled = true;
          resolve({ url, health, latencyMs: Math.max(0, clock() - start) });
        },
        (error: unknown) => fail(url, error instanceof Error ? error.message : String(error)),
      );
    }
  });
}

/**
 * Écart entre l'horloge du serveur et celle de l'appareil (ms), estimé sur un
 * aller-retour : serveur ≈ appareil + écart. Sert à afficher le chronomètre
 * officiel ; l'heure officielle reste celle du serveur.
 */
export function estimateServerOffset(requestStartMs: number, responseEndMs: number, serverTimeMs: number): number {
  return Math.round(serverTimeMs - (requestStartMs + responseEndMs) / 2);
}
