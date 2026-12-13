// tsyringe (utilisé par @peculiar/x509) exige reflect-metadata chargé avant lui.
import 'reflect-metadata';
import { createHash, webcrypto } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { hostname, networkInterfaces } from 'node:os';
import { join } from 'node:path';
import * as x509 from '@peculiar/x509';

type CryptoKey = webcrypto.CryptoKey;
type CryptoKeyPair = webcrypto.CryptoKeyPair;

x509.cryptoProvider.set(webcrypto as unknown as Parameters<typeof x509.cryptoProvider.set>[0]);

/**
 * Certificats HTTPS du réseau local, sans service extérieur :
 *  - une autorité de certification (AC) propre à cette installation, créée une
 *    fois, valable 10 ans. C'est elle que l'on installe une fois sur chaque
 *    appareil (procédure de confiance) ;
 *  - un certificat serveur signé par cette AC, refait automatiquement quand
 *    les adresses de l'ordinateur changent ou à l'approche de son expiration.
 *    Les appareils qui font confiance à l'AC l'acceptent sans nouvelle étape.
 *
 * Clés ECDSA P-256 ; certificat serveur de 397 jours au plus (exigence des
 * navigateurs et d'iOS), avec les noms et adresses en « Subject Alternative Name ».
 */

const ALG = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const;
const CA_YEARS = 10;
const SERVER_DAYS = 397;
const RENEW_BEFORE_DAYS = 30;

export const CA_CERT_FILE = 'autorite-locale.crt';
export const CA_DER_FILE = 'autorite-locale.cer';
const CA_KEY_FILE = 'autorite-locale.key';
const SERVER_CERT_FILE = 'serveur.crt';
const SERVER_KEY_FILE = 'serveur.key';

export interface CertificateHosts {
  dns: string[];
  ips: string[];
}

export interface TlsMaterial {
  key: string;
  cert: string;
  caCertPem: string;
  caCertDer: Buffer;
  /** Empreinte SHA-256 de l'AC (à comparer sur l'appareil lors de l'installation). */
  caFingerprint: string;
  caSubject: string;
  serverNotAfter: Date;
  hosts: CertificateHosts;
  /** Le certificat serveur vient d'être refait. */
  renewed: boolean;
}

/** Noms et adresses à inscrire dans le certificat serveur. */
export function currentHosts(): CertificateHosts {
  const name = hostname().toLowerCase();
  const dns = new Set(['localhost', name]);
  if (!name.includes('.')) dns.add(`${name}.local`);
  const ips = new Set(['127.0.0.1', '::1']);
  for (const addresses of Object.values(networkInterfaces())) {
    for (const info of addresses ?? []) {
      if (info.family === 'IPv4') ips.add(info.address);
    }
  }
  return { dns: [...dns].sort(), ips: [...ips].sort() };
}

function serial(): string {
  const bytes = webcrypto.getRandomValues(new Uint8Array(16));
  bytes[0] = (bytes[0] ?? 0) & 0x7f; // entier positif
  return Buffer.from(bytes).toString('hex');
}

async function exportKeyPem(key: CryptoKey): Promise<string> {
  const pkcs8 = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', key));
  const b64 = pkcs8.toString('base64').match(/.{1,64}/g)?.join('\n') ?? '';
  return `-----BEGIN PRIVATE KEY-----\n${b64}\n-----END PRIVATE KEY-----\n`;
}

async function importKeyPem(pem: string, publicKey: CryptoKey): Promise<CryptoKeyPair> {
  const der = Buffer.from(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''), 'base64');
  const privateKey = await webcrypto.subtle.importKey('pkcs8', der, ALG, true, ['sign']);
  return { privateKey, publicKey };
}

async function writePrivate(path: string, content: string): Promise<void> {
  await writeFile(path, content, { mode: 0o600 });
  await chmod(path, 0o600).catch(() => undefined);
}

/** Empreinte SHA-256 au format affiché par Android, iOS et Windows (AB:CD:…). */
export function fingerprintOf(der: Buffer): string {
  return [...createHash('sha256').update(der).digest()].map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
}

async function createAuthority(dir: string): Promise<void> {
  const keys = (await webcrypto.subtle.generateKey(ALG, true, ['sign', 'verify'])) as CryptoKeyPair;
  const now = new Date();
  const notAfter = new Date(now);
  notAfter.setFullYear(notAfter.getFullYear() + CA_YEARS);
  const name = `CN=Wushu Competition Pro - AC locale ${hostname()} ${now.toISOString().slice(0, 10)}, O=Wushu Competition Pro`;
  const cert = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: serial(),
    name,
    notBefore: new Date(now.getTime() - 5 * 60_000),
    notAfter,
    keys,
    signingAlgorithm: ALG,
    extensions: [
      new x509.BasicConstraintsExtension(true, 0, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.keyCertSign | x509.KeyUsageFlags.cRLSign, true),
      await x509.SubjectKeyIdentifierExtension.create(keys.publicKey),
    ],
  });
  await writePrivate(join(dir, CA_KEY_FILE), await exportKeyPem(keys.privateKey));
  await writeFile(join(dir, CA_CERT_FILE), cert.toString('pem'));
  await writeFile(join(dir, CA_DER_FILE), Buffer.from(cert.rawData));
}

