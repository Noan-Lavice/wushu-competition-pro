'use client';

import { useQuery } from '@tanstack/react-query';
import type { SystemInfoDto } from '@wcp/types';
import { Alert, AlertDescription, AlertTitle } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Copy, Wifi } from 'lucide-react';
import { toast } from 'sonner';
import { ErrorAlert, LoadingBlock, PageHeader } from '@/components/common';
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
  ['Pare-feu', "Autorisez le port du serveur dans le pare-feu de l'ordinateur (Windows : réseau « Privé »)."],
  ['Adresse IP qui change', "Réservez une adresse fixe pour l'ordinateur serveur dans le routeur (réservation DHCP)."],
  ['Serveur arrêté', "Si la page /api/system/health ne répond pas depuis l'ordinateur lui-même, redémarrez le serveur."],
] as const;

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
                lan.map((address) => (
                  <div key={address.url} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 p-4">
                    <div>
                      <div className="font-mono text-2xl font-bold tracking-tight" data-testid="lan-url">
                        {address.url}
                      </div>
                      <div className="text-xs text-muted-foreground">Interface {address.interfaceName}</div>
                    </div>
                    <Button
                      variant="outline"
                      onClick={() => {
                        void navigator.clipboard?.writeText(address.url).then(() => toast.success('Adresse copiée'));
                      }}
                    >
                      <Copy /> Copier
                    </Button>
                  </div>
                ))
              )}
              <p className="text-xs text-muted-foreground">
                Le QR code d&apos;appairage (adresse, port, identifiant du serveur et jeton temporaire) sera généré ici en phase 5.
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
