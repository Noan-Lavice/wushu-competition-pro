'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, ROLE_SCOPE_LABELS, type RoleScope } from '@wcp/shared';
import type { ArenaDto, CompetitionDto, GrantDto, Paginated, RoleDto, SessionDto, UserSummaryDto } from '@wcp/types';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent } from '@wcp/ui/card';
import { Checkbox } from '@wcp/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { createUserSchema, resetPasswordSchema } from '@wcp/validation';
import { KeyRound, Loader2, LogOut, Plus, Search, ShieldPlus, Trash2, Unlock, UserCheck, UserX } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorAlert, Field, LoadingBlock, PageHeader, Pagination } from '@/components/common';
import { api, ApiError, errorMessage, firstErrorPerField } from '@/lib/api';
import { useMe, usePermissions } from '@/lib/auth';
import { describeUserAgent, formatDateTime, formatRelative } from '@/lib/format';

function scopeLabel(grant: GrantDto): string {
  if (grant.scope === 'GLOBAL') return ROLE_SCOPE_LABELS.GLOBAL;
  if (grant.scope === 'COMPETITION') return grant.competitionName ?? 'Compétition';
  return `${grant.competitionName ?? ''} · ${grant.arenaName ?? 'Aire'}`;
}

function StatusBadges({ user }: { user: UserSummaryDto }) {
  return (
    <div className="flex flex-wrap gap-1">
      {user.isActive ? <Badge variant="success">Actif</Badge> : <Badge variant="secondary">Désactivé</Badge>}
      {user.lockedUntil ? <Badge variant="destructive">Verrouillé</Badge> : null}
      {user.mustChangePassword ? <Badge variant="warning">Mot de passe provisoire</Badge> : null}
    </div>
  );
}

function zodErrors(result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) {
  if (result.success || !result.error) return {};
  return firstErrorPerField(result.error.issues);
}

function CreateUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ username: '', displayName: '', email: '', password: '', mustChangePassword: true });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const mutation = useMutation({
    mutationFn: (body: typeof form) => api<UserSummaryDto>('/users', { method: 'POST', body }),
    onSuccess: (user) => {
      toast.success(`Compte « ${user.username} » créé`);
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      setForm({ username: '', displayName: '', email: '', password: '', mustChangePassword: true });
      onOpenChange(false);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.issues?.length) setErrors(e.fieldErrors);
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const fieldErrors = zodErrors(createUserSchema.safeParse(form));
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length === 0) mutation.mutate(form);
  };

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: key === 'mustChangePassword' ? e.target.checked : e.target.value }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouvel utilisateur</DialogTitle>
          <DialogDescription>Les rôles s&apos;attribuent ensuite depuis la fiche du compte.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <Field label="Identifiant de connexion" htmlFor="new-username" error={errors.username} hint="Minuscules, chiffres, point, tiret.">
            <Input id="new-username" value={form.username} onChange={set('username')} autoCapitalize="none" />
          </Field>
          <Field label="Nom affiché" htmlFor="new-displayName" error={errors.displayName}>
            <Input id="new-displayName" value={form.displayName} onChange={set('displayName')} />
          </Field>
          <Field label="E-mail (facultatif)" htmlFor="new-email" error={errors.email}>
            <Input id="new-email" type="email" value={form.email} onChange={set('email')} />
          </Field>
          <Field label="Mot de passe initial" htmlFor="new-password" error={errors.password} hint="10 caractères minimum, lettres et chiffres.">
            <Input id="new-password" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={form.mustChangePassword} onChange={set('mustChangePassword')} />
            Imposer le changement à la première connexion
          </label>
          {mutation.error && !(mutation.error instanceof ApiError && mutation.error.issues?.length) ? (
            <ErrorAlert error={mutation.error} />
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
              Créer le compte
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ user, open, onOpenChange }: { user: UserSummaryDto; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [newPassword, setPassword] = useState('');
  const [mustChangePassword, setMustChange] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const mutation = useMutation({
    mutationFn: () => api(`/users/${user.id}/reset-password`, { method: 'POST', body: { newPassword, mustChangePassword } }),
    onSuccess: () => {
      toast.success('Mot de passe réinitialisé. Les sessions du compte ont été fermées.');
      setPassword('');
      onOpenChange(false);
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const fieldErrors = zodErrors(resetPasswordSchema.safeParse({ newPassword, mustChangePassword }));
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length === 0) mutation.mutate();
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Réinitialiser le mot de passe</DialogTitle>
          <DialogDescription>
            Compte « {user.username} ». Toutes ses sessions ouvertes seront fermées immédiatement.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <Field label="Nouveau mot de passe" htmlFor="reset-password" error={errors.newPassword}>
            <Input id="reset-password" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={mustChangePassword} onChange={(e) => setMustChange(e.target.checked)} />
            Imposer le changement à la prochaine connexion
          </label>
          <ErrorAlert error={mutation.error} />
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Réinitialiser
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Attribution d'un rôle : globale, limitée à une compétition, ou à une aire
 * d'une compétition, selon les portées autorisées pour le rôle.
 */
function RoleAssignment({ userId, roles, onAssigned }: { userId: string; roles: RoleDto[]; onAssigned: () => Promise<void> }) {
  const { canAnywhere } = usePermissions();
  const [scope, setScope] = useState<RoleScope>('GLOBAL');
  const [roleCode, setRoleCode] = useState('');
  const [competitionId, setCompetitionId] = useState('');
  const [arenaId, setArenaId] = useState('');
  const canListCompetitions = canAnywhere(PERMISSIONS.COMPETITIONS_READ);

  const competitions = useQuery({
    queryKey: ['competitions', 'list', 'role-assignment'],
    queryFn: () => api<Paginated<CompetitionDto>>('/competitions', { query: { pageSize: 200 } }),
    enabled: scope !== 'GLOBAL' && canListCompetitions,
  });
  const arenas = useQuery({
    queryKey: ['competitions', competitionId, 'arenas'],
    queryFn: () => api<ArenaDto[]>(`/competitions/${competitionId}/arenas`),
    enabled: scope === 'ARENA' && !!competitionId,
  });

  const assign = useMutation({
    mutationFn: () =>
      api(`/users/${userId}/roles`, {
        method: 'POST',
        body: {
          roleCode,
          ...(scope !== 'GLOBAL' ? { competitionId } : {}),
          ...(scope === 'ARENA' ? { arenaId } : {}),
        },
      }),
    onSuccess: async () => {
      toast.success('Rôle attribué');
      setRoleCode('');
      await onAssigned();
    },
  });

  const scopes = (['GLOBAL', 'COMPETITION', 'ARENA'] as const).filter((s) => roles.some((r) => r.allowedScopes.includes(s)));
  const scopedRoles = roles.filter((r) => r.allowedScopes.includes(scope));
  const ready = !!roleCode && (scope === 'GLOBAL' || !!competitionId) && (scope !== 'ARENA' || !!arenaId);

  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Select
          value={scope}
          onChange={(e) => {
            setScope(e.target.value as RoleScope);
            setRoleCode('');
            setArenaId('');
          }}
          aria-label="Portée du rôle"
        >
          {scopes.map((s) => (
            <option key={s} value={s}>
              {s === 'GLOBAL' ? 'Portée : globale' : s === 'COMPETITION' ? 'Portée : une compétition' : 'Portée : une aire'}
            </option>
          ))}
        </Select>
        <Select value={roleCode} onChange={(e) => setRoleCode(e.target.value)} aria-label="Rôle à attribuer">
          <option value="">Choisir un rôle…</option>
          {scopedRoles.map((role) => (
            <option key={role.code} value={role.code}>
              {role.label}
            </option>
          ))}
        </Select>
        {scope !== 'GLOBAL' ? (
          <Select
            value={competitionId}
            onChange={(e) => {
              setCompetitionId(e.target.value);
              setArenaId('');
            }}
            aria-label="Compétition"
            className={scope === 'COMPETITION' ? 'sm:col-span-2' : undefined}
          >
            <option value="">{canListCompetitions ? 'Choisir la compétition…' : 'Liste des compétitions non accessible'}</option>
            {(competitions.data?.items ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        ) : null}
        {scope === 'ARENA' ? (
          <Select value={arenaId} onChange={(e) => setArenaId(e.target.value)} aria-label="Aire" disabled={!competitionId}>
            <option value="">{competitionId && arenas.data?.length === 0 ? 'Aucune aire dans cette compétition' : 'Choisir l’aire…'}</option>
            {(arenas.data ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.number}. {a.name}
              </option>
            ))}
          </Select>
        ) : null}
      </div>
      <Button className="self-start" onClick={() => assign.mutate()} disabled={!ready || assign.isPending}>
        <ShieldPlus /> Attribuer
      </Button>
      {assign.error ? <ErrorAlert error={assign.error} /> : null}
      <p className="text-xs text-muted-foreground">
        Un rôle limité à une aire donne, au niveau de la compétition, uniquement la consultation. Vous ne pouvez attribuer que
        des permissions que vous possédez vous-même dans la portée choisie.
      </p>
    </div>
  );
}

type Confirm = { title: string; description: string; label: string; destructive?: boolean; run: () => Promise<unknown> } | null;

function UserDialog({ userId, onClose }: { userId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const { can, canAnywhere } = usePermissions();
  const canManage = can(PERMISSIONS.USERS_MANAGE);
  const canAssign = canAnywhere(PERMISSIONS.ROLES_ASSIGN);
  const canSessions = can(PERMISSIONS.SESSIONS_MANAGE);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [edit, setEdit] = useState<{ displayName: string; email: string } | null>(null);

  const { data: user, error, isLoading } = useQuery({
    queryKey: ['users', userId],
    queryFn: () => api<UserSummaryDto>(`/users/${userId}`),
  });
  const { data: roles } = useQuery({
    queryKey: ['roles'],
    queryFn: () => api<RoleDto[]>('/roles'),
    enabled: canAssign,
  });
  const { data: sessions } = useQuery({
    queryKey: ['users', userId, 'sessions'],
    queryFn: () => api<SessionDto[]>(`/users/${userId}/sessions`),
    enabled: canSessions,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['users'] });
  };
  const run = (fn: () => Promise<unknown>, success: string) => async () => {
    await fn();
    toast.success(success);
    await refresh();
  };

  const saveEdit = useMutation({
    mutationFn: (body: { displayName: string; email: string }) =>
      api(`/users/${userId}`, { method: 'PATCH', body: { displayName: body.displayName, email: body.email || null } }),
    onSuccess: async () => {
      toast.success('Compte mis à jour');
      setEdit(null);
      await refresh();
    },
  });

  const isSelf = me?.id === userId;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        {isLoading || !user ? (
          error ? <ErrorAlert error={error} /> : <LoadingBlock />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-3">
                {user.displayName}
                <span className="text-sm font-normal text-muted-foreground">@{user.username}</span>
              </DialogTitle>
              <DialogDescription asChild>
                <div className="flex flex-col gap-2">
                  <StatusBadges user={user} />
                  <span>
                    Dernière connexion : {formatDateTime(user.lastLoginAt)} · créé le {formatDateTime(user.createdAt)}
                  </span>
                </div>
              </DialogDescription>
            </DialogHeader>

            {canManage ? (
              <section className="flex flex-col gap-3">
                <h4 className="text-sm font-semibold">Informations</h4>
                {edit ? (
                  <form
                    className="grid gap-3 sm:grid-cols-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveEdit.mutate(edit);
                    }}
                  >
                    <Field label="Nom affiché" htmlFor="edit-name">
                      <Input id="edit-name" value={edit.displayName} onChange={(e) => setEdit({ ...edit, displayName: e.target.value })} />
                    </Field>
                    <Field label="E-mail" htmlFor="edit-email">
                      <Input id="edit-email" type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
                    </Field>
                    <div className="flex gap-2 sm:col-span-2">
                      <Button type="submit" size="sm" disabled={saveEdit.isPending}>
                        Enregistrer
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setEdit(null)}>
                        Annuler
                      </Button>
                    </div>
                    {saveEdit.error ? <ErrorAlert error={saveEdit.error} /> : null}
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-muted-foreground">E-mail : {user.email ?? '—'}</span>
                    <Button size="sm" variant="outline" onClick={() => setEdit({ displayName: user.displayName, email: user.email ?? '' })}>
                      Modifier
                    </Button>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setResetOpen(true)}>
                    <KeyRound /> Réinitialiser le mot de passe
                  </Button>
                  {user.lockedUntil ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void run(() => api(`/users/${userId}/unlock`, { method: 'POST' }), 'Compte déverrouillé')().catch((e) => toast.error(errorMessage(e)))}
                    >
                      <Unlock /> Déverrouiller
                    </Button>
                  ) : null}
                  {user.isActive ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-destructive"
                      disabled={isSelf}
                      onClick={() =>
                        setConfirm({
                          title: 'Désactiver ce compte ?',
                          description: `« ${user.username} » ne pourra plus se connecter et ses sessions seront fermées immédiatement. L'historique est conservé.`,
                          label: 'Désactiver',
                          destructive: true,
                          run: run(() => api(`/users/${userId}`, { method: 'PATCH', body: { isActive: false } }), 'Compte désactivé'),
                        })
                      }
                    >
                      <UserX /> Désactiver
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void run(() => api(`/users/${userId}`, { method: 'PATCH', body: { isActive: true } }), 'Compte réactivé')().catch((e) => toast.error(errorMessage(e)))}
                    >
                      <UserCheck /> Réactiver
                    </Button>
                  )}
                </div>
              </section>
            ) : null}

            <section className="flex flex-col gap-3">
              <h4 className="text-sm font-semibold">Rôles</h4>
              {user.roles.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun rôle : ce compte n&apos;a accès à aucune fonction.</p>
              ) : (
                <ul className="divide-y rounded-md border">
                  {user.roles.map((grant) => (
                    <li key={grant.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <div>
                        <div className="font-medium">{grant.roleLabel}</div>
                        <div className="text-xs text-muted-foreground">
                          {scopeLabel(grant)} · {grant.permissions.length} permission(s) · depuis le {formatDateTime(grant.grantedAt)}
                        </div>
                      </div>
                      {canAssign ? (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Retirer le rôle ${grant.roleLabel}`}
                          onClick={() =>
                            setConfirm({
                              title: 'Retirer ce rôle ?',
                              description: `« ${grant.roleLabel} » (${scopeLabel(grant)}) sera retiré à ${user.displayName}. Effet immédiat.`,
                              label: 'Retirer',
                              destructive: true,
                              run: run(() => api(`/users/${userId}/roles/${grant.id}`, { method: 'DELETE' }), 'Rôle retiré'),
                            })
                          }
                        >
                          <Trash2 className="text-destructive" />
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              {canAssign ? <RoleAssignment userId={userId} roles={roles ?? []} onAssigned={refresh} /> : null}
            </section>

            {canSessions && sessions ? (
              <section className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold">Sessions ouvertes ({sessions.length})</h4>
                  {sessions.length > 0 ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setConfirm({
                          title: 'Fermer toutes les sessions ?',
                          description: `${user.displayName} sera déconnecté de tous ses appareils.`,
                          label: 'Fermer les sessions',
                          destructive: true,
                          run: async () => {
                            await api(`/users/${userId}/sessions`, { method: 'DELETE' });
                            toast.success('Sessions fermées');
                            await queryClient.invalidateQueries({ queryKey: ['users', userId, 'sessions'] });
                          },
                        })
                      }
                    >
                      <LogOut /> Tout fermer
                    </Button>
                  ) : null}
                </div>
                {sessions.map((s) => (
                  <div key={s.id} className="flex justify-between text-xs text-muted-foreground">
                    <span>
                      {describeUserAgent(s.userAgent)} · {s.ip ?? 'IP inconnue'}
                    </span>
                    <span>active {formatRelative(s.lastSeenAt)}</span>
                  </div>
                ))}
              </section>
            ) : null}

            <ResetPasswordDialog user={user} open={resetOpen} onOpenChange={setResetOpen} />
            {confirm ? (
              <ConfirmDialog
                open
                onOpenChange={(open) => !open && setConfirm(null)}
                title={confirm.title}
                description={confirm.description}
                confirmLabel={confirm.label}
                destructive={confirm.destructive}
                onConfirm={confirm.run}
              />
            ) : null}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function UsersPage() {
  const { can } = usePermissions();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | 'true' | 'false'>('');
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const { data, error, isLoading } = useQuery({
    queryKey: ['users', { page, search, status }],
    queryFn: () => api<Paginated<UserSummaryDto>>('/users', { query: { page, pageSize: 25, search, isActive: status } }),
    placeholderData: (previous) => previous,
  });

  return (
    <>
      <PageHeader
        title="Utilisateurs"
        description="Comptes des organisateurs, officiels, juges et opérateurs."
        actions={
          can(PERMISSIONS.USERS_MANAGE) ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus /> Nouvel utilisateur
            </Button>
          ) : null
        }
      />
      <Card>
        <CardContent className="pt-5">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Rechercher par identifiant, nom ou e-mail"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <Select className="sm:w-48" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Filtrer par état">
              <option value="">Tous les comptes</option>
              <option value="true">Actifs</option>
              <option value="false">Désactivés</option>
            </Select>
          </div>
          <ErrorAlert error={error} />
          {isLoading ? (
            <LoadingBlock />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Utilisateur</TableHead>
                    <TableHead>Rôles</TableHead>
                    <TableHead>État</TableHead>
                    <TableHead>Dernière connexion</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data?.items.length ? (
                    data.items.map((user) => (
                      <TableRow key={user.id} className="cursor-pointer" onClick={() => setSelected(user.id)}>
                        <TableCell>
                          <div className="font-medium">{user.displayName}</div>
                          <div className="text-xs text-muted-foreground">@{user.username}</div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {user.roles.length ? (
                              user.roles.map((grant) => (
                                <Badge key={grant.id} variant="secondary" title={scopeLabel(grant)}>
                                  {grant.roleLabel}
                                  {grant.scope !== 'GLOBAL' ? <span className="opacity-60"> · {scopeLabel(grant)}</span> : null}
                                </Badge>
                              ))
                            ) : (
                              <span className="text-xs text-muted-foreground">Aucun</span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <StatusBadges user={user} />
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{formatRelative(user.lastLoginAt)}</TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableEmpty colSpan={4}>Aucun compte ne correspond.</TableEmpty>
                  )}
                </TableBody>
              </Table>
              {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} /> : null}
            </>
          )}
        </CardContent>
      </Card>
      <CreateUserDialog open={createOpen} onOpenChange={setCreateOpen} />
      {selected ? <UserDialog userId={selected} onClose={() => setSelected(null)} /> : null}
    </>
  );
}
