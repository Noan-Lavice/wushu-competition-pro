'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@wcp/shared';
import type { DeviceDto } from '@wcp/types';
import { Alert, AlertDescription, AlertTitle } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent } from '@wcp/ui/card';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { Ban, Info, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorAlert, LoadingBlock, PageHeader } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { formatRelative } from '@/lib/format';

const STATUS: Record<DeviceDto['status'], { label: string; variant: 'success' | 'warning' | 'destructive' }> = {
  AUTHORIZED: { label: 'Autorisé', variant: 'success' },
  PENDING: { label: 'En attente', variant: 'warning' },
  REVOKED: { label: 'Révoqué', variant: 'destructive' },
};

export default function DevicesPage() {
  const { can } = usePermissions();
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<{ device: DeviceDto; action: 'authorize' | 'revoke' } | null>(null);
  const { data, error, isLoading } = useQuery({ queryKey: ['devices'], queryFn: () => api<DeviceDto[]>('/devices') });
  const canManage = can(PERMISSIONS.DEVICES_MANAGE);

  return (
    <>
      <PageHeader title="Appareils" description="Tablettes, smartphones, ordinateurs d'aire et écrans publics connus du serveur." />
      <Alert variant="info" className="mb-4">
        <Info className="size-4" />
        <AlertTitle>Appairage par QR code : phase 5</AlertTitle>
        <AlertDescription>
          Les appareils apparaîtront ici une fois l&apos;application mobile et l&apos;appairage livrés. La révocation, déjà
          opérationnelle côté serveur, coupe immédiatement toutes les sessions de l&apos;appareil.
        </AlertDescription>
      </Alert>
      <ErrorAlert error={error} />
      <Card>
        <CardContent className="pt-5">
          {isLoading ? (
            <LoadingBlock />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Appareil</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>État</TableHead>
                  <TableHead>Dernière activité</TableHead>
                  {canManage ? <TableHead className="text-right">Actions</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.length ? (
                  data.map((device) => (
                    <TableRow key={device.id}>
                      <TableCell className="font-medium">{device.name}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {device.kind} · {device.platform}
                      </TableCell>
                      <TableCell>
                        <Badge variant={STATUS[device.status].variant}>{STATUS[device.status].label}</Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatRelative(device.lastSeenAt)} {device.lastIp ? `· ${device.lastIp}` : ''}
                      </TableCell>
                      {canManage ? (
                        <TableCell className="text-right">
                          {device.status === 'PENDING' ? (
                            <Button size="sm" variant="outline" onClick={() => setTarget({ device, action: 'authorize' })}>
                              <ShieldCheck /> Autoriser
                            </Button>
                          ) : null}
                          {device.status !== 'REVOKED' ? (
                            <Button size="sm" variant="outline" className="ml-2 text-destructive" onClick={() => setTarget({ device, action: 'revoke' })}>
                              <Ban /> Révoquer
                            </Button>
                          ) : null}
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))
                ) : (
                  <TableEmpty colSpan={canManage ? 5 : 4}>Aucun appareil enregistré pour le moment.</TableEmpty>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {target ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setTarget(null)}
          title={target.action === 'revoke' ? 'Révoquer cet appareil ?' : 'Autoriser cet appareil ?'}
          description={
            target.action === 'revoke'
              ? `« ${target.device.name} » sera déconnecté immédiatement et devra être appairé à nouveau.`
              : `« ${target.device.name} » pourra se connecter au serveur.`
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
