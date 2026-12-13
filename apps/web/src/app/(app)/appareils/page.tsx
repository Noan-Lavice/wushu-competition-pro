'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@wcp/shared';
import type {
  ArenaDto,
  CompetitionDto,
  CreatedPairingSessionDto,
  DeviceDto,
  DeviceSyncEventDto,
  Paginated,
  PairingSessionDto,
} from '@wcp/types';
import { Alert, AlertDescription, AlertTitle } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { Ban, History, Info, QrCode, ShieldCheck, Smartphone, XCircle } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorAlert, Field, LoadingBlock, PageHeader } from '@/components/common';
import { api, errorMessage } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { formatDateTime, formatRelative } from '@/lib/format';

const STATUS: Record<DeviceDto['status'], { label: string; variant: 'success' | 'warning' | 'destructive' }> = {
  AUTHORIZED: { label: 'Autorisé', variant: 'success' },
  PENDING: { label: 'En attente', variant: 'warning' },
  REVOKED: { label: 'Révoqué', variant: 'destructive' },
};

const KIND_LABELS: Record<string, string> = {
  MOBILE: 'Téléphone',
  TABLET: 'Tablette',
  ARENA_COMPUTER: 'Ordinateur d’aire',
  PUBLIC_DISPLAY: 'Écran public',
};

const PLATFORM_LABELS: Record<string, string> = {
  ANDROID: 'Android',
  IOS: 'iOS',
  WINDOWS: 'Windows',
  MACOS: 'macOS',
  LINUX: 'Linux',
  WEB: 'Navigateur',
  OTHER: 'Autre',
};

const PAIRING_STATE: Record<PairingSessionDto['state'], { label: string; variant: 'success' | 'secondary' | 'destructive' }> = {
  ACTIVE: { label: 'Valide', variant: 'success' },
  USED: { label: 'Entièrement utilisé', variant: 'secondary' },
  EXPIRED: { label: 'Expiré', variant: 'secondary' },
  REVOKED: { label: 'Annulé', variant: 'destructive' },
};

const SYNC_STATUS: Record<DeviceSyncEventDto['status'], { label: string; variant: 'success' | 'secondary' | 'warning' | 'destructive' }> = {
  APPLIED: { label: 'Enregistrée', variant: 'success' },
  DUPLICATE: { label: 'Doublon ignoré', variant: 'secondary' },
  RECEIVED: { label: 'En cours', variant: 'warning' },
  CONFLICT: { label: 'Refusée (état changé)', variant: 'warning' },
  REJECTED: { label: 'Refusée', variant: 'destructive' },
};

const SYNC_KIND_LABELS: Record<string, string> = {
  'sanda.event': 'Événement de combat',
  'taolu.score': 'Note Taolu',
  'taolu.deduction': 'Déduction Taolu',
};

