import type { NestExpressApplication } from '@nestjs/platform-express';
import { createPrismaClient, type PrismaClient } from '@wcp/database';
import request from 'supertest';
import { inject } from 'vitest';
import { createApp } from '../src/app.factory.js';
import { loadAppConfig } from '../src/config/app-config.js';

export const ADMIN_INITIAL_PASSWORD = 'AdminInitial2026';
export const ADMIN_PASSWORD = 'AdminSecure2026';

export interface TestContext {
  app: NestExpressApplication;
  prisma: PrismaClient;
  baseUrl: string;
  close: () => Promise<void>;
}

export async function startTestApp(overrides: Record<string, string> = {}): Promise<TestContext> {
  const databaseUrl = inject('databaseUrl');
  const config = loadAppConfig({
    NODE_ENV: 'test',
    DATABASE_URL: databaseUrl,
    CORS_ORIGINS: '',
    LOGIN_RATE_LIMIT_PER_MINUTE: '1000',
    SERVER_PORT: '4000',
    ...overrides,
  });
  const app = await createApp(config, { logger: false, serveWeb: false });
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address() as { port: number };
  const prisma = createPrismaClient({ url: databaseUrl });
  return {
    app,
    prisma,
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: async () => {
      await prisma.$disconnect();
      await app.close();
    },
  };
}

/** Client HTTP qui conserve le cookie de session (comme le navigateur). */
export function agent(ctx: TestContext) {
  return request.agent(ctx.app.getHttpServer());
}

export const CSRF = { 'x-wcp-request': '1' } as const;

export async function login(ctx: TestContext, username: string, password: string) {
  const a = agent(ctx);
  const res = await a.post('/api/auth/login').set(CSRF).send({ username, password });
  return { agent: a, res };
}

/**
 * Connexion administrateur. Au premier appel, change le mot de passe initial
 * (obligatoire) puis renvoie une session pleinement utilisable.
 */
export async function loginAdmin(ctx: TestContext) {
  let { agent: a, res } = await login(ctx, 'admin', ADMIN_PASSWORD);
  if (res.status === 200) return a;
  ({ agent: a, res } = await login(ctx, 'admin', ADMIN_INITIAL_PASSWORD));
  if (res.status !== 200) throw new Error(`Connexion admin impossible : ${res.status} ${JSON.stringify(res.body)}`);
  const change = await a
    .post('/api/auth/change-password')
    .set(CSRF)
    .send({ currentPassword: ADMIN_INITIAL_PASSWORD, newPassword: ADMIN_PASSWORD });
  if (change.status !== 204) throw new Error(`Changement de mot de passe admin impossible : ${change.status}`);
  return a;
}

/**
 * Appareil appairé par QR code (comme l'application mobile) : renvoie son
 * secret, nécessaire pour connecter un officiel avec `client: 'device'`.
 */
export async function pairDevice(
  ctx: TestContext,
  admin: ReturnType<typeof agent>,
  name = 'Tablette de test',
): Promise<{ deviceId: string; deviceSecret: string }> {
  const created = await admin.post('/api/devices/pairing-sessions').set(CSRF).send({ maxUses: 1, validityMinutes: 5 });
  if (created.status !== 201) throw new Error(`QR code d'appairage impossible : ${created.status} ${JSON.stringify(created.body)}`);
  const paired = await request(ctx.app.getHttpServer())
    .post('/api/devices/pair')
    .set(CSRF)
    .send({ pairingToken: created.body.payload.t, name, platform: 'ANDROID', kind: 'TABLET', appVersion: 'test' });
  if (paired.status !== 201) throw new Error(`Appairage impossible : ${paired.status} ${JSON.stringify(paired.body)}`);
  return { deviceId: paired.body.deviceId, deviceSecret: paired.body.deviceSecret };
}

/** Connexion d'un officiel sur un appareil appairé : jeton Bearer. */
export async function deviceLogin(ctx: TestContext, username: string, password: string, deviceSecret: string) {
  const res = await request(ctx.app.getHttpServer())
    .post('/api/auth/login')
    .set(CSRF)
    .send({ username, password, client: 'device', deviceSecret });
  if (res.status !== 200) throw new Error(`Connexion sur l'appareil impossible : ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.token as string, sessionId: res.body.session.id as string };
}

let counter = 0;
export function uniqueName(prefix: string): string {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter}`.toLowerCase();
}

/** Crée un compte (mot de passe définitif, sans changement imposé) et renvoie son id. */
export async function createUser(
  admin: ReturnType<typeof agent>,
  username: string,
  password = 'Officiel2026Wushu',
): Promise<string> {
  const res = await admin
    .post('/api/users')
    .set(CSRF)
    .send({ username, displayName: username, password, mustChangePassword: false });
  if (res.status !== 201) throw new Error(`Création utilisateur impossible : ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id as string;
}

/** Crée une compétition et ses aires directement en base (le module compétitions arrive en phase 2). */
export async function createCompetition(prisma: PrismaClient, name: string, arenas = 2) {
  return prisma.competition.create({
    data: {
      name,
      organizerName: 'Organisation de test',
      country: 'FRA',
      city: 'Lyon',
      startDate: new Date('2027-03-06'),
      endDate: new Date('2027-03-07'),
      disciplines: ['TAOLU', 'SANDA'],
      arenas: {
        create: Array.from({ length: arenas }, (_, i) => ({ number: i + 1, name: `Aire ${i + 1}` })),
      },
    },
    include: { arenas: { orderBy: { number: 'asc' } } },
  });
}
