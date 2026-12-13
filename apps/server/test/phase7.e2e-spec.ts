import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyMigrations, createPrismaClient, MIGRATIONS_DIR, type PrismaClient, seedDatabase } from '@wcp/database';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';
import { BackupSchedulerService } from '../src/backups/backup-scheduler.service.js';
import { BackupsService } from '../src/backups/backups.service.js';
import { parseDatabaseUrl, pgEnv } from '../src/backups/pg-tools.js';
import { MaintenanceService } from '../src/maintenance/maintenance.service.js';
import { TlsService } from '../src/tls/tls.service.js';
import { request as httpsRequest } from 'node:https';
import type { Server as HttpsServer } from 'node:https';
import { io } from 'socket.io-client';
import { REALTIME_NAMESPACE } from '@wcp/shared';
import { agent, CSRF, createCompetition, loginAdmin, startTestApp, type TestContext } from './helpers.js';

/**
 * Sauvegardes et restauration réelles (pg_dump / pg_restore) sur une base
 * dédiée à ce fichier : la restauration remplace toutes les données, elle ne
 * doit pas toucher la base partagée par les autres tests.
 */

const baseUrl = inject('databaseUrl');
const dbName = `wcp_bk_${randomBytes(4).toString('hex')}`;
const adminUrl = new URL(baseUrl);
adminUrl.pathname = '/postgres';
const dbUrl = new URL(baseUrl);
dbUrl.pathname = `/${dbName}`;

const workDir = mkdtempSync(join(tmpdir(), 'wcp-sauvegardes-'));
const backupDir = join(workDir, 'principal');
const copyDir = join(workDir, 'cle-usb');
mkdirSync(backupDir, { recursive: true });

let ctx: TestContext;
let db: PrismaClient;
let admin: ReturnType<typeof agent>;

async function adminQuery(sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: adminUrl.toString() });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

async function clubNames(): Promise<string[]> {
  // Nouveau client à chaque lecture : la restauration remplace les tables.
  const client = createPrismaClient({ url: dbUrl.toString() });
  try {
    return (await client.club.findMany({ orderBy: { name: 'asc' } })).map((c) => c.name);
  } finally {
    await client.$disconnect();
  }
}

beforeAll(async () => {
  await adminQuery(`CREATE DATABASE "${dbName}"`);
  await applyMigrations(dbUrl.toString());
  const seedClient = createPrismaClient({ url: dbUrl.toString() });
  await seedDatabase(seedClient, { adminUsername: 'admin', adminPassword: 'AdminInitial2026' });
  await seedClient.$disconnect();
  ctx = await startTestApp({
    DATABASE_URL: dbUrl.toString(),
    BACKUP_DIR: backupDir,
    BACKUP_SCHEDULER: 'false',
    HTTPS_ENABLED: 'true',
    HTTPS_PORT: '0',
    TLS_DIR: join(workDir, 'certificats'),
  });
  // ctx.prisma vise la base partagée : ce fichier a la sienne.
  db = createPrismaClient({ url: dbUrl.toString() });
  admin = await loginAdmin(ctx);
});

