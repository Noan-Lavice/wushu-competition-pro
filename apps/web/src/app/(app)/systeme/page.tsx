'use client';

import { useQuery } from '@tanstack/react-query';
import type { SystemInfoDto } from '@wcp/types';
import { Alert, AlertDescription, AlertTitle } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Copy, ExternalLink, Flame, ShieldCheck, Wifi } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ErrorAlert, LoadingBlock, PageHeader } from '@/components/common';
import { QrCode } from '@/components/qr-code';
import { api } from '@/lib/api';
import { formatDateTime, formatDuration } from '@/lib/format';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{children}</span>
    </div>
  );
}

const CHECKS = [
  ['Réseau différent', "Les appareils doivent être sur le même Wi-Fi que l'ordinateur serveur (même nom de réseau)."],
  ['Isolation des clients Wi-Fi', "Désactivez l'option « isolation AP / client isolation / réseau invité » du routeur : elle empêche les appareils de se parler."],
  ['Pare-feu', "L'installateur ajoute la règle « Wushu Competition Pro » pour les réseaux Privé et Domaine : classez le Wi-Fi de la compétition en « Privé » (voir l'encadré Pare-feu)."],
  ['Adresse IP qui change', "Réservez une adresse fixe pour l'ordinateur serveur dans le routeur (réservation DHCP). Le certificat HTTPS suit l'adresse en quelques minutes."],
  ['Alerte « connexion non privée »', "En HTTPS, installez d'abord l'autorité du serveur sur l'appareil (page Certificat), ou utilisez l'adresse http://."],
  ['Serveur arrêté', "Si http://localhost ne répond pas sur l'ordinateur serveur, utilisez le raccourci « Démarrer Wushu Competition Pro »."],
] as const;

function copy(text: string) {
  void navigator.clipboard?.writeText(text).then(
    () => toast.success('Adresse copiée'),
    () => toast.error('Copie impossible : sélectionnez l’adresse à la main.'),
  );
}

const CATEGORY_LABELS: Record<string, string> = {
  Private: 'Privé',
  Public: 'Public',
  DomainAuthenticated: 'Domaine',
};
const PROFILE_LABELS: Record<string, string> = { Domain: 'Domaine', Private: 'Privé', Public: 'Public' };

