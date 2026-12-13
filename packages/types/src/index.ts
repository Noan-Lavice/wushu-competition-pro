import type { PermissionCode, RoleScope } from '@wcp/shared';

/** Réponse paginée standard de l'API. */
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** Format d'erreur standard de l'API. */
export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string;
  /** Détail des erreurs de validation, champ par champ. */
  issues?: { path: string; message: string }[];
}

export interface GrantDto {
  id: string;
  roleCode: string;
  roleLabel: string;
  scope: RoleScope;
  competitionId: string | null;
  competitionName: string | null;
  arenaId: string | null;
  arenaName: string | null;
  permissions: string[];
  grantedAt: string;
}

export interface AuthUserDto {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  grants: GrantDto[];
  /** Permissions détenues en périmètre global (raccourci pour l'interface). */
  globalPermissions: PermissionCode[];
  isSystemAdmin: boolean;
}

export interface LoginResponseDto {
  user: AuthUserDto;
  session: { id: string; expiresAt: string };
  /** Présent uniquement pour client = 'device'. */
  token?: string;
}

export interface UserSummaryDto {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  lockedUntil: string | null;
  createdAt: string;
  roles: GrantDto[];
}

export interface SessionDto {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  ip: string | null;
  userAgent: string | null;
  client: 'web' | 'device';
  current: boolean;
  revokedAt: string | null;
}

export interface PermissionDto {
  code: string;
  module: string;
  label: string;
  description: string;
  sensitive: boolean;
}

export interface RoleDto {
  id: string;
  code: string;
  label: string;
  description: string | null;
  isSystem: boolean;
  allowedScopes: RoleScope[];
  permissions: string[];
  assignmentCount: number;
}

export interface AuditLogDto {
  id: string;
  at: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  competitionId: string | null;
  actor: { id: string; username: string; displayName: string } | null;
  ip: string | null;
  before: unknown;
  after: unknown;
  metadata: unknown;
}

export interface LoginEventDto {
  id: string;
  at: string;
  username: string;
  userId: string | null;
  success: boolean;
  reason: string | null;
  ip: string | null;
  userAgent: string | null;
}

export type DeviceStatus = 'PENDING' | 'AUTHORIZED' | 'REVOKED';

export interface DeviceDto {
  id: string;
  name: string;
  platform: string;
  kind: string;
  status: DeviceStatus;
  appVersion: string | null;
  competitionName: string | null;
  arenaName: string | null;
  /** Appairé par QR code (sinon : enregistré à la main, à autoriser). */
  paired: boolean;
  activeSessions: number;
  lastSeenAt: string | null;
  lastIp: string | null;
  createdAt: string;
  authorizedAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
}

export interface NetworkAddressDto {
  interfaceName: string;
  address: string;
  family: 'IPv4' | 'IPv6';
  internal: boolean;
  /** URL à saisir sur les appareils du réseau local. */
  url: string;
}

export interface SystemInfoDto {
  appName: string;
  version: string;
  serverId: string;
  host: string;
  port: number;
  startedAt: string;
  uptimeSeconds: number;
  nodeVersion: string;
  platform: string;
  database: { connected: boolean; latencyMs: number | null; version: string | null };
  addresses: NetworkAddressDto[];
  realtime: { connectedClients: number };
  /** Nom de l'ordinateur serveur. */
  hostname: string;
  /** HTTPS local (phase 7). */
  tls: import('./phase7.js').TlsInfoDto;
  /** Pare-feu et profils réseau (Windows). */
  firewall: import('./phase7.js').FirewallStatusDto;
}

export interface HealthDto {
  status: 'ok' | 'degraded';
  serverTime: string;
  database: 'up' | 'down';
  /** Identifiant du serveur : l'application vérifie qu'elle parle au serveur appairé. */
  serverId: string;
  appName: string;
  version: string;
}

/**
 * Résumé du tableau de bord. Chaque bloc vaut null si l'utilisateur n'a pas la
 * permission de le consulter.
 */
export interface DashboardSummaryDto {
  users: { total: number; active: number; locked: number } | null;
  activeSessions: number | null;
  devices: { authorized: number; pending: number; revoked: number } | null;
  competitions: { total: number; byStatus: Record<string, number> } | null;
  loginFailuresLast24h: number | null;
  recentActions: AuditLogDto[] | null;
  database: { connected: boolean; latencyMs: number | null };
}

/** Réponse à `time:sync` : permet au client d'estimer son décalage d'horloge. */
export interface TimeSyncResponse {
  clientSentAt: number;
  serverReceivedAt: number;
  serverSentAt: number;
}
export * from './phase2.js';
export * from './phase3.js';
export * from './phase4.js';
export * from './phase5.js';
export * from './phase6.js';
export * from './phase7.js';