afterAll(async () => {
  await db?.$disconnect();
  await ctx?.close();
  await adminQuery(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  rmSync(workDir, { recursive: true, force: true });
});

describe('Phase 7 — sauvegardes et restauration', () => {
  it('refuse les sauvegardes sans connexion', async () => {
    const res = await agent(ctx).get('/api/backups');
    expect(res.status).toBe(401);
  });

  it('décrit l’état : outils PostgreSQL trouvés, dossier utilisable, version du schéma', async () => {
    const res = await admin.get('/api/backups/status');
    expect(res.status).toBe(200);
    expect(res.body.tools.available).toBe(true);
    expect(res.body.tools.version).toMatch(/^\d+/);
    expect(res.body.directory.writable).toBe(true);
    expect(res.body.settings.directory).toBe(backupDir);
    expect(res.body.schemaVersion).toBe(readdirSync(MIGRATIONS_DIR).filter((n) => /^\d/.test(n)).sort().at(-1));
    expect(res.body.alerts.map((a: { message: string }) => a.message)).toContain('Sauvegardes automatiques désactivées.');
  });

  it('valide les réglages : chemin complet, dossier inscriptible, copie distincte', async () => {
    const automatic = { enabled: true, intervalMinutes: 30, keep: 48 };
    expect((await admin.put('/api/backups/settings').set(CSRF).send({ directory: 'relatif', copyDirectory: null, automatic })).status).toBe(400);
    appendFileSync(join(workDir, 'un-fichier'), 'pas un dossier');
    const unwritable = await admin
      .put('/api/backups/settings')
      .set(CSRF)
      .send({ directory: join(workDir, 'un-fichier', 'sauvegardes'), copyDirectory: null, automatic });
    expect(unwritable.status).toBe(422);
    const same = await admin.put('/api/backups/settings').set(CSRF).send({ directory: backupDir, copyDirectory: `${backupDir}/`, automatic });
    expect(same.status).toBe(422);
    const ok = await admin.put('/api/backups/settings').set(CSRF).send({ directory: backupDir, copyDirectory: copyDir, automatic });
    expect(ok.status).toBe(200);
    expect(ok.body.copyDirectory).toBe(copyDir);
    const check = await admin.post('/api/backups/check-directory').set(CSRF).send({ path: copyDir });
    expect(check.body).toMatchObject({ exists: true, writable: true });
  });

  let firstBackupId = '';
  let firstFile = '';

  it('fait une sauvegarde complète vérifiable, avec manifeste et copie', async () => {
    await db.club.create({ data: { name: 'Club Avant Sauvegarde', country: 'FRA' } });
    const res = await admin.post('/api/backups').set(CSRF);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ type: 'MANUAL', scope: 'FULL', status: 'SUCCEEDED', fileExists: true, restorable: true });
    firstBackupId = res.body.id;
    firstFile = join(backupDir, res.body.fileName);
    expect(existsSync(firstFile)).toBe(true);
    const manifest = JSON.parse(readFileSync(`${firstFile}.manifest.json`, 'utf8'));
    expect(manifest).toMatchObject({ id: firstBackupId, scope: 'FULL', checksumSha256: res.body.checksumSha256, schemaVersion: res.body.schemaVersion });
    expect(res.body.copiedTo).toBe(join(copyDir, res.body.fileName));
    expect(existsSync(join(copyDir, res.body.fileName))).toBe(true);
    expect(existsSync(join(copyDir, `${res.body.fileName}.manifest.json`))).toBe(true);
    const audit = await db.auditLog.findFirst({ where: { action: 'backup.create', entityId: firstBackupId } });
    expect(audit).not.toBeNull();
  });

  it('vérifie la sauvegarde par une restauration d’essai dans une base temporaire', async () => {
    const res = await admin.post(`/api/backups/${firstBackupId}/verify`).set(CSRF).send({ trialRestore: true });
    expect(res.status).toBe(200);
    expect(res.body.checksumOk).toBe(true);
    expect(res.body.entries).toBeGreaterThan(100);
    expect(res.body.problems).toEqual([]);
    expect(res.body.trialRestore.ok).toBe(true);
    expect(res.body.trialRestore.counts.clubs).toBe(1);
    expect(res.body.trialRestore.counts.users).toBeGreaterThanOrEqual(1);
    expect(res.body.backup.status).toBe('VERIFIED');
    // La base d'essai a bien été supprimée.
    const client = new pg.Client({ connectionString: adminUrl.toString() });
    await client.connect();
    const left = await client.query(`SELECT datname FROM pg_database WHERE datname LIKE 'wcp_essai_%'`);
    await client.end();
    expect(left.rowCount).toBe(0);
  });

  it('met le serveur en maintenance : API en 503, état du serveur toujours servi', async () => {
    const maintenance = ctx.app.get(MaintenanceService);
    maintenance.enter('essai');
    try {
      const blocked = await admin.get('/api/backups');
      expect(blocked.status).toBe(503);
      expect(blocked.body.code).toBe('MAINTENANCE');
      expect((await agent(ctx).get('/api/system/health')).status).toBe(200);
      expect((await agent(ctx).get('/api/system/maintenance')).body).toMatchObject({ active: true, reason: 'essai' });
    } finally {
      maintenance.leave();
    }
    expect((await admin.get('/api/backups')).status).toBe(200);
  });

  let safetyBackupId = '';

  it('restaure réellement : données remplacées, sessions fermées, réglages de l’installation gardés', async () => {
    const serverIdBefore = (await agent(ctx).get('/api/system/health')).body.serverId as string;
    await db.club.create({ data: { name: 'Club Après Sauvegarde', country: 'FRA' } });
    expect(await clubNames()).toEqual(['Club Après Sauvegarde', 'Club Avant Sauvegarde']);

    const refused = await admin.post(`/api/backups/${firstBackupId}/restore`).set(CSRF).send({ confirmation: 'oui' });
    expect(refused.status).toBe(400);

    const res = await admin.post(`/api/backups/${firstBackupId}/restore`).set(CSRF).send({ confirmation: 'RESTAURER' });
    expect(res.status).toBe(200);
    expect(res.body.restoredBackupId).toBe(firstBackupId);
    expect(res.body.migrationsApplied).toEqual([]);
    safetyBackupId = res.body.safetyBackupId;

    expect(await clubNames()).toEqual(['Club Avant Sauvegarde']);
    // Toutes les sessions sont fermées : il faut se reconnecter.
    expect((await admin.get('/api/auth/me')).status).toBe(401);
    admin = await loginAdmin(ctx);

    const list = (await admin.get('/api/backups')).body as { id: string; type: string; status: string; fileExists: boolean }[];
    const safety = list.find((b) => b.id === safetyBackupId);
    expect(safety).toMatchObject({ type: 'PRE_RESTORE', status: 'SUCCEEDED', fileExists: true });
    // La sauvegarde restaurée n'apparaît plus « en cours » (état de l'instantané).
    expect(list.find((b) => b.id === firstBackupId)?.status).not.toBe('RUNNING');
    expect((await agent(ctx).get('/api/system/health')).body.serverId).toBe(serverIdBefore);
    const settings = await admin.get('/api/backups/settings');
    expect(settings.body.copyDirectory).toBe(copyDir);
    const audit = await db.auditLog.findFirst({ where: { action: 'backup.restore' }, orderBy: { at: 'desc' } });
    expect(audit?.metadata).toMatchObject({ fileName: firstFile.split('/').at(-1) });
  });

  it('annule une restauration grâce à la sauvegarde de sécurité', async () => {
    const res = await admin.post(`/api/backups/${safetyBackupId}/restore`).set(CSRF).send({ confirmation: 'RESTAURER' });
    expect(res.status).toBe(200);
    expect(await clubNames()).toEqual(['Club Après Sauvegarde', 'Club Avant Sauvegarde']);
    admin = await loginAdmin(ctx);
  });

  it('détecte un fichier abîmé et refuse de le restaurer', async () => {
    const created = await admin.post('/api/backups').set(CSRF);
    expect(created.status).toBe(201);
    const path = join(backupDir, created.body.fileName);
    appendFileSync(path, Buffer.from('octets ajoutés'));
    const verify = await admin.post(`/api/backups/${created.body.id}/verify`).set(CSRF).send({ trialRestore: false });
    expect(verify.body.checksumOk).toBe(false);
    expect(verify.body.backup.status).toBe('CORRUPTED');
    expect(verify.body.backup.restorable).toBe(false);
    const restore = await admin.post(`/api/backups/${created.body.id}/restore`).set(CSRF).send({ confirmation: 'RESTAURER' });
    expect(restore.status).toBe(422);
    expect(await clubNames()).toEqual(['Club Après Sauvegarde', 'Club Avant Sauvegarde']);
  });

  it('refuse une sauvegarde venant d’une version plus récente du logiciel', async () => {
    const client = new pg.Client({ connectionString: dbUrl.toString() });
    await client.connect();
    await client.query(
      `INSERT INTO _prisma_migrations (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
       VALUES ($1, $2, '29991231000000_version_future', now(), now(), 1)`,
      [crypto.randomUUID(), 'f'.repeat(64)],
    );
    const created = await admin.post('/api/backups').set(CSRF);
    await client.query(`DELETE FROM _prisma_migrations WHERE migration_name = '29991231000000_version_future'`);
    await client.end();
    expect(created.body.schemaVersion).toBe('29991231000000_version_future');
    expect(created.body.restorable).toBe(false);
    expect(created.body.restoreBlockedReason).toMatch(/plus récente/);
    const restore = await admin.post(`/api/backups/${created.body.id}/restore`).set(CSRF).send({ confirmation: 'RESTAURER' });
    expect(restore.status).toBe(422);
  });

  it('importe une sauvegarde d’une version précédente et met la base à jour en la restaurant', async () => {
    // Base « ancienne » : toutes les migrations sauf la dernière.
    const oldName = `${dbName}_ancienne`;
    const oldUrl = new URL(dbUrl.toString());
    oldUrl.pathname = `/${oldName}`;
    const oldMigrations = mkdtempSync(join(tmpdir(), 'wcp-migrations-'));
    const names = readdirSync(MIGRATIONS_DIR).filter((n) => /^\d/.test(n)).sort();
    for (const name of names.slice(0, -1)) symlinkSync(join(MIGRATIONS_DIR, name), join(oldMigrations, name));
    await adminQuery(`CREATE DATABASE "${oldName}"`);
    try {
      await applyMigrations(oldUrl.toString(), { dir: oldMigrations });
      const oldClient = new pg.Client({ connectionString: oldUrl.toString() });
      await oldClient.connect();
      await oldClient.query(`INSERT INTO clubs (id, name, country, updated_at) VALUES (gen_random_uuid(), 'Club Ancienne Version', 'FRA', now())`);
      await oldClient.end();
      const seedOld = createPrismaClient({ url: oldUrl.toString() });
      await seedDatabase(seedOld, { adminUsername: 'admin', adminPassword: 'AdminInitial2026' });
      await seedOld.$disconnect();
      // Fichier .dump copié à la main dans le dossier, sans manifeste.
      const connection = parseDatabaseUrl(oldUrl.toString());
      execFileSync('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', '--schema=public', `--file=${join(workDir, 'ancienne.dump')}`], {
        env: pgEnv(connection),
      });
    } finally {
      await adminQuery(`DROP DATABASE IF EXISTS "${oldName}" WITH (FORCE)`);
      rmSync(oldMigrations, { recursive: true, force: true });
    }

    // Import par le navigateur (fichier envoyé).
    const uploaded = await admin.post('/api/backups/import').set(CSRF).attach('file', join(workDir, 'ancienne.dump'));
    expect(uploaded.status).toBe(201);
    expect(uploaded.body).toMatchObject({ type: 'IMPORTED', scope: 'FULL', status: 'SUCCEEDED', schemaVersion: names.at(-2), restorable: true });

    // Un .dump déposé dans le dossier est retrouvé par la relecture du dossier.
    copyFileSync(join(workDir, 'ancienne.dump'), join(backupDir, 'depose-a-la-main.dump'));
    const rescan = await admin.post('/api/backups/rescan').set(CSRF);
    expect(rescan.body.imported).toBe(1);

    const res = await admin.post(`/api/backups/${uploaded.body.id}/restore`).set(CSRF).send({ confirmation: 'RESTAURER' });
    expect(res.status).toBe(200);
    expect(res.body.migrationsApplied).toEqual([names.at(-1)]);
    expect(await clubNames()).toEqual(['Club Ancienne Version']);
    admin = await loginAdmin(ctx);
    const status = await admin.get('/api/backups/status');
    expect(status.body.schemaVersion).toBe(names.at(-1));
    // L'historique des sauvegardes faites depuis est retrouvé grâce aux manifestes.
    const list = (await admin.get('/api/backups')).body as { id: string }[];
    expect(list.some((b) => b.id === safetyBackupId)).toBe(true);
  });

  it('exporte une compétition en JSON (sans secrets), téléchargeable', async () => {
    const competition = await createCompetition(db, 'Open de Lyon — Sauvegarde', 2);
    await db.publicDisplaySetting.create({
      data: { competitionId: competition.id, name: 'Écran entrée', mode: 'GENERAL', config: {}, accessTokenHash: 'a'.repeat(64) },
    });
    const res = await admin.post('/api/backups/competition-export').set(CSRF).send({ competitionId: competition.id });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ scope: 'COMPETITION', status: 'SUCCEEDED', competitionName: 'Open de Lyon — Sauvegarde', restorable: false });
    expect(res.body.fileName).toMatch(/^wcp-competition-open-de-lyon-sauvegarde-/);
    const download = await admin.get(`/api/backups/${res.body.id}/download`).buffer(true).parse((r, cb) => {
      let data = '';
      r.setEncoding('utf8');
      r.on('data', (chunk: string) => (data += chunk));
      r.on('end', () => cb(null, data));
    });
    expect(download.status).toBe(200);
    const content = JSON.parse(download.body as string);
    expect(content.format).toBe('wushu-competition-pro/export-competition');
    expect(content.tables.competitions[0].name).toBe('Open de Lyon — Sauvegarde');
    expect(content.tables.arenas).toHaveLength(2);
    expect(content.tables.public_display_settings[0].name).toBe('Écran entrée');
    expect(download.body).not.toContain('access_token_hash');
    expect(download.body).not.toContain('password_hash');
    const verify = await admin.post(`/api/backups/${res.body.id}/verify`).set(CSRF).send({ trialRestore: false });
    expect(verify.body.backup.status).toBe('VERIFIED');
    const restore = await admin.post(`/api/backups/${res.body.id}/restore`).set(CSRF).send({ confirmation: 'RESTAURER' });
    expect(restore.status).toBe(422);
  });

  it('sauvegardes automatiques : dues selon l’intervalle, seules les N dernières sont gardées', async () => {
    const automatic = { enabled: true, intervalMinutes: 30, keep: 2 };
    await admin.put('/api/backups/settings').set(CSRF).send({ directory: backupDir, copyDirectory: copyDir, automatic });
    const scheduler = ctx.app.get(BackupSchedulerService);
    const service = ctx.app.get(BackupsService);
    await db.backup.deleteMany({ where: { type: 'AUTOMATIC' } });
    expect(await scheduler.isDue()).toBe(true);
    const created: string[] = [];
    for (let i = 0; i < 3; i += 1) created.push((await service.createFull('AUTOMATIC', { userId: null, displayName: null })).fileName);
    expect(await scheduler.isDue()).toBe(false);
    expect(await scheduler.isDue(new Date(Date.now() + 31 * 60_000))).toBe(true);
    const remaining = await db.backup.findMany({ where: { type: 'AUTOMATIC' }, orderBy: { startedAt: 'asc' } });
    expect(remaining.map((b) => b.fileName)).toEqual(created.slice(1));
    expect(existsSync(join(backupDir, created[0] ?? ''))).toBe(false);
    expect(existsSync(join(copyDir, created[0] ?? ''))).toBe(false);
    expect(existsSync(join(backupDir, created[2] ?? ''))).toBe(true);
  });

  it('signale un échec (dossier devenu inutilisable) et le garde dans l’historique', async () => {
    const service = ctx.app.get(BackupsService);
    const brokenDir = join(workDir, 'disque-debranche');
    mkdirSync(brokenDir);
    await admin
      .put('/api/backups/settings')
      .set(CSRF)
      .send({ directory: brokenDir, copyDirectory: null, automatic: { enabled: true, intervalMinutes: 30, keep: 2 } });
    rmSync(brokenDir, { recursive: true });
    // Un fichier à la place du dossier : la création du dossier échoue.
    appendFileSync(brokenDir, 'pas un dossier');
    await expect(service.createFull('AUTOMATIC', { userId: null, displayName: null })).rejects.toThrow(/échoué/);
    const status = await admin.get('/api/backups/status');
    expect(status.body.lastFailure.status).toBe('FAILED');
    const levels = status.body.alerts.map((a: { level: string }) => a.level);
    expect(levels).toContain('error');
    rmSync(brokenDir, { force: true });
    await admin
      .put('/api/backups/settings')
      .set(CSRF)
      .send({ directory: backupDir, copyDirectory: null, automatic: { enabled: true, intervalMinutes: 30, keep: 2 } });
  });

  it('supprime une sauvegarde et ses fichiers', async () => {
    const created = await admin.post('/api/backups').set(CSRF);
    const path = join(backupDir, created.body.fileName);
    expect(existsSync(path)).toBe(true);
    expect((await admin.delete(`/api/backups/${created.body.id}`).set(CSRF)).status).toBe(204);
    expect(existsSync(path)).toBe(false);
    expect(existsSync(`${path}.manifest.json`)).toBe(false);
    expect((await admin.get(`/api/backups/${created.body.id}`)).status).toBe(404);
  });
});

