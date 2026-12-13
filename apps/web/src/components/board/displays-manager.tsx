'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DISPLAY_APP_PATH, PERMISSIONS } from '@wcp/shared';
import type { DisplayAccessDto, DisplayConfig, DisplayDto, DisplayGeneralPage, DisplayMode } from '@wcp/types';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Checkbox } from '@wcp/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Label } from '@wcp/ui/label';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { Copy, ExternalLink, KeyRound, Loader2, MonitorPlay, Pencil, Plus, Power, Trash2 } from 'lucide-react';
import QRCode from 'qrcode';
import { type FormEvent, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorAlert, Field, LoadingBlock } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { DISPLAY_MODE_LABELS, DISPLAY_OPTIONS, DISPLAY_PAGE_LABELS, displaysKey, useDisplays } from '@/lib/board';
import { formatRelative } from '@/lib/format';
import { useArenas } from '@/lib/queries';

const DEFAULT_CONFIG: DisplayConfig = {
  showClubs: true,
  showCountry: false,
  showLiveSheets: false,
  showScoresBeforeValidation: false,
  showRanking: true,
  publishedOnly: false,
  generalPages: ['ARENAS', 'RESULTS', 'PODIUMS', 'MEDALS'],
  rotateSeconds: 20,
  theme: 'DARK',
};

/** Lien à ouvrir sur ce poste (même adresse que l'interface). */
function localLink(token: string): string {
  return `${window.location.origin}${DISPLAY_APP_PATH}/?t=${token}`;
}

