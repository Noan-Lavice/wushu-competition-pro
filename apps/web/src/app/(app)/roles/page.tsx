'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, ROLE_SCOPE_LABELS, type RoleScope } from '@wcp/shared';
import type { PermissionDto, RoleDto } from '@wcp/types';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Checkbox } from '@wcp/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@wcp/ui/dialog';
import { Input } from '@wcp/ui/input';
import { createRoleSchema } from '@wcp/validation';
import { Check, Lock, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, Fragment, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorAlert, Field, LoadingBlock, PageHeader } from '@/components/common';
import { api, ApiError } from '@/lib/api';
import { usePermissions } from '@/lib/auth';

const MODULE_LABELS: Record<string, string> = {
  system: 'Système',
  users: 'Comptes et sécurité',
  devices: 'Appareils',
  competitions: 'Compétitions',
  athletes: 'Athlètes et clubs',
  registrations: 'Inscriptions, catégories, pesées',
  arenas: 'Aires et tableaux',
  sanda: 'Sanda',
  taolu: 'Taolu',
  results: 'Résultats',
  rules: 'Règlements',
  display: 'Affichage public',
  data: 'Sauvegardes et données',
};

function groupByModule(permissions: PermissionDto[]) {
  const groups = new Map<string, PermissionDto[]>();
  for (const p of permissions) groups.set(p.module, [...(groups.get(p.module) ?? []), p]);
  return [...groups.entries()];
}