describe('Phase 7 — HTTPS local', () => {
  let https: HttpsServer;
  let port = 0;
  let caPem = '';

  function get(path: string, ca: string | undefined, headers: Record<string, string> = {}) {
    return new Promise<{ status: number; body: string; headers: Record<string, string | string[] | undefined> }>((resolve, reject) => {
      httpsRequest({ host: '127.0.0.1', port, path, ca, servername: 'localhost', headers }, (res) => {
        let body = '';
        res.on('data', (chunk: Buffer) => (body += chunk.toString()));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body, headers: res.headers }));
      })
        .on('error', reject)
        .end();
    });
  }

  beforeAll(async () => {
    const server = await ctx.app.get(TlsService).listen(ctx.app.getHttpServer(), '127.0.0.1');
    if (!server) throw new Error('HTTPS non démarré');
    https = server;
    port = (https.address() as { port: number }).port;
    caPem = readFileSync(join(workDir, 'certificats', 'autorite-locale.crt'), 'utf8');
  });

  afterAll(() => {
    https?.close();
  });

  it('sert l’API en HTTPS avec le certificat signé par l’autorité locale', async () => {
    const health = await get('/api/system/health', caPem);
    expect(health.status).toBe(200);
    expect(JSON.parse(health.body).status).toBe('ok');
    // Sans l'autorité locale, la connexion est refusée (certificat inconnu).
    await expect(get('/api/system/health', undefined)).rejects.toThrow();
  });

  it('publie l’autorité à installer sur les appareils, avec son empreinte', async () => {
    const info = await agent(ctx).get('/api/system/certificat');
    expect(info.status).toBe(200);
    expect(info.body.enabled).toBe(true);
    expect(info.body.caFingerprint).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    const pem = await agent(ctx).get('/api/system/certificat/wushu-competition-pro-ac.crt');
    expect(pem.headers['content-type']).toContain('application/x-x509-ca-cert');
    expect(pem.text ?? pem.body.toString()).toContain('BEGIN CERTIFICATE');
    const der = await agent(ctx).get('/api/system/certificat/wushu-competition-pro-ac.cer').buffer(true);
    expect(der.status).toBe(200);
  });

  it('cookie de session « Secure » quand la connexion se fait en HTTPS', async () => {
    const body = JSON.stringify({ username: 'admin', password: 'AdminSecure2026' });
    const res = await new Promise<{ status: number; cookies: string[] }>((resolve, reject) => {
      const req = httpsRequest(
        {
          host: '127.0.0.1',
          port,
          path: '/api/auth/login',
          method: 'POST',
          ca: caPem,
          servername: 'localhost',
          headers: { 'content-type': 'application/json', 'x-wcp-request': '1', 'content-length': Buffer.byteLength(body) },
        },
        (r) => {
          r.resume();
          r.on('end', () => resolve({ status: r.statusCode ?? 0, cookies: (r.headers['set-cookie'] as string[] | undefined) ?? [] }));
        },
      );
      req.on('error', reject);
      req.end(body);
    });
    expect(res.status).toBe(200);
    expect(res.cookies.join(';')).toMatch(/Secure/i);
  });

  it('accepte les connexions temps réel en HTTPS (wss)', async () => {
    const socket = io(`https://127.0.0.1:${port}${REALTIME_NAMESPACE}`, {
      transports: ['websocket'],
      ca: caPem,
      auth: { token: 'jeton-invalide' },
      reconnection: false,
      // Nom attendu dans le certificat (connexion par adresse IP de bouclage).
      rejectUnauthorized: true,
    } as Parameters<typeof io>[1]);
    const outcome = await new Promise<string>((resolve) => {
      socket.on('connect_error', (error) => resolve(error.message));
      socket.on('connect', () => resolve('connecté'));
    });
    socket.close();
    // Le serveur a bien reçu la connexion chiffrée et l'a refusée faute de session valide.
    expect(outcome).toBe('UNAUTHORIZED');
  });
});
