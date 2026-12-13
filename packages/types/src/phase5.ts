// -----------------------------------------------------------------------------
// Phase 5 : appareils mobiles, appairage, synchronisation
// -----------------------------------------------------------------------------

/** Préfixe du contenu des QR codes d'appairage. */
export const PAIRING_QR_PREFIX = 'wcp1:';

/** Contenu du QR code d'appairage (JSON compact après le préfixe). */
export interface PairingQrPayload {
  /** Identifiant du serveur. */
  s: string;
  /** Adresses du serveur sur le réseau local (http://IP:port). */
  u: string[];
  /** Jeton d'appairage temporaire. */
  t: string;
  /** Expiration (ISO 8601). */
  e: string;
}

export interface PairingSessionDto {
  id: string;
  competitionId: string | null;
  competitionName: string | null;
  arenaId: string | null;
  arenaName: string | null;
  maxUses: number;
  useCount: number;
  createdAt: string;
  createdByName: string;
  expiresAt: string;
  revokedAt: string | null;
  /** ACTIVE, EXPIRED (dépassé), USED (toutes les utilisations prises), REVOKED. */
  state: 'ACTIVE' | 'EXPIRED' | 'USED' | 'REVOKED';
}

/** Réponse à la création d'une session d'appairage : le jeton n'est montré qu'une fois. */
export interface CreatedPairingSessionDto {
  session: PairingSessionDto;
  /** Texte du QR code (préfixe + JSON). */
  qr: string;
  payload: PairingQrPayload;
}

/** Réponse à l'appairage ou à l'enregistrement d'un appareil. */
export interface DeviceRegistrationDto {
  deviceId: string;
  /** Secret de l'appareil, montré une seule fois. */
  deviceSecret: string;
  status: 'PENDING' | 'AUTHORIZED' | 'REVOKED';
  serverId: string;
  competitionId: string | null;
  arenaId: string | null;
}

/** État d'un appareil vu par lui-même (en-tête X-WCP-Device). */
export interface DeviceSelfDto {
  deviceId: string;
  name: string;
  status: 'PENDING' | 'AUTHORIZED' | 'REVOKED';
  serverId: string;
  competitionId: string | null;
  competitionName: string | null;
  arenaId: string | null;
  arenaName: string | null;
}

export type SyncResultStatus = 'APPLIED' | 'DUPLICATE' | 'CONFLICT' | 'REJECTED' | 'RETRY';

export interface SyncEventResultDto {
  clientEventId: string;
  status: SyncResultStatus;
  /** Motif en français pour CONFLICT, REJECTED et RETRY. */
  message: string | null;
}

export interface SyncBatchResultDto {
  results: SyncEventResultDto[];
  serverTime: number;
}

/** Saisies reçues d'un appareil (écran Appareils). */
export interface DeviceSyncEventDto {
  id: string;
  clientEventId: string;
  kind: string;
  status: 'RECEIVED' | 'APPLIED' | 'DUPLICATE' | 'REJECTED' | 'CONFLICT';
  error: string | null;
  userName: string | null;
  clientCreatedAt: string;
  receivedAt: string;
}