export default function SystemPage() {
  const { data, error, isLoading } = useQuery({
    queryKey: ['system-info'],
    queryFn: () => api<SystemInfoDto>('/system/info'),
    refetchInterval: 10_000,
  });

  const lan = data?.addresses.filter((a) => !a.internal && a.family === 'IPv4') ?? [];

  return (
    <>
      <PageHeader title="Serveur et réseau" description="Informations utiles pour connecter les appareils de la salle au serveur." />
      <ErrorAlert error={error} />
      {isLoading || !data ? (
        <LoadingBlock />
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card className="xl:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wifi className="size-5 text-primary" /> Adresse à saisir sur les appareils
              </CardTitle>
              <CardDescription>
                Tablettes, smartphones et écrans publics doivent être connectés au même réseau Wi-Fi que cet ordinateur.
                Internet n&apos;est pas nécessaire.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {lan.length === 0 ? (
                <Alert variant="warning">
                  <AlertTitle>Aucune adresse réseau local détectée</AlertTitle>
                  <AlertDescription>L&apos;ordinateur n&apos;est connecté à aucun réseau Wi-Fi ou Ethernet.</AlertDescription>
                </Alert>
              ) : (
                lan.map((address) => {
                  const https = data.tls.enabled && data.tls.httpsPort ? `https://${address.address}:${data.tls.httpsPort}` : null;
                  return (
                    <div key={address.url} className="flex flex-wrap items-center gap-4 rounded-lg border bg-muted/40 p-4">
                      <QrCode value={address.url} className="size-28 shrink-0" label={`QR code de l'adresse ${address.url}`} />
                      <div className="flex min-w-0 flex-1 flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-2xl font-bold tracking-tight" data-testid="lan-url">
                            {address.url}
                          </span>
                          <Button variant="ghost" size="sm" onClick={() => copy(address.url)} aria-label={`Copier ${address.url}`}>
                            <Copy />
                          </Button>
                        </div>
                        {https && (
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="success">HTTPS</Badge>
                            <span className="font-mono text-sm" data-testid="lan-https-url">
                              {https}
                            </span>
                            <Button variant="ghost" size="sm" onClick={() => copy(https)} aria-label={`Copier ${https}`}>
                              <Copy />
                            </Button>
                          </div>
                        )}
                        <div className="text-xs text-muted-foreground">
                          Interface {address.interfaceName}. Le QR code ouvre l&apos;adresse http:// dans le navigateur de la tablette.
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <p className="text-xs text-muted-foreground">
                Nom de l&apos;ordinateur : <span className="font-mono">{data.hostname}</span>. Application mobile des officiels :
                l&apos;appairage se fait par QR code depuis la page{' '}
                <Link href="/appareils/" className="underline">
                  Appareils
                </Link>
                . Écrans publics : liens et QR codes sur la page{' '}
                <Link href="/affichage/" className="underline">
                  Affichage
                </Link>
                .
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Serveur</CardTitle>
            </CardHeader>
            <CardContent>
              <Row label="Logiciel">
                {data.appName} {data.version}
              </Row>
              <Row label="Identifiant du serveur">
                <code className="text-xs">{data.serverId}</code>
              </Row>
              <Row label="Écoute">
                {data.host}:{data.port}
              </Row>
              <Row label="Démarré le">{formatDateTime(data.startedAt)}</Row>
              <Row label="Disponibilité">{formatDuration(data.uptimeSeconds)}</Row>
              <Row label="Système">{data.platform}</Row>
              <Row label="Node.js">{data.nodeVersion}</Row>
              <Row label="Clients temps réel">{data.realtime.connectedClients}</Row>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Base de données</CardTitle>
            </CardHeader>
            <CardContent>
              <Row label="État">
                {data.database.connected ? <Badge variant="success">Connectée</Badge> : <Badge variant="destructive">Injoignable</Badge>}
              </Row>
              <Row label="Version">{data.database.version ?? '—'}</Row>
              <Row label="Latence">{data.database.latencyMs !== null ? `${data.database.latencyMs} ms` : '—'}</Row>
              <Row label="Toutes les adresses">
                <span className="flex flex-col items-end gap-0.5 font-mono text-xs">
                  {data.addresses.map((a) => (
                    <span key={`${a.interfaceName}-${a.address}`}>
                      {a.address} <span className="text-muted-foreground">({a.interfaceName}{a.internal ? ', locale' : ''})</span>
                    </span>
                  ))}
                </span>
              </Row>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="size-5 text-primary" /> HTTPS (certificat local)
              </CardTitle>
              <CardDescription>
                Chiffre les échanges sur le Wi-Fi. Chaque appareil doit d&apos;abord faire confiance à l&apos;autorité de ce serveur.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Row label="État">
                {data.tls.enabled && !data.tls.error ? (
                  <Badge variant="success">Actif, port {data.tls.httpsPort}</Badge>
                ) : data.tls.error ? (
                  <Badge variant="destructive">Erreur</Badge>
                ) : (
                  <Badge variant="secondary">Désactivé</Badge>
                )}
              </Row>
              {data.tls.error && (
                <Alert variant="destructive" className="my-2">
                  <AlertDescription>{data.tls.error}</AlertDescription>
                </Alert>
              )}
              {data.tls.caFingerprint && (
                <Row label="Empreinte de l'autorité (SHA-256)">
                  <code className="block max-w-xs break-all text-xs" data-testid="system-ca-fingerprint">
                    {data.tls.caFingerprint}
                  </code>
                </Row>
              )}
              {data.tls.serverNotAfter && <Row label="Certificat valable jusqu'au">{formatDateTime(data.tls.serverNotAfter)}</Row>}
              {data.tls.hosts && (
                <Row label="Noms et adresses couverts">
                  <span className="flex flex-col items-end gap-0.5 font-mono text-xs">
                    {[...data.tls.hosts.dns, ...data.tls.hosts.ips].map((h) => (
                      <span key={h}>{h}</span>
                    ))}
                  </span>
                </Row>
              )}
              {data.tls.enabled && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button asChild variant="outline" size="sm">
                    <a href="/certificat/" target="_blank" rel="noreferrer">
                      <ExternalLink /> Procédure pour les appareils
                    </a>
                  </Button>
                  <Button asChild variant="ghost" size="sm">
                    <a href="/api/system/certificat/wushu-competition-pro-ac.crt" download>
                      Autorité (.crt)
                    </a>
                  </Button>
                  <Button asChild variant="ghost" size="sm">
                    <a href="/api/system/certificat/wushu-competition-pro-ac.cer" download>
                      Autorité (.cer, Windows)
                    </a>
                  </Button>
                </div>
              )}
              {lan[0] && data.tls.enabled && (
                <div className="mt-4 flex items-center gap-3 text-xs text-muted-foreground">
                  <QrCode value={`${lan[0].url}/certificat/`} className="size-24 shrink-0" label="QR code de la page Certificat" />
                  <span>
                    À scanner avec la tablette ou le téléphone pour ouvrir la procédure :{' '}
                    <span className="font-mono">{lan[0].url}/certificat/</span>
                  </span>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Flame className="size-5 text-primary" /> Pare-feu Windows
              </CardTitle>
              <CardDescription>La règle de l&apos;installateur laisse entrer les tablettes, téléphones et écrans.</CardDescription>
            </CardHeader>
            <CardContent>
              {!data.firewall.checked ? (
                <p className="text-sm text-muted-foreground" data-testid="firewall-message">
                  {data.firewall.message}
                </p>
              ) : (
                <>
                  <Row label="Règle « Wushu Competition Pro »">
                    {data.firewall.ruleFound && data.firewall.ruleEnabled ? (
                      <Badge variant="success">Active</Badge>
                    ) : data.firewall.ruleFound ? (
                      <Badge variant="warning">Désactivée</Badge>
                    ) : (
                      <Badge variant="destructive">Absente</Badge>
                    )}
                  </Row>
                  {data.firewall.ruleProfiles.length > 0 && (
                    <Row label="Réseaux autorisés">{data.firewall.ruleProfiles.map((p) => PROFILE_LABELS[p] ?? p).join(', ')}</Row>
                  )}
                  {data.firewall.networkProfiles.map((network) => (
                    <Row key={network.name} label={`Réseau « ${network.name} »`}>
                      <Badge variant={network.category === 'Public' ? 'warning' : 'secondary'}>
                        {CATEGORY_LABELS[network.category] ?? network.category}
                      </Badge>
                    </Row>
                  ))}
                  {data.firewall.message && (
                    <Alert variant="warning" className="mt-3">
                      <AlertDescription data-testid="firewall-message">{data.firewall.message}</AlertDescription>
                    </Alert>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          <Card className="xl:col-span-2">
            <CardHeader>
              <CardTitle>Un appareil n&apos;arrive pas à se connecter ?</CardTitle>
              <CardDescription>Causes fréquentes, à vérifier dans cet ordre. L&apos;absence d&apos;Internet n&apos;est jamais en cause.</CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="grid gap-3 md:grid-cols-2">
                {CHECKS.map(([title, text], index) => (
                  <li key={title} className="flex gap-3 text-sm">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                      {index + 1}
                    </span>
                    <span>
                      <strong>{title}.</strong> {text}
                    </span>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
