import { REALTIME_EVENTS, REALTIME_NAMESPACE } from '@wcp/shared';
import {
  createHttpTransport,
  normalizeServerUrl,
  Outbox,
  parsePairingQr,
  pickReachableServer,
  requestJson,
  SyncEngine,
  type FetchLike,
  type NewSyncEvent,
  type OutboxCounts,
  type OutboxEntry,
  type SyncEngineState,
} from '@wcp/sync';
import type { AuthUserDto, DeviceRegistrationDto, DeviceSelfDto, HealthDto, LoginResponseDto, TimeSyncResponse } from '@wcp/types';
import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState as RNAppState } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import { ApiError, createApi, type Api } from '../lib/api';
import { openAppDatabase } from '../lib/database';
import { APP_VERSION, devicePlatform, type DeviceKind } from '../lib/device-identity';
import { deleteSecureItem, getSecureItem, setSecureItem } from '../lib/secure-storage';

const KEYS = { config: 'wcp.device', secret: 'wcp.device-secret', session: 'wcp.session' } as const;

/** Serveur appairé et identité de l'appareil (stockage sécurisé). */
export interface DeviceConfig {
  serverId: string;
  serverUrl: string;
  /** Adresses connues du serveur (QR code), pour changer de réseau. */
  serverUrls: string[];
  deviceId: string;
  deviceName: string;
  kind: DeviceKind;
  status: 'PENDING' | 'AUTHORIZED' | 'REVOKED';
  competitionId: string | null;
  competitionName: string | null;
  arenaId: string | null;
  arenaName: string | null;
  pairedAt: string;
}

export interface StoredSession {
  token: string;
  sessionId: string;
  expiresAt: string;
  user: AuthUserDto;
}

export interface DeviceIdentityInput {
  name: string;
  kind: DeviceKind;
}

export interface RealtimeStatus {
  connected: boolean;
  /** Écart serveur − appareil (ms). */
  clockOffsetMs: number | null;
  roundTripMs: number | null;
}

interface AppStateValue {
  ready: boolean;
  startupError: string | null;
  config: DeviceConfig | null;
  session: StoredSession | null;
  /** Message à montrer sur l'écran de connexion (session fermée, appareil révoqué…). */
  notice: string | null;
  /** Incrémenté quand le serveur ferme la session (révocation, expiration) : l'application revient à l'accueil. */
  sessionEndedCount: number;
  api: Api;
  outbox: Outbox | null;
  sync: SyncEngineState;
  counts: OutboxCounts;
  /** Incrémenté à chaque changement de la file : les écrans relisent l'historique. */
  outboxVersion: number;
  realtime: RealtimeStatus;
  socket: Socket | null;
  pairWithQr(text: string, identity: DeviceIdentityInput): Promise<void>;
  registerManually(address: string, identity: DeviceIdentityInput): Promise<void>;
  refreshDevice(): Promise<DeviceSelfDto | null>;
  switchServerUrl(url: string): Promise<HealthDto>;
  forgetServer(): Promise<void>;
  login(username: string, password: string): Promise<AuthUserDto>;
  logout(): Promise<void>;
  updateUser(user: AuthUserDto): Promise<void>;
  enqueue(input: { event: NewSyncEvent; summary: string }): Promise<OutboxEntry>;
  syncNow(): void;
  refreshCounts(): Promise<void>;
  clearNotice(): void;
}

const emptyCounts: OutboxCounts = { pending: 0, pendingOtherUsers: 0, confirmed: 0, needsAttention: 0 };
const initialSync: SyncEngineState = {
  status: 'stopped',
  lastSuccessAt: null,
  lastAttemptAt: null,
  lastError: null,
  nextAttemptAt: null,
  consecutiveFailures: 0,
  lastReport: null,
};

const AppStateContext = createContext<AppStateValue | null>(null);

const fetchImpl: FetchLike = (...args) => (globalThis.fetch as unknown as FetchLike)(...args);

/** Interroge /api/system/health : vérifie qu'un serveur Wushu Competition Pro répond. */
export function probeHealth(url: string, timeoutMs = 4_000): Promise<HealthDto> {
  return requestJson<HealthDto>(fetchImpl, `${url}/api/system/health`, { method: 'GET' }, timeoutMs);
}