function AccessDialog({ access, onClose }: { access: DisplayAccessDto; onClose: () => void }) {
  const [svg, setSvg] = useState<string | null>(null);
  const first = access.urls[0] ?? localLink(access.token);
  useEffect(() => {
    let cancelled = false;
    void QRCode.toString(first, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 }).then((text) => {
      if (!cancelled) setSvg(text);
    });
    return () => {
      cancelled = true;
    };
  }, [first]);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Lien copié');
    } catch {
      toast.error('Copie impossible : sélectionnez le lien à la main.');
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Lien de l&apos;écran « {access.display.name} »</DialogTitle>
          <DialogDescription>
            Ouvrez ce lien dans le navigateur du téléviseur ou de l&apos;ordinateur relié à l&apos;écran, sur le réseau de la salle. Le lien
            n&apos;est montré qu&apos;une fois : si vous le perdez, créez-en un nouveau (l&apos;ancien cesse alors de fonctionner).
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-3" data-testid="display-access">
          {svg ? (
            <div className="w-60 max-w-full rounded-md bg-white p-2" role="img" aria-label="QR code du lien de l’écran" dangerouslySetInnerHTML={{ __html: svg }} />
          ) : (
            <LoadingBlock label="Création du QR code…" />
          )}
          <ul className="flex w-full flex-col gap-2 text-xs" data-testid="display-urls">
            {access.urls.map((u) => (
              <li key={u} className="flex items-center gap-2 rounded-md border p-2">
                <span className="min-w-0 flex-1 break-all font-mono">{u}</span>
                <Button size="icon" variant="ghost" aria-label="Copier le lien" onClick={() => void copy(u)}>
                  <Copy />
                </Button>
              </li>
            ))}
          </ul>
          {access.urls.length === 0 ? (
            <p className="text-sm text-warning-foreground">Aucune adresse réseau local trouvée sur le serveur : vérifiez sa connexion au Wi-Fi ou au routeur.</p>
          ) : null}
        </div>
        <DialogFooter>
          <Button asChild variant="outline">
            <a href={localLink(access.token)} target="_blank" rel="noreferrer" data-testid="display-open-local">
              <ExternalLink /> Ouvrir sur ce poste
            </a>
          </Button>
          <Button onClick={onClose}>Fermer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DisplayDialog({
  competitionId,
  display,
  onClose,
  onCreated,
}: {
  competitionId: string;
  display: DisplayDto | null;
  onClose: () => void;
  onCreated: (access: DisplayAccessDto) => void;
}) {
  const queryClient = useQueryClient();
  const arenas = useArenas(competitionId);
  const [name, setName] = useState(display?.name ?? '');
  const [mode, setMode] = useState<DisplayMode>(display?.mode ?? 'SANDA');
  const [arenaId, setArenaId] = useState(display?.arenaId ?? '');
  const [config, setConfig] = useState<DisplayConfig>(display?.config ?? DEFAULT_CONFIG);
  const setOption = <K extends keyof DisplayConfig>(key: K, value: DisplayConfig[K]) => setConfig((c) => ({ ...c, [key]: value }));
  const togglePage = (page: DisplayGeneralPage, on: boolean) =>
    setOption(
      'generalPages',
      (Object.keys(DISPLAY_PAGE_LABELS) as DisplayGeneralPage[]).filter((p) => (p === page ? on : config.generalPages.includes(p))),
    );

  const save = useMutation({
    mutationFn: async (): Promise<DisplayAccessDto | null> => {
      const body = { name, mode, arenaId: mode === 'GENERAL' ? null : arenaId || null, config };
      if (display) {
        await api<DisplayDto>(`/competitions/${competitionId}/displays/${display.id}`, { method: 'PATCH', body });
        return null;
      }
      return api<DisplayAccessDto>(`/competitions/${competitionId}/displays`, { method: 'POST', body });
    },
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: displaysKey(competitionId) });
      if (created) onCreated(created);
      else {
        toast.success('Écran modifié : il se met à jour tout seul');
        onClose();
      }
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{display ? `Modifier « ${display.name} »` : 'Nouvel écran public'}</DialogTitle>
          <DialogDescription>Un écran public ne fait que consulter : il ne permet aucune saisie et ne montre que les informations autorisées ici.</DialogDescription>
        </DialogHeader>
        <form id="display-form" className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
          <div className="sm:col-span-2">
            <ErrorAlert error={save.error} />
          </div>
          <Field label="Nom de l'écran" htmlFor="display-name" className="sm:col-span-2">
            <Input id="display-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. : Téléviseur aire 1" maxLength={120} required />
          </Field>
          <Field label="Contenu" htmlFor="display-mode">
            <Select id="display-mode" value={mode} onChange={(e) => setMode(e.target.value as DisplayMode)}>
              {(Object.keys(DISPLAY_MODE_LABELS) as DisplayMode[]).map((m) => (
                <option key={m} value={m}>
                  {DISPLAY_MODE_LABELS[m]}
                </option>
              ))}
            </Select>
          </Field>
          {mode !== 'GENERAL' ? (
            <Field label="Aire" htmlFor="display-arena">
              <Select id="display-arena" value={arenaId} onChange={(e) => setArenaId(e.target.value)} required>
                <option value="">Choisir…</option>
                {(arenas.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <Field label="Durée de chaque page (secondes)" htmlFor="display-rotate">
              <Input
                id="display-rotate"
                type="number"
                min={5}
                max={600}
                value={String(config.rotateSeconds)}
                onChange={(e) => setOption('rotateSeconds', Number(e.target.value))}
              />
            </Field>
          )}
          <fieldset className="flex flex-col gap-2 sm:col-span-2">
            <legend className="mb-1 text-sm font-medium">Informations affichées</legend>
            {DISPLAY_OPTIONS.filter((o) => o.modes.includes(mode)).map((o) => (
              <Label key={o.key} className="flex items-center gap-2 font-normal">
                <Checkbox checked={config[o.key]} onChange={(e) => setOption(o.key, e.target.checked)} data-testid={`option-${o.key}`} />
                {o.label}
              </Label>
            ))}
          </fieldset>
          {mode === 'GENERAL' ? (
            <fieldset className="flex flex-col gap-2 sm:col-span-2">
              <legend className="mb-1 text-sm font-medium">Pages affichées tour à tour</legend>
              {(Object.keys(DISPLAY_PAGE_LABELS) as DisplayGeneralPage[]).map((p) => (
                <Label key={p} className="flex items-center gap-2 font-normal">
                  <Checkbox checked={config.generalPages.includes(p)} onChange={(e) => togglePage(p, e.target.checked)} />
                  {DISPLAY_PAGE_LABELS[p]}
                </Label>
              ))}
            </fieldset>
          ) : null}
          <Field label="Thème" htmlFor="display-theme">
            <Select id="display-theme" value={config.theme} onChange={(e) => setOption('theme', e.target.value as DisplayConfig['theme'])}>
              <option value="DARK">Sombre (salle)</option>
              <option value="LIGHT">Clair</option>
            </Select>
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form="display-form" disabled={save.isPending}>
            {save.isPending ? <Loader2 className="animate-spin" /> : null}
            {display ? 'Enregistrer' : 'Créer et afficher le lien'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Écrans publics d'une compétition (responsable du tableau public). */
export function DisplaysManager({ competitionId }: { competitionId: string }) {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canManage = can(PERMISSIONS.DISPLAY_MANAGE, { competitionId });
  const displays = useDisplays(competitionId);
  const [editing, setEditing] = useState<DisplayDto | 'new' | null>(null);
  const [access, setAccess] = useState<DisplayAccessDto | null>(null);
  const [renewing, setRenewing] = useState<DisplayDto | null>(null);
  const [removing, setRemoving] = useState<DisplayDto | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: displaysKey(competitionId) });

  const toggle = useMutation({
    mutationFn: (d: DisplayDto) => api(`/competitions/${competitionId}/displays/${d.id}`, { method: 'PATCH', body: { isActive: !d.isActive } }),
    onSuccess: () => void refresh(),
    onError: (e) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Écrans publics</CardTitle>
          <CardDescription>
            Chaque écran a son lien, en lecture seule, qui s&apos;ouvre dans un navigateur sur le réseau de la salle. Il se met à jour tout seul.
          </CardDescription>
        </div>
        {canManage ? (
          <Button onClick={() => setEditing('new')}>
            <Plus /> Nouvel écran
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>
        <ErrorAlert error={displays.error} />
        {displays.isLoading ? (
          <LoadingBlock />
        ) : (
          <Table data-testid="displays-table">
            <TableHeader>
              <TableRow>
                <TableHead>Écran</TableHead>
                <TableHead>Contenu</TableHead>
                <TableHead>État</TableHead>
                <TableHead>Dernière lecture</TableHead>
                {canManage ? <TableHead className="text-right">Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {displays.data?.length ? (
                displays.data.map((d) => (
                  <TableRow key={d.id} data-testid={`display-row-${d.name}`}>
                    <TableCell className="font-medium">
                      <span className="inline-flex items-center gap-2">
                        <MonitorPlay className="size-4 text-muted-foreground" /> {d.name}
                      </span>
                    </TableCell>
                    <TableCell>
                      {DISPLAY_MODE_LABELS[d.mode]}
                      {d.arenaName ? <span className="text-muted-foreground"> · {d.arenaName}</span> : null}
                    </TableCell>
                    <TableCell>
                      {d.isActive ? (
                        <Badge variant={d.connected ? 'success' : 'secondary'} data-testid="display-connected">
                          {d.connected ? `${d.connected} connecté(s)` : 'Non connecté'}
                        </Badge>
                      ) : (
                        <Badge variant="destructive">Désactivé</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {formatRelative(d.lastSeenAt)}
                      {d.lastIp ? <span className="font-mono text-xs"> · {d.lastIp}</span> : null}
                    </TableCell>
                    {canManage ? (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button size="icon" variant="ghost" aria-label={`Modifier ${d.name}`} onClick={() => setEditing(d)}>
                            <Pencil />
                          </Button>
                          <Button size="icon" variant="ghost" aria-label={`Nouveau lien pour ${d.name}`} onClick={() => setRenewing(d)}>
                            <KeyRound />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={d.isActive ? `Désactiver ${d.name}` : `Réactiver ${d.name}`}
                            onClick={() => toggle.mutate(d)}
                          >
                            <Power className={d.isActive ? undefined : 'text-destructive'} />
                          </Button>
                          <Button size="icon" variant="ghost" aria-label={`Supprimer ${d.name}`} onClick={() => setRemoving(d)}>
                            <Trash2 />
                          </Button>
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))
              ) : (
                <TableEmpty colSpan={canManage ? 5 : 4}>Aucun écran public pour cette compétition.</TableEmpty>
              )}
            </TableBody>
          </Table>
        )}
      </CardContent>

      {editing ? (
        <DisplayDialog
          competitionId={competitionId}
          display={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onCreated={(created) => {
            setEditing(null);
            setAccess(created);
          }}
        />
      ) : null}
      {access ? <AccessDialog access={access} onClose={() => setAccess(null)} /> : null}
      <ConfirmDialog
        open={!!renewing}
        onOpenChange={(open) => !open && setRenewing(null)}
        title="Créer un nouveau lien ?"
        description="L’ancien lien cesse aussitôt de fonctionner : les écrans ouverts avec lui sont déconnectés et devront ouvrir le nouveau lien."
        confirmLabel="Nouveau lien"
        onConfirm={async () => {
          const created = await api<DisplayAccessDto>(`/competitions/${competitionId}/displays/${renewing!.id}/token`, { method: 'POST' });
          void refresh();
          setAccess(created);
        }}
      />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Supprimer l’écran « ${removing?.name ?? ''} » ?`}
        description="Les écrans ouverts avec son lien sont déconnectés. Cette action est tracée dans le journal."
        confirmLabel="Supprimer"
        destructive
        onConfirm={async () => {
          await api(`/competitions/${competitionId}/displays/${removing!.id}`, { method: 'DELETE' });
          void refresh();
        }}
      />
    </Card>
  );
}