function covers(cert: x509.X509Certificate, hosts: CertificateHosts): boolean {
  const san = cert.getExtension(x509.SubjectAlternativeNameExtension);
  if (!san) return false;
  const names = san.names.toJSON();
  const dns = new Set(names.filter((n) => n.type === 'dns').map((n) => n.value.toLowerCase()));
  const ips = new Set(names.filter((n) => n.type === 'ip').map((n) => n.value));
  return hosts.dns.every((d) => dns.has(d)) && hosts.ips.every((ip) => ips.has(ip));
}

async function issueServerCertificate(dir: string, ca: x509.X509Certificate, caKeys: CryptoKeyPair, hosts: CertificateHosts): Promise<void> {
  const keys = (await webcrypto.subtle.generateKey(ALG, true, ['sign', 'verify'])) as CryptoKeyPair;
  const now = new Date();
  const cert = await x509.X509CertificateGenerator.create({
    serialNumber: serial(),
    subject: `CN=${hostname().toLowerCase()}, O=Wushu Competition Pro`,
    issuer: ca.subject,
    notBefore: new Date(now.getTime() - 5 * 60_000),
    notAfter: new Date(now.getTime() + SERVER_DAYS * 86_400_000),
    signingKey: caKeys.privateKey,
    publicKey: keys.publicKey,
    signingAlgorithm: ALG,
    extensions: [
      new x509.BasicConstraintsExtension(false, undefined, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
      new x509.ExtendedKeyUsageExtension([x509.ExtendedKeyUsage.serverAuth], false),
      new x509.SubjectAlternativeNameExtension([
        ...hosts.dns.map((value) => ({ type: 'dns' as const, value })),
        ...hosts.ips.map((value) => ({ type: 'ip' as const, value })),
      ]),
      await x509.SubjectKeyIdentifierExtension.create(keys.publicKey),
      await x509.AuthorityKeyIdentifierExtension.create(ca, false),
    ],
  });
  await writePrivate(join(dir, SERVER_KEY_FILE), await exportKeyPem(keys.privateKey));
  // Chaîne complète : certificat serveur puis AC.
  await writeFile(join(dir, SERVER_CERT_FILE), `${cert.toString('pem')}\n${ca.toString('pem')}\n`);
}

/**
 * Prépare les certificats dans `dir` : crée l'AC si besoin, puis refait le
 * certificat serveur s'il manque, expire bientôt ou ne couvre plus toutes les
 * adresses de l'ordinateur.
 */
export async function ensureTlsMaterial(dir: string, hosts: CertificateHosts = currentHosts(), now = new Date()): Promise<TlsMaterial> {
  await mkdir(dir, { recursive: true });
  if (!existsSync(join(dir, CA_CERT_FILE)) || !existsSync(join(dir, CA_KEY_FILE))) await createAuthority(dir);
  const ca = new x509.X509Certificate(await readFile(join(dir, CA_CERT_FILE), 'utf8'));
  if (!existsSync(join(dir, CA_DER_FILE))) await writeFile(join(dir, CA_DER_FILE), Buffer.from(ca.rawData));
  const caKeys = await importKeyPem(await readFile(join(dir, CA_KEY_FILE), 'utf8'), await ca.publicKey.export(ALG, ['verify']));

  let renewed = false;
  let server: x509.X509Certificate | null = null;
  if (existsSync(join(dir, SERVER_CERT_FILE)) && existsSync(join(dir, SERVER_KEY_FILE))) {
    try {
      server = new x509.X509Certificate((await readFile(join(dir, SERVER_CERT_FILE), 'utf8')).split(/(?<=-----END CERTIFICATE-----)/)[0] ?? '');
    } catch {
      server = null;
    }
  }
  const expiresSoon = server ? server.notAfter.getTime() - now.getTime() < RENEW_BEFORE_DAYS * 86_400_000 : true;
  const signedByCa = server ? server.issuer === ca.subject && (await server.verify({ publicKey: ca.publicKey, signatureOnly: true })) : false;
  if (!server || expiresSoon || !signedByCa || !covers(server, hosts)) {
    await issueServerCertificate(dir, ca, caKeys, hosts);
    renewed = true;
    server = new x509.X509Certificate((await readFile(join(dir, SERVER_CERT_FILE), 'utf8')).split(/(?<=-----END CERTIFICATE-----)/)[0] ?? '');
  }

  const caDer = Buffer.from(ca.rawData);
  return {
    key: await readFile(join(dir, SERVER_KEY_FILE), 'utf8'),
    cert: await readFile(join(dir, SERVER_CERT_FILE), 'utf8'),
    caCertPem: ca.toString('pem'),
    caCertDer: caDer,
    caFingerprint: fingerprintOf(caDer),
    caSubject: ca.subject,
    serverNotAfter: server.notAfter,
    hosts,
    renewed,
  };
}