async function readJson<T>(key: string): Promise<T | null> {
  const raw = await getSecureItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function measureClock(socket: Socket): Promise<{ offset: number; rtt: number }> {
  const clientSentAt = Date.now();
  const response = (await socket.timeout(5000).emitWithAck(REALTIME_EVENTS.TIME_SYNC, { clientSentAt })) as TimeSyncResponse;
  const clientReceivedAt = Date.now();
  const rtt = clientReceivedAt - clientSentAt - (response.serverSentAt - response.serverReceivedAt);
  const offset = (response.serverReceivedAt - clientSentAt + (response.serverSentAt - clientReceivedAt)) / 2;
  return { offset: Math.round(offset), rtt: Math.max(0, Math.round(rtt)) };
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [config, setConfig] = useState<DeviceConfig | null>(null);
  const [session, setSession] = useState<StoredSession | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sessionEndedCount, setSessionEndedCount] = useState(0);
  const [outbox, setOutbox] = useState<Outbox | null>(null);
  const [sync, setSync] = useState<SyncEngineState>(initialSync);
  const [counts, setCounts] = useState<OutboxCounts>(emptyCounts);
  const [outboxVersion, setOutboxVersion] = useState(0);
  const [realtime, setRealtime] = useState<RealtimeStatus>({ connected: false, clockOffsetMs: null, roundTripMs: null });
  const [socket, setSocket] = useState<Socket | null>(null);

  const configRef = useRef(config);
  configRef.current = config;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const engineRef = useRef<SyncEngine | null>(null);

  // --- Démarrage : base locale, file d'attente, appairage et session enregistrés ---
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const db = await openAppDatabase();
        const box = new Outbox(db, { newId: () => Crypto.randomUUID() });
        await box.init();
        // Historique confirmé de plus de 30 jours : effacé (jamais les saisies en attente).
        await box.prune(new Date(Date.now() - 30 * 24 * 3600 * 1000));
        const [storedConfig, storedSession] = await Promise.all([readJson<DeviceConfig>(KEYS.config), readJson<StoredSession>(KEYS.session)]);
        if (cancelled) return;
        setOutbox(box);
        setConfig(storedConfig);
        setSession(storedConfig && storedSession && Date.parse(storedSession.expiresAt) > Date.now() ? storedSession : null);
        // Repère lu par l'essai automatique sur émulateur et simulateur (journal du système).
        console.info('[wcp] Démarrage terminé');
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`[wcp] Démarrage impossible : ${message}`);
        if (!cancelled) setStartupError(message);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const saveConfig = useCallback(async (next: DeviceConfig | null) => {
    if (next) await setSecureItem(KEYS.config, JSON.stringify(next));
    else await deleteSecureItem(KEYS.config);
    setConfig(next);
  }, []);

  const saveSession = useCallback(async (next: StoredSession | null) => {
    if (next) await setSecureItem(KEYS.session, JSON.stringify(next));
    else await deleteSecureItem(KEYS.session);
    setSession(next);
  }, []);

  const endSession = useCallback(
    (message: string) => {
      setNotice(message);
      void saveSession(null).then(() => setSessionEndedCount((n) => n + 1));
    },
    [saveSession],
  );

  const api = useMemo(
    () =>
      createApi(
        config?.serverUrl ?? 'http://serveur-non-configure.invalid',
        () => sessionRef.current?.token ?? null,
        () => endSession('Votre session a expiré ou a été fermée. Reconnectez-vous.'),
      ),
    [config?.serverUrl, endSession],
  );

  const refreshCounts = useCallback(async () => {
    if (!outbox) return;
    setCounts(await outbox.counts(sessionRef.current?.user.id ?? null));
    setOutboxVersion((v) => v + 1);
  }, [outbox]);

  // --- Envoi automatique de la file ---
  useEffect(() => {
    if (!outbox) return;
    const engine = new SyncEngine({
      outbox,
      getContext: () => {
        const c = configRef.current;
        const s = sessionRef.current;
        if (!c || !s || c.status !== 'AUTHORIZED') return null;
        return {
          userId: s.user.id,
          serverId: c.serverId,
          transport: createHttpTransport({ baseUrl: c.serverUrl, getToken: () => sessionRef.current?.token ?? null, fetch: fetchImpl }),
        };
      },
      onChange: (state) => setSync(state),
      onReport: () => void refreshCounts(),
    });
    engineRef.current = engine;
    engine.start();
    return () => {
      engine.stop();
      engineRef.current = null;
    };
  }, [outbox, refreshCounts]);

  // Session expirée ou appareil révoqué détectés pendant un envoi.
  useEffect(() => {
    if (sync.status === 'unauthenticated' && sessionRef.current) {
      endSession('Votre session a expiré : reconnectez-vous pour envoyer les saisies en attente.');
    }
  }, [sync.status, endSession]);

  useEffect(() => {
    void refreshCounts();
    engineRef.current?.trigger();
  }, [session?.user.id, config?.serverUrl, refreshCounts]);

  // Retour au premier plan ou du réseau : nouvel essai immédiat.
  useEffect(() => {
    const subscription = RNAppState.addEventListener('change', (state) => {
      if (state === 'active') engineRef.current?.trigger();
    });
    let network: { remove(): void } | null = null;
    try {
      network = Network.addNetworkStateListener((event) => {
        if (event.isConnected) engineRef.current?.trigger();
      });
    } catch {
      // Écoute du réseau indisponible : les essais réguliers suffisent.
    }
    return () => {
      subscription.remove();
      network?.remove();
    };
  }, []);

  // --- Temps réel (Socket.IO) : état des combats et passages, heure du serveur ---
  const token = session?.token ?? null;
  const serverUrl = config?.serverUrl ?? null;
  useEffect(() => {
    if (!token || !serverUrl) return;
    const s = io(`${serverUrl}${REALTIME_NAMESPACE}`, {
      transports: ['websocket'],
      auth: { token },
      reconnection: true,
      reconnectionDelay: 1_000,
      reconnectionDelayMax: 5_000,
    });
    let timer: ReturnType<typeof setInterval> | undefined;
    const measure = async () => {
      try {
        const { offset, rtt } = await measureClock(s);
        setRealtime({ connected: true, clockOffsetMs: offset, roundTripMs: rtt });
      } catch {
        // Mesure manquée : on garde la précédente.
      }
    };
    s.on('connect', () => {
      setRealtime((r) => ({ ...r, connected: true }));
      void measure();
      if (timer) clearInterval(timer);
      timer = setInterval(measure, 30_000);
      // Le réseau est revenu : on vide la file sans attendre le prochain essai.
      engineRef.current?.trigger();
    });
    s.on('disconnect', () => {
      setRealtime((r) => ({ ...r, connected: false }));
      if (timer) clearInterval(timer);
    });
    s.on(REALTIME_EVENTS.SESSION_REVOKED, () => {
      endSession('Votre session a été fermée par le serveur (déconnexion ou appareil révoqué).');
    });
    setSocket(s);
    return () => {
      if (timer) clearInterval(timer);
      s.close();
      setSocket(null);
      setRealtime((r) => ({ ...r, connected: false }));
    };
  }, [token, serverUrl, endSession]);

  // --- Appairage ---
  const pairWithQr = useCallback(
    async (text: string, identity: DeviceIdentityInput) => {
      const parsed = parsePairingQr(text);
      const reachable = await pickReachableServer(parsed.urls, (url) => probeHealth(url), { expectedServerId: parsed.payload.s });
      const registration = await createApi(reachable.url, () => null)<DeviceRegistrationDto>('/devices/pair', {
        method: 'POST',
        body: { name: identity.name.trim(), kind: identity.kind, platform: devicePlatform(), appVersion: APP_VERSION, pairingToken: parsed.payload.t },
      });
      await setSecureItem(KEYS.secret, registration.deviceSecret);
      await saveSession(null);
      await saveConfig({
        serverId: registration.serverId,
        serverUrl: reachable.url,
        serverUrls: parsed.urls,
        deviceId: registration.deviceId,
        deviceName: identity.name.trim(),
        kind: identity.kind,
        status: registration.status,
        competitionId: registration.competitionId,
        competitionName: null,
        arenaId: registration.arenaId,
        arenaName: null,
        pairedAt: new Date().toISOString(),
      });
      setNotice(null);
    },
    [saveConfig, saveSession],
  );

  const registerManually = useCallback(
    async (address: string, identity: DeviceIdentityInput) => {
      const url = normalizeServerUrl(address);
      const health = await probeHealth(url).catch((error: unknown) => {
        throw new Error(`Aucun serveur Wushu Competition Pro ne répond à ${url} : ${error instanceof Error ? error.message : String(error)}`);
      });
      const registration = await createApi(url, () => null)<DeviceRegistrationDto>('/devices/register', {
        method: 'POST',
        body: { name: identity.name.trim(), kind: identity.kind, platform: devicePlatform(), appVersion: APP_VERSION },
      });
      await setSecureItem(KEYS.secret, registration.deviceSecret);
      await saveSession(null);
      await saveConfig({
        serverId: health.serverId,
        serverUrl: url,
        serverUrls: [url],
        deviceId: registration.deviceId,
        deviceName: identity.name.trim(),
        kind: identity.kind,
        status: registration.status,
        competitionId: null,
        competitionName: null,
        arenaId: null,
        arenaName: null,
        pairedAt: new Date().toISOString(),
      });
      setNotice(null);
    },
    [saveConfig, saveSession],
  );

  const refreshDeviceRef = useRef<() => Promise<DeviceSelfDto | null>>(async () => null);
  const refreshDevice = useCallback(async () => {
    const c = configRef.current;
    if (!c) return null;
    const secret = await getSecureItem(KEYS.secret);
    try {
      const self = await createApi(c.serverUrl, () => null)<DeviceSelfDto>('/devices/self', { headers: { 'x-wcp-device': secret ?? '' } });
      if (self.serverId !== c.serverId) throw new ApiError('Un autre serveur répond à cette adresse.', 409);
      await saveConfig({
        ...c,
        status: self.status,
        deviceName: self.name,
        competitionId: self.competitionId,
        competitionName: self.competitionName,
        arenaId: self.arenaId,
        arenaName: self.arenaName,
      });
      return self;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await saveConfig({ ...c, status: 'REVOKED' });
        await saveSession(null);
        setNotice('Cet appareil a été révoqué par un administrateur : appairez-le à nouveau.');
        return null;
      }
      throw error;
    }
  }, [saveConfig, saveSession]);
  refreshDeviceRef.current = refreshDevice;

  const switchServerUrl = useCallback(
    async (input: string) => {
      const c = configRef.current;
      if (!c) throw new Error('Aucun serveur appairé.');
      const url = normalizeServerUrl(input);
      const health = await probeHealth(url);
      if (health.serverId !== c.serverId) throw new Error('Un autre serveur Wushu Competition Pro répond à cette adresse : ce n’est pas celui de l’appairage.');
      await saveConfig({ ...c, serverUrl: url, serverUrls: c.serverUrls.includes(url) ? c.serverUrls : [...c.serverUrls, url] });
      return health;
    },
    [saveConfig],
  );

  const forgetServer = useCallback(async () => {
    const s = sessionRef.current;
    const c = configRef.current;
    if (s && c) {
      await createApi(c.serverUrl, () => s.token)('/auth/logout', { method: 'POST', body: {} }).catch(() => undefined);
    }
    await deleteSecureItem(KEYS.secret);
    await saveSession(null);
    await saveConfig(null);
  }, [saveConfig, saveSession]);

  // --- Connexion des officiels ---
  const login = useCallback(
    async (username: string, password: string) => {
      const c = configRef.current;
      if (!c) throw new Error('Appairez d’abord cet appareil.');
      const secret = await getSecureItem(KEYS.secret);
      let response: LoginResponseDto;
      try {
        response = await createApi(c.serverUrl, () => null)<LoginResponseDto>('/auth/login', {
          method: 'POST',
          body: { username: username.trim(), password, client: 'device', deviceSecret: secret ?? undefined },
        });
      } catch (error) {
        // Refus : l'appareil a peut-être été révoqué ou attend une autorisation.
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) await refreshDeviceRef.current().catch(() => null);
        throw error;
      }
      if (!response.token) throw new Error('Le serveur n’a pas renvoyé de jeton de session.');
      await saveSession({ token: response.token, sessionId: response.session.id, expiresAt: response.session.expiresAt, user: response.user });
      setNotice(null);
      return response.user;
    },
    [saveSession],
  );

  const logout = useCallback(async () => {
    const s = sessionRef.current;
    const c = configRef.current;
    if (s && c) {
      await createApi(c.serverUrl, () => s.token)('/auth/logout', { method: 'POST', body: {} }).catch(() => undefined);
    }
    await saveSession(null);
  }, [saveSession]);

  const updateUser = useCallback(
    async (user: AuthUserDto) => {
      const s = sessionRef.current;
      if (s) await saveSession({ ...s, user });
    },
    [saveSession],
  );

  // --- Saisies : toujours écrites dans la file locale avant tout envoi ---
  const enqueue = useCallback(
    async (input: { event: NewSyncEvent; summary: string }) => {
      const c = configRef.current;
      const s = sessionRef.current;
      if (!outbox || !c || !s) throw new Error('Aucun officiel connecté sur cet appareil.');
      const entry = await outbox.enqueue({ event: input.event, serverId: c.serverId, userId: s.user.id, userName: s.user.displayName, summary: input.summary });
      await refreshCounts();
      engineRef.current?.trigger();
      return entry;
    },
    [outbox, refreshCounts],
  );

  const syncNow = useCallback(() => {
    void outbox?.retryNow().then(() => engineRef.current?.trigger());
  }, [outbox]);

  const value: AppStateValue = {
    ready,
    startupError,
    config,
    session,
    notice,
    sessionEndedCount,
    api,
    outbox,
    sync,
    counts,
    outboxVersion,
    realtime,
    socket,
    pairWithQr,
    registerManually,
    refreshDevice,
    switchServerUrl,
    forgetServer,
    login,
    logout,
    updateUser,
    enqueue,
    syncNow,
    refreshCounts,
    clearNotice: () => setNotice(null),
  };

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const value = useContext(AppStateContext);
  if (!value) throw new Error('AppStateProvider manquant');
  return value;
}