function CreateRoleDialog({
  permissions,
  open,
  onOpenChange,
}: {
  permissions: PermissionDto[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [label, setLabel] = useState('');
  const [description, setDescription] = useState('');
  const [scopes, setScopes] = useState<RoleScope[]>(['COMPETITION']);
  const [selected, setSelected] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mutation = useMutation({
    mutationFn: (body: unknown) => api<RoleDto>('/roles', { method: 'POST', body }),
    onSuccess: (role) => {
      toast.success(`Rôle « ${role.label} » créé`);
      void queryClient.invalidateQueries({ queryKey: ['roles'] });
      onOpenChange(false);
      setCode('');
      setLabel('');
      setDescription('');
      setSelected([]);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.issues?.length) setErrors(e.fieldErrors);
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = { code, label, description, allowedScopes: scopes, permissions: selected };
    const parsed = createRoleSchema.safeParse(body);
    setErrors(parsed.success ? {} : Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
    if (parsed.success) mutation.mutate(body);
  };

  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Nouveau rôle personnalisé</DialogTitle>
          <DialogDescription>
            Pour un besoin particulier (ex. chronométreur). Vous ne pouvez inclure une permission sensible que si vous la
            détenez vous-même.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Code" htmlFor="role-code" error={errors.code} hint="Ex. CHRONOMETREUR">
              <Input id="role-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            </Field>
            <Field label="Libellé" htmlFor="role-label" error={errors.label}>
              <Input id="role-label" value={label} onChange={(e) => setLabel(e.target.value)} />
            </Field>
          </div>
          <Field label="Description" htmlFor="role-description" error={errors.description}>
            <Input id="role-description" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Périmètres d&apos;attribution</span>
            <div className="flex gap-4">
              {(['GLOBAL', 'COMPETITION', 'ARENA'] as RoleScope[]).map((scope) => (
                <label key={scope} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={scopes.includes(scope)} onChange={() => setScopes(toggle(scopes, scope))} />
                  {ROLE_SCOPE_LABELS[scope]}
                </label>
              ))}
            </div>
            {errors.allowedScopes ? <p className="text-xs text-destructive">{errors.allowedScopes}</p> : null}
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Permissions ({selected.length})</span>
            {errors.permissions ? <p className="text-xs text-destructive">{errors.permissions}</p> : null}
            <div className="grid max-h-80 gap-4 overflow-y-auto rounded-md border p-3 sm:grid-cols-2">
              {groupByModule(permissions).map(([module, items]) => (
                <div key={module} className="flex flex-col gap-1.5">
                  <div className="text-xs font-semibold uppercase text-muted-foreground">{MODULE_LABELS[module] ?? module}</div>
                  {items
                    .filter((p) => p.code !== PERMISSIONS.SYSTEM_ADMIN)
                    .map((p) => (
                      <label key={p.code} className="flex items-start gap-2 text-sm" title={p.description}>
                        <Checkbox className="mt-0.5" checked={selected.includes(p.code)} onChange={() => setSelected(toggle(selected, p.code))} />
                        <span>
                          {p.label}
                          {p.sensitive ? <Lock className="ml-1 inline size-3 text-warning-foreground" /> : null}
                        </span>
                      </label>
                    ))}
                </div>
              ))}
            </div>
          </div>
          {mutation.error && !(mutation.error instanceof ApiError && mutation.error.issues?.length) ? (
            <ErrorAlert error={mutation.error} />
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Créer le rôle
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function RolesPage() {
  const { can } = usePermissions();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [toDelete, setToDelete] = useState<RoleDto | null>(null);
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<RoleDto[]>('/roles') });
  const permissions = useQuery({ queryKey: ['permissions'], queryFn: () => api<PermissionDto[]>('/permissions') });
  const grouped = useMemo(() => groupByModule(permissions.data ?? []), [permissions.data]);

  const has = (role: RoleDto, code: string) =>
    role.permissions.includes(code) || role.permissions.includes(PERMISSIONS.SYSTEM_ADMIN);

  return (
    <>
      <PageHeader
        title="Rôles et permissions"
        description="Chaque rôle donne un ensemble précis de permissions, attribué globalement, pour une compétition ou pour une aire."
        actions={
          can(PERMISSIONS.ROLES_MANAGE) ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus /> Rôle personnalisé
            </Button>
          ) : null
        }
      />
      <ErrorAlert error={roles.error ?? permissions.error} />
      {roles.isLoading || permissions.isLoading || !roles.data ? (
        <LoadingBlock />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {roles.data.map((role) => (
              <Card key={role.id}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle>{role.label}</CardTitle>
                    {role.isSystem ? <Badge variant="outline">Système</Badge> : <Badge>Personnalisé</Badge>}
                  </div>
                  <CardDescription>{role.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <code>{role.code}</code>
                  <span>·</span>
                  <span>{role.allowedScopes.map((s) => ROLE_SCOPE_LABELS[s]).join(', ')}</span>
                  <span>·</span>
                  <span>{role.permissions.includes(PERMISSIONS.SYSTEM_ADMIN) ? 'toutes les permissions' : `${role.permissions.length} permissions`}</span>
                  <span>·</span>
                  <span>{role.assignmentCount} attribution(s)</span>
                  {!role.isSystem && can(PERMISSIONS.ROLES_MANAGE) ? (
                    <Button size="icon" variant="ghost" className="ml-auto" aria-label="Supprimer" onClick={() => setToDelete(role)}>
                      <Trash2 className="text-destructive" />
                    </Button>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Matrice des permissions</CardTitle>
              <CardDescription>
                <Lock className="inline size-3" /> = permission sensible (données personnelles, validation, administration).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="sticky left-0 z-10 bg-card p-2 text-left font-semibold">Permission</th>
                      {roles.data.map((role) => (
                        <th key={role.id} className="p-1 align-bottom">
                          <div className="mx-auto w-6 whitespace-nowrap [writing-mode:vertical-rl] rotate-180 text-left font-semibold">
                            {role.label}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {grouped.map(([module, items]) => (
                      <Fragment key={module}>
                        <tr>
                          <td colSpan={roles.data.length + 1} className="bg-muted px-2 py-1.5 font-semibold uppercase tracking-wide text-muted-foreground">
                            {MODULE_LABELS[module] ?? module}
                          </td>
                        </tr>
                        {items.map((p) => (
                          <tr key={p.code} className="border-b hover:bg-muted/40">
                            <td className="sticky left-0 bg-card p-2" title={p.description}>
                              {p.label} {p.sensitive ? <Lock className="inline size-3 text-warning-foreground" /> : null}
                              <div className="font-mono text-[10px] text-muted-foreground">{p.code}</div>
                            </td>
                            {roles.data.map((role) => (
                              <td key={role.id} className="p-1 text-center">
                                {has(role, p.code) ? <Check className="mx-auto size-4 text-success" aria-label="oui" /> : null}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
      {permissions.data ? (
        <CreateRoleDialog permissions={permissions.data} open={createOpen} onOpenChange={setCreateOpen} />
      ) : null}
      {toDelete ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setToDelete(null)}
          title="Supprimer ce rôle ?"
          description={`Le rôle « ${toDelete.label} » sera supprimé. Il ne doit plus être attribué.`}
          confirmLabel="Supprimer"
          destructive
          onConfirm={async () => {
            await api(`/roles/${toDelete.id}`, { method: 'DELETE' });
            toast.success('Rôle supprimé');
            await queryClient.invalidateQueries({ queryKey: ['roles'] });
          }}
        />
      ) : null}
    </>
  );
}
