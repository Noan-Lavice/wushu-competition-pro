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
import { useInvalidateTaolu, useTaoluRules } from '@/lib/taolu';

const SANDA_FUNCTIONS: OfficialFunction[] = ['CENTRAL_REFEREE', 'SANDA_JUDGE'];
const TAOLU_FUNCTIONS: OfficialFunction[] = ['TAOLU_HEAD_JUDGE', 'TAOLU_JUDGE'];
const COMMON_FUNCTIONS: OfficialFunction[] = ['TABLE_SECRETARY', 'TIMEKEEPER', 'ARENA_MANAGER'];
const ALL_FUNCTIONS = [...SANDA_FUNCTIONS, ...TAOLU_FUNCTIONS, ...COMMON_FUNCTIONS];
const SEATED: OfficialFunction[] = ['SANDA_JUDGE', 'TAOLU_JUDGE'];

/**
 * Composition du jury d'une aire. Sanda : arbitre central, juges de côté
 * (sièges). Taolu : juge-arbitre, juges par groupe (A, B, C… selon le
 * règlement) et siège. Table et chronométreur communs.
 */
export function OfficialsDialog({ competition, arena, onClose }: { competition: CompetitionDto; arena: ArenaDto; onClose: () => void }) {
  const { can, canAnywhere } = usePermissions();
  const canManage = can(PERMISSIONS.ARENAS_MANAGE, { competitionId: competition.id, arenaId: arena.id });
  const canListUsers = canAnywhere(PERMISSIONS.USERS_READ);
  const invalidateSanda = useInvalidateSanda(competition.id);
  const invalidateTaolu = useInvalidateTaolu(competition.id);
  const invalidate = () => Promise.all([invalidateSanda(), invalidateTaolu()]);
  const officials = useArenaOfficials(competition.id, arena.id);
  const hasTaolu = competition.disciplines.includes('TAOLU');
  const taoluRules = useTaoluRules(competition.id, hasTaolu);
  const panels = taoluRules.data?.rules?.panels ?? [];
  const FUNCTIONS = [
    ...(competition.disciplines.includes('SANDA') ? SANDA_FUNCTIONS : []),
    ...(hasTaolu ? TAOLU_FUNCTIONS : []),
    ...COMMON_FUNCTIONS,
  ];
  const [search, setSearch] = useState('');
  const [userId, setUserId] = useState('');
  const [fn, setFn] = useState<OfficialFunction | ''>('');
  const [seat, setSeat] = useState('');
  const [group, setGroup] = useState('');
  const panel = panels.find((p) => p.code === group);

  const users = useQuery({
    queryKey: ['users', 'officials-picker', search],
    queryFn: () => api<Paginated<UserSummaryDto>>('/users', { query: { search, isActive: 'true', pageSize: 50 } }),
    enabled: canManage && canListUsers,
  });

  const add = useMutation({
    mutationFn: () =>
      api(`/competitions/${competition.id}/arenas/${arena.id}/officials`, {
        method: 'POST',
        body: {
          userId,
          function: fn,
          seatNumber: fn && SEATED.includes(fn) ? Number(seat) : null,
          panelGroup: fn === 'TAOLU_JUDGE' ? group : null,
        },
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
    (a, b) =>
      ALL_FUNCTIONS.indexOf(a.function) - ALL_FUNCTIONS.indexOf(b.function) ||
      (a.panelGroup ?? '').localeCompare(b.panelGroup ?? '') ||
      (a.seatNumber ?? 0) - (b.seatNumber ?? 0),
  );
  const missingRole = rows.some((r) => !r.hasRequiredRole);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Jury — {arena.name}</DialogTitle>
          <DialogDescription>
            Le jury est recopié dans chaque combat ou passage au moment où il commence. Un juge occupe un siège (et, en
            Taolu, un siège dans un groupe de juges) : ses saisies portent ce numéro.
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
                      {o.panelGroup ? ` — groupe ${o.panelGroup}` : ''}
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
              {fn === 'TAOLU_JUDGE' ? (
                <Field
                  label="Groupe de juges"
                  htmlFor="off-group"
                  hint={taoluRules.data?.problem ?? (panel ? `${panel.label} : ${panel.judgesCount} juge(s)` : undefined)}
                >
                  <Select id="off-group" value={group} onChange={(e) => setGroup(e.target.value)}>
                    <option value="">Choisir…</option>
                    {panels.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.code} — {p.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}
              {fn && SEATED.includes(fn) ? (
                <Field label="Siège" htmlFor="off-seat">
                  <Input
                    id="off-seat"
                    type="number"
                    min={1}
                    max={fn === 'TAOLU_JUDGE' ? (panel?.judgesCount ?? 15) : 9}
                    value={seat}
                    onChange={(e) => setSeat(e.target.value)}
                  />
                </Field>
              ) : null}
              <div className="sm:col-span-2">
                <ErrorAlert error={add.error} />
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={!userId || !fn || (SEATED.includes(fn) && !seat) || (fn === 'TAOLU_JUDGE' && !group) || add.isPending}>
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
