'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@wcp/shared';
import type { ArenaDto, CompetitionDto } from '@wcp/types';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent } from '@wcp/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { arenaSchema } from '@wcp/validation';
import { Gavel, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorAlert, Field, LoadingBlock } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { generalError, useForm } from '@/lib/forms';
import { ARENA_STATUS_LABELS } from '@/lib/labels';
import { competitionKey, useArenas } from '@/lib/queries';
import { OfficialsDialog } from '@/components/sanda/officials-dialog';
import { isLocked } from './detail';

function ArenaDialog({
  competition,
  arena,
  nextNumber,
  onClose,
}: {
  competition: CompetitionDto;
  arena: ArenaDto | null;
  nextNumber: number;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const form = useForm({
    number: String(arena?.number ?? nextNumber),
    name: arena?.name ?? `Aire ${nextNumber}`,
    color: arena?.color ?? '',
    status: arena?.status ?? 'ACTIVE',
  });
  const mutation = useMutation({
    mutationFn: (body: unknown) =>
      arena
        ? api(`/competitions/${competition.id}/arenas/${arena.id}`, { method: 'PATCH', body })
        : api(`/competitions/${competition.id}/arenas`, { method: 'POST', body }),
    onSuccess: () => {
      toast.success(arena ? 'Aire mise à jour' : 'Aire ajoutée');
      void queryClient.invalidateQueries({ queryKey: competitionKey(competition.id) });
      onClose();
    },
    onError: form.handleServerError,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const data = form.validate(arenaSchema);
    if (data) mutation.mutate(data);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{arena ? `Modifier « ${arena.name} »` : 'Nouvelle aire'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <Field label="Numéro" htmlFor="f-number" error={form.errors.number}>
            <Input type="number" min={1} max={99} {...form.bind('number')} />
          </Field>
          <Field label="Nom" htmlFor="f-name" error={form.errors.name}>
            <Input {...form.bind('name')} />
          </Field>
          <Field label="Couleur (facultatif)" htmlFor="f-color" error={form.errors.color} hint="Repère visuel sur les écrans.">
            <Input type="color" className="h-10 w-20 p-1" {...form.bind('color')} />
          </Field>
          <Field label="État" htmlFor="f-status" error={form.errors.status}>
            <Select {...form.bind('status')}>
              {Object.entries(ARENA_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <ErrorAlert error={generalError(mutation.error)} />
          </div>
          <DialogFooter className="sm:col-span-2">
            <Button variant="outline" onClick={onClose}>
              Annuler
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
              Enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ArenasTab({ competition }: { competition: CompetitionDto }) {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canManage = can(PERMISSIONS.ARENAS_MANAGE, { competitionId: competition.id }) && !isLocked(competition);
  const { data: arenas, error, isLoading } = useArenas(competition.id);
  const [editing, setEditing] = useState<ArenaDto | 'new' | null>(null);
  const [removing, setRemoving] = useState<ArenaDto | null>(null);
  const [jury, setJury] = useState<ArenaDto | null>(null);
  const sanda = competition.disciplines.includes('SANDA') || competition.disciplines.includes('TAOLU');
  const showActions = canManage || sanda;
  const nextNumber = Math.max(0, ...(arenas ?? []).map((a) => a.number)) + 1;

  return (
    <Card>
      <CardContent className="pt-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Aires de combat (Sanda) et de compétition (Taolu). Les rôles de juge ou d&apos;arbitre peuvent être limités à une aire.
          </p>
          {canManage ? (
            <Button size="sm" onClick={() => setEditing('new')}>
              <Plus /> Ajouter une aire
            </Button>
          ) : null}
        </div>
        <ErrorAlert error={error} />
        {isLoading ? (
          <LoadingBlock />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">N°</TableHead>
                <TableHead>Nom</TableHead>
                <TableHead>État</TableHead>
                {showActions ? <TableHead className="w-40" /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {arenas?.length ? (
                arenas.map((arena) => (
                  <TableRow key={arena.id}>
                    <TableCell className="font-semibold tabular-nums">{arena.number}</TableCell>
                    <TableCell>
                      <span className="flex items-center gap-2">
                        {arena.color ? <span className="size-3 rounded-full" style={{ backgroundColor: arena.color }} /> : null}
                        {arena.name}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant={arena.status === 'ACTIVE' ? 'success' : 'secondary'}>{ARENA_STATUS_LABELS[arena.status]}</Badge>
                    </TableCell>
                    {showActions ? (
                      <TableCell className="text-right">
                        {sanda ? (
                          <Button size="sm" variant="outline" className="mr-1" onClick={() => setJury(arena)}>
                            <Gavel /> Jury
                          </Button>
                        ) : null}
                        {canManage ? (
                          <>
                            <Button size="icon" variant="ghost" aria-label={`Modifier ${arena.name}`} onClick={() => setEditing(arena)}>
                              <Pencil />
                            </Button>
                            <Button size="icon" variant="ghost" aria-label={`Supprimer ${arena.name}`} onClick={() => setRemoving(arena)}>
                              <Trash2 className="text-destructive" />
                            </Button>
                          </>
                        ) : null}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))
              ) : (
                <TableEmpty colSpan={showActions ? 4 : 3}>Aucune aire définie.</TableEmpty>
              )}
            </TableBody>
          </Table>
        )}
      </CardContent>
      {editing ? (
        <ArenaDialog
          competition={competition}
          arena={editing === 'new' ? null : editing}
          nextNumber={nextNumber}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {jury ? <OfficialsDialog competition={competition} arena={jury} onClose={() => setJury(null)} /> : null}
      {removing ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setRemoving(null)}
          title={`Supprimer « ${removing.name} » ?`}
          description="Suppression refusée si l’aire est utilisée (rôles attribués, combats, passages ou appareils) : dans ce cas, fermez-la plutôt."
          confirmLabel="Supprimer"
          destructive
          onConfirm={async () => {
            await api(`/competitions/${competition.id}/arenas/${removing.id}`, { method: 'DELETE' });
            toast.success('Aire supprimée');
            await queryClient.invalidateQueries({ queryKey: competitionKey(competition.id) });
          }}
        />
      ) : null}
    </Card>
  );
}