export default function DevicesPage() {
  const { can } = usePermissions();
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<{ device: DeviceDto; action: 'authorize' | 'revoke' } | null>(null);
  const [pairingOpen, setPairingOpen] = useState(false);
  const [history, setHistory] = useState<DeviceDto | null>(null);
  const canManage = can(PERMISSIONS.DEVICES_MANAGE);
  const { data, error, isLoading } = useQuery({ queryKey: ['devices'], queryFn: () => api<DeviceDto[]>('/devices'), refetchInterval: 10_000 });

  return (
    <>
      <PageHeader
        title="Appareils"
        description="Téléphones et tablettes des officiels, ordinateurs d'aire et écrans publics connus du serveur."
        actions={
          canManage ? (
            <Button onClick={() => setPairingOpen(true)}>
              <QrCode /> Nouveau QR code d&apos;appairage
            </Button>
          ) : null
        }
      />
      <Alert variant="info" className="mb-4">
        <Info className="size-4" />
        <AlertTitle>Connecter un téléphone ou une tablette</AlertTitle>
        <AlertDescription>
          Ouvrez l&apos;application Wushu Competition Pro sur l&apos;appareil, connecté au Wi-Fi de la salle, et scannez un QR code
          d&apos;appairage : l&apos;appareil est autorisé tout de suite. Un appareil enregistré en saisissant l&apos;adresse du
          serveur à la main attend votre autorisation ici. La révocation coupe immédiatement toutes ses sessions.
        </AlertDescription>
      </Alert>
      <ErrorAlert error={error} />
      {canManage ? <PairingSessions /> : null}
      <Card>
        <CardHeader>
          <CardTitle>Appareils enregistrés</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <LoadingBlock />
          ) : (
            <Table data-testid="devices-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Appareil</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>État</TableHead>
                  <TableHead className="hidden lg:table-cell">Compétition · aire</TableHead>
                  <TableHead>Dernière activité</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.length ? (
                  data.map((device) => (
                    <TableRow key={device.id} data-testid={`device-${device.name}`}>
                      <TableCell>
                        <div className="font-medium">{device.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {device.paired ? 'Appairé par QR code' : 'Enregistré à la main'}
                          {device.appVersion ? ` · version ${device.appVersion}` : ''}
                          {device.activeSessions ? ` · ${device.activeSessions} session(s) ouverte(s)` : ''}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {KIND_LABELS[device.kind] ?? device.kind} · {PLATFORM_LABELS[device.platform] ?? device.platform}
                      </TableCell>
                      <TableCell>
                        <Badge variant={STATUS[device.status].variant}>{STATUS[device.status].label}</Badge>
                        {device.revokedReason ? <div className="mt-1 text-xs text-muted-foreground">{device.revokedReason}</div> : null}
                      </TableCell>
                      <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                        {device.competitionName ?? '—'}
                        {device.arenaName ? ` · ${device.arenaName}` : ''}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatRelative(device.lastSeenAt)} {device.lastIp ? `· ${device.lastIp}` : ''}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button size="sm" variant="ghost" onClick={() => setHistory(device)} aria-label={`Saisies reçues de ${device.name}`}>
                          <History /> Saisies
                        </Button>
                        {canManage && device.status === 'PENDING' ? (
                          <Button size="sm" variant="outline" className="ml-2" onClick={() => setTarget({ device, action: 'authorize' })}>
                            <ShieldCheck /> Autoriser
                          </Button>
                        ) : null}
                        {canManage && device.status !== 'REVOKED' ? (
                          <Button size="sm" variant="outline" className="ml-2 text-destructive" onClick={() => setTarget({ device, action: 'revoke' })}>
                            <Ban /> Révoquer
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableEmpty colSpan={6}>Aucun appareil enregistré pour le moment.</TableEmpty>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {pairingOpen ? <PairingDialog onClose={() => setPairingOpen(false)} /> : null}
      {history ? <DeviceHistoryDialog device={history} onClose={() => setHistory(null)} /> : null}
      {target ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setTarget(null)}
          title={target.action === 'revoke' ? 'Révoquer cet appareil ?' : 'Autoriser cet appareil ?'}
          description={
            target.action === 'revoke'
              ? `« ${target.device.name} » sera déconnecté immédiatement et devra être appairé à nouveau.`
              : `« ${target.device.name} » pourra connecter des officiels au serveur.`
          }
          confirmLabel={target.action === 'revoke' ? 'Révoquer' : 'Autoriser'}
          destructive={target.action === 'revoke'}
          onConfirm={async () => {
            await api(`/devices/${target.device.id}/${target.action}`, { method: 'POST', body: {} });
            toast.success(target.action === 'revoke' ? 'Appareil révoqué' : 'Appareil autorisé');
            await queryClient.invalidateQueries({ queryKey: ['devices'] });
          }}
        />
      ) : null}
    </>
  );
}

function PairingSessions() {
  const queryClient = useQueryClient();
  const sessions = useQuery({
    queryKey: ['devices', 'pairing-sessions'],
    queryFn: () => api<PairingSessionDto[]>('/devices/pairing-sessions'),
    refetchInterval: 15_000,
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api<PairingSessionDto>(`/devices/pairing-sessions/${id}/revoke`, { method: 'POST', body: {} }),
    onSuccess: () => {
      toast.success('QR code annulé');
      void queryClient.invalidateQueries({ queryKey: ['devices', 'pairing-sessions'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const recent = (sessions.data ?? []).slice(0, 8);
  if (!recent.length) return null;
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>QR codes d&apos;appairage récents</CardTitle>
        <CardDescription>Un QR code ne sert que pendant sa durée de validité et pour le nombre d&apos;appareils prévu.</CardDescription>
      </CardHeader>
      <CardContent>
        <Table data-testid="pairing-sessions">
          <TableHeader>
            <TableRow>
              <TableHead>Créé</TableHead>
              <TableHead>Pour</TableHead>
              <TableHead>Appareils</TableHead>
              <TableHead>Expire</TableHead>
              <TableHead>État</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recent.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="text-sm">
                  {formatDateTime(s.createdAt)}
                  <div className="text-xs text-muted-foreground">par {s.createdByName}</div>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {s.competitionName ?? 'Toutes compétitions'}
                  {s.arenaName ? ` · ${s.arenaName}` : ''}
                </TableCell>
                <TableCell className="tabular-nums">
                  {s.useCount} / {s.maxUses}
                </TableCell>
                <TableCell className="text-sm">{formatDateTime(s.expiresAt)}</TableCell>
                <TableCell>
                  <Badge variant={PAIRING_STATE[s.state].variant}>{PAIRING_STATE[s.state].label}</Badge>
                </TableCell>
                <TableCell className="text-right">
                  {s.state === 'ACTIVE' ? (
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => revoke.mutate(s.id)} disabled={revoke.isPending}>
                      <XCircle /> Annuler
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function PairingDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [competitionId, setCompetitionId] = useState('');
  const [arenaId, setArenaId] = useState('');
  const [maxUses, setMaxUses] = useState('1');
  const [validity, setValidity] = useState('30');
  const [created, setCreated] = useState<CreatedPairingSessionDto | null>(null);
  const [svg, setSvg] = useState('');

  const competitions = useQuery({
    queryKey: ['competitions', 'list', 'pairing'],
    queryFn: () => api<Paginated<CompetitionDto>>('/competitions', { query: { pageSize: 200 } }),
  });
  const arenas = useQuery({
    queryKey: ['competitions', competitionId, 'arenas'],
    queryFn: () => api<ArenaDto[]>(`/competitions/${competitionId}/arenas`),
    enabled: !!competitionId,
  });

  const create = useMutation({
    mutationFn: () =>
      api<CreatedPairingSessionDto>('/devices/pairing-sessions', {
        method: 'POST',
        body: {
          maxUses: Number(maxUses),
          validityMinutes: Number(validity),
          ...(competitionId ? { competitionId } : {}),
          ...(arenaId ? { arenaId } : {}),
        },
      }),
    onSuccess: (result) => {
      setCreated(result);
      void queryClient.invalidateQueries({ queryKey: ['devices', 'pairing-sessions'] });
    },
  });

  useEffect(() => {
    if (!created) return;
    let cancelled = false;
    void QRCode.toString(created.qr, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 }).then((text) => {
      if (!cancelled) setSvg(text);
    });
    return () => {
      cancelled = true;
    };
  }, [created]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>QR code d&apos;appairage</DialogTitle>
          <DialogDescription>
            {created
              ? 'Scannez ce QR code avec l’application, sur chaque appareil à connecter.'
              : 'Le QR code autorise directement les appareils qui le scannent pendant sa durée de validité.'}
          </DialogDescription>
        </DialogHeader>
        {created ? (
          <div className="flex flex-col items-center gap-3" data-testid="pairing-qr">
            {svg ? (
              <div className="w-72 max-w-full rounded-md bg-white p-2" role="img" aria-label="QR code d’appairage" dangerouslySetInnerHTML={{ __html: svg }} />
            ) : (
              <LoadingBlock label="Création du QR code…" />
            )}
            <div className="text-center text-sm">
              <div>
                Valable jusqu&apos;au <strong>{formatDateTime(created.session.expiresAt)}</strong> pour{' '}
                <strong>{created.session.maxUses}</strong> appareil(s).
              </div>
              {created.session.competitionName ? (
                <div className="text-muted-foreground">
                  {created.session.competitionName}
                  {created.session.arenaName ? ` · ${created.session.arenaName}` : ''}
                </div>
              ) : null}
            </div>
            <div className="w-full rounded-md border p-3 text-sm">
              <div className="mb-1 flex items-center gap-2 font-medium">
                <Smartphone className="size-4" /> Adresse du serveur dans le QR code
              </div>
              <ul className="font-mono text-xs" data-testid="pairing-urls">
                {created.payload.u.map((u) => (
                  <li key={u}>{u}</li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">
                Les appareils doivent être sur le même réseau Wi-Fi que ce poste. Le QR code n&apos;est plus affichable une fois
                cette fenêtre fermée : créez-en un nouveau si besoin.
              </p>
            </div>
          </div>
        ) : (
          <form
            id="pairing-form"
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate();
            }}
          >
            <Field label="Compétition (facultatif)" htmlFor="pairing-competition" className="sm:col-span-2">
              <Select
                id="pairing-competition"
                value={competitionId}
                onChange={(e) => {
                  setCompetitionId(e.target.value);
                  setArenaId('');
                }}
              >
                <option value="">Toutes compétitions</option>
                {(competitions.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Aire (facultatif)" htmlFor="pairing-arena" className="sm:col-span-2">
              <Select id="pairing-arena" value={arenaId} onChange={(e) => setArenaId(e.target.value)} disabled={!competitionId}>
                <option value="">Toutes les aires</option>
                {(arenas.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Nombre d’appareils" htmlFor="pairing-max" hint="1 à 50">
              <Input id="pairing-max" type="number" min={1} max={50} required value={maxUses} onChange={(e) => setMaxUses(e.target.value)} />
            </Field>
            <Field label="Validité (minutes)" htmlFor="pairing-validity" hint="1 à 240">
              <Input id="pairing-validity" type="number" min={1} max={240} required value={validity} onChange={(e) => setValidity(e.target.value)} />
            </Field>
            <div className="sm:col-span-2">
              <ErrorAlert error={create.error} />
            </div>
          </form>
        )}
        <DialogFooter>
          {created ? (
            <Button onClick={onClose}>Fermer</Button>
          ) : (
            <>
              <Button variant="outline" onClick={onClose}>
                Annuler
              </Button>
              <Button type="submit" form="pairing-form" disabled={create.isPending}>
                <QrCode /> Créer le QR code
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeviceHistoryDialog({ device, onClose }: { device: DeviceDto; onClose: () => void }) {
  const events = useQuery({
    queryKey: ['devices', device.id, 'sync-events'],
    queryFn: () => api<DeviceSyncEventDto[]>(`/devices/${device.id}/sync-events`),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Saisies reçues de « {device.name} »</DialogTitle>
          <DialogDescription>Saisies envoyées par la file d&apos;attente de l&apos;application (200 dernières).</DialogDescription>
        </DialogHeader>
        <ErrorAlert error={events.error} />
        {events.isLoading ? (
          <LoadingBlock />
        ) : (
          <div className="max-h-[60vh] overflow-y-auto">
            <Table data-testid="device-sync-events">
              <TableHeader>
                <TableRow>
                  <TableHead>Reçue</TableHead>
                  <TableHead>Saisie</TableHead>
                  <TableHead>Par</TableHead>
                  <TableHead>Résultat</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.data?.length ? (
                  events.data.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell className="text-sm">
                        {formatDateTime(e.receivedAt)}
                        <div className="text-xs text-muted-foreground">saisie à {formatDateTime(e.clientCreatedAt)} (heure de l&apos;appareil)</div>
                      </TableCell>
                      <TableCell className="text-sm">{SYNC_KIND_LABELS[e.kind] ?? e.kind}</TableCell>
                      <TableCell className="text-sm">{e.userName ?? '—'}</TableCell>
                      <TableCell>
                        <Badge variant={SYNC_STATUS[e.status].variant}>{SYNC_STATUS[e.status].label}</Badge>
                        {e.error ? <div className="mt-1 text-xs text-muted-foreground">{e.error}</div> : null}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableEmpty colSpan={4}>Aucune saisie reçue de cet appareil.</TableEmpty>
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
