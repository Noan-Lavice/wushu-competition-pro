'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { OFFICIAL_FUNCTION_LABELS, PERMISSIONS } from '@wcp/shared';
import type { ArenaDto, CompetitionDto, OfficialFunction, Paginated, UserSummaryDto } from '@wcp/types';
import { Alert, AlertDescription } from '@wcp/ui/alert';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { AlertTriangle, Loader2, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ErrorAlert, Field, LoadingBlock } from '@/components/common';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/auth';
import { useArenaOfficials, useInvalidateSanda } from '@/lib/sanda';

const FUNCTIONS: OfficialFunction[] = ['CENTRAL_REFEREE', 'SANDA_JUDGE', 'TABLE_SECRETARY', 'TIMEKEEPER', 'ARENA_MANAGER'];

/** Composition du jury d'une aire : arbitre central, juges de côté (sièges), table. */
export function OfficialsDialog({ competition, arena, onClose }: { competition: CompetitionDto; arena: ArenaDto; onClose: () => void }) {
  const { can, canAnywhere } = usePermissions();
  const canManage = can(PERMISSIONS.ARENAS_MANAGE, { competitionId: competition.id, arenaId: arena.id });
  const canListUsers = canAnywhere(PERMISSIONS.USERS_READ);
  const invalidate = useInvalidateSanda(competition.id);
  const officials = useArenaOfficials(competition.id, arena.id);
  const [search, setSearch] = useState('');
  const [userId, setUserId] = useState('');
  const [fn, setFn] = useState<OfficialFunction | ''>('');
  const [seat, setSeat] = useState('');

  const users = useQuery({
    queryKey: ['users', 'officials-picker', search],
    queryFn: () => api<Paginated<UserSummaryDto>>('/users', { query: { search, isActive: 'true', pageSize: 50 } }),
    enabled: canManage && canListUsers,
  });

  const add = useMutation({
    mutationFn: () =>
      api(`/competitions/${competition.id}/arenas/${arena.id}/officials`, {
        method: 'POST',
        body: { userId, function: fn, seatNumber: fn === 'SANDA_JUDGE' ? Number(seat) : null },
      }),
    onSuccess: () => {
      toast.success('Officiel ajouté au jury');
      setUserId('');
      setSeat('');
      void invalidate();
    },
  });
  const remove = useMutation({
    mutationFn: (assignmentId: string) => api(`/competitions/${competition.id}/arenas/${arena.id}/officials/${assignmentId}`, { method: 'DELETE' }),
    onSuccess: () => void invalidate(),
    onError: (e) => toast.error(e.message),
  });

  const rows = [...(officials.data ?? [])].sort(
    (a, b) => FUNCTIONS.indexOf(a.function) - FUNCTIONS.indexOf(b.function) || (a.seatNumber ?? 0) - (b.seatNumber ?? 0),
  );
  const missingRole = rows.some((r) => !r.hasRequiredRole);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Jury — {arena.name}</DialogTitle>
          <DialogDescription>
            Le jury est recopié dans chaque combat au moment où il commence. Un juge de côté occupe un siège : sa feuille de
            pointage porte ce numéro.
          </DialogDescription>
        </DialogHeader>
        {officials.isLoading ? (
          <LoadingBlock />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fonction</TableHead>
                <TableHead>Officiel</TableHead>
                {canManage ? <TableHead className="w-12" /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length ? (
                rows.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell>
                      {OFFICIAL_FUNCTION_LABELS[o.function]}
                      {o.seatNumber ? ` — siège ${o.seatNumber}` : ''}
                    </TableCell>
                    <TableCell>
                      <span className="flex items-center gap-2">
                        {o.userName}
                        {!o.hasRequiredRole ? (
                          <Badge variant="warning" title="Ce compte n'a pas le rôle nécessaire sur cette aire">
                            rôle manquant
                          </Badge>
                        ) : null}
                      </span>
                    </TableCell>
                    {canManage ? (
                      <TableCell>
                        <Button size="icon" variant="ghost" aria-label={`Retirer ${o.userName} du jury`} onClick={() => remove.mutate(o.id)}>
                          <Trash2 className="text-destructive" />
                        </Button>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))
              ) : (
                <TableEmpty colSpan={3}>Aucun officiel affecté à cette aire.</TableEmpty>
              )}
            </TableBody>
          </Table>
        )}
        {missingRole ? (
          <Alert variant="warning">
            <AlertTriangle className="size-4" />
            <AlertDescription>
              Un officiel sans le rôle correspondant sur cette aire ne pourra pas saisir. Attribuez-le dans Utilisateurs.
            </AlertDescription>
          </Alert>
        ) : null}

        {canManage ? (
          canListUsers ? (
            <form
              className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                add.mutate();
              }}
            >
              <Field label="Rechercher un compte" htmlFor="off-search">
                <Input id="off-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom ou identifiant" />
              </Field>
              <Field label="Compte" htmlFor="off-user">
                <Select id="off-user" value={userId} onChange={(e) => setUserId(e.target.value)}>
                  <option value="">Choisir…</option>
                  {(users.data?.items ?? []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.displayName} (@{u.username})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Fonction" htmlFor="off-function">
                <Select id="off-function" value={fn} onChange={(e) => setFn(e.target.value as OfficialFunction | '')}>
                  <option value="">Choisir…</option>
                  {FUNCTIONS.map((f) => (
                    <option key={f} value={f}>
                      {OFFICIAL_FUNCTION_LABELS[f]}
                    </option>
                  ))}
                </Select>
              </Field>
              {fn === 'SANDA_JUDGE' ? (
                <Field label="Siège" htmlFor="off-seat">
                  <Input id="off-seat" type="number" min={1} max={9} value={seat} onChange={(e) => setSeat(e.target.value)} />
                </Field>
              ) : null}
              <div className="sm:col-span-2">
                <ErrorAlert error={add.error} />
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={!userId || !fn || (fn === 'SANDA_JUDGE' && !seat) || add.isPending}>
                  {add.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
                  Ajouter au jury
                </Button>
              </div>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">La liste des comptes demande la permission de consulter les utilisateurs.</p>
          )
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
