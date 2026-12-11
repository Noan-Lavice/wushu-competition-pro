'use client';

import { useQuery } from '@tanstack/react-query';
import type { AuditLogDto, LoginEventDto, Paginated } from '@wcp/types';
import { Badge } from '@wcp/ui/badge';
import { Card, CardContent } from '@wcp/ui/card';
import { Input } from '@wcp/ui/input';
import { Select } from '@wcp/ui/select';
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@wcp/ui/table';
import { Tabs } from '@wcp/ui/tabs';
import { Fragment, useState } from 'react';
import { ErrorAlert, LoadingBlock, PageHeader, Pagination } from '@/components/common';
import { api } from '@/lib/api';
import { describeUserAgent, formatDateTime } from '@/lib/format';

const LOGIN_REASONS: Record<string, string> = {
  BAD_PASSWORD: 'Mot de passe incorrect',
  BAD_PASSWORD_LOCKED: 'Mot de passe incorrect, compte verrouillé',
  UNKNOWN_USER: 'Identifiant inconnu',
  LOCKED: 'Compte verrouillé',
  INACTIVE: 'Compte désactivé',
};

function AuditTab() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const { data, error, isLoading } = useQuery({
    queryKey: ['audit', { page, action }],
    queryFn: () => api<Paginated<AuditLogDto>>('/audit-logs', { query: { page, pageSize: 30, action } }),
    placeholderData: (previous) => previous,
  });

  return (
    <>
      <div className="mb-4 flex gap-2">
        <Input
          className="max-w-sm"
          placeholder="Filtrer par action (ex. user., auth., device.)"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
        />
      </div>
      <ErrorAlert error={error} />
      {isLoading ? (
        <LoadingBlock />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Auteur</TableHead>
                <TableHead>Élément</TableHead>
                <TableHead>Adresse IP</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.items.length ? (
                data.items.map((log) => (
                  <Fragment key={log.id}>
                    <TableRow className="cursor-pointer" onClick={() => setExpanded(expanded === log.id ? null : log.id)}>
                      <TableCell className="whitespace-nowrap text-xs">{formatDateTime(log.at)}</TableCell>
                      <TableCell>
                        <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{log.action}</code>
                      </TableCell>
                      <TableCell className="text-sm">{log.actor ? log.actor.displayName : <span className="text-muted-foreground">Système</span>}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {log.entityType ? `${log.entityType} ${log.entityId?.slice(0, 8) ?? ''}` : '—'}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{log.ip ?? '—'}</TableCell>
                    </TableRow>
                    {expanded === log.id ? (
                      <TableRow>
                        <TableCell colSpan={5} className="bg-muted/40">
                          <div className="grid gap-3 text-xs md:grid-cols-3">
                            {(['before', 'after', 'metadata'] as const).map((key) => (
                              <div key={key}>
                                <div className="mb-1 font-semibold">{key === 'before' ? 'Avant' : key === 'after' ? 'Après' : 'Détails'}</div>
                                <pre className="max-h-48 overflow-auto rounded bg-background p-2">
                                  {log[key] ? JSON.stringify(log[key], null, 2) : '—'}
                                </pre>
                              </div>
                            ))}
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                ))
              ) : (
                <TableEmpty colSpan={5}>Aucune action.</TableEmpty>
              )}
            </TableBody>
          </Table>
          {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} /> : null}
        </>
      )}
    </>
  );
}

function LoginTab() {
  const [page, setPage] = useState(1);
  const [username, setUsername] = useState('');
  const [success, setSuccess] = useState<'' | 'true' | 'false'>('');
  const { data, error, isLoading } = useQuery({
    queryKey: ['login-events', { page, username, success }],
    queryFn: () => api<Paginated<LoginEventDto>>('/login-events', { query: { page, pageSize: 30, username, success } }),
    placeholderData: (previous) => previous,
  });

  return (
    <>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Input className="max-w-sm" placeholder="Identifiant" value={username} onChange={(e) => { setUsername(e.target.value); setPage(1); }} />
        <Select className="sm:w-48" value={success} onChange={(e) => setSuccess(e.target.value as typeof success)} aria-label="Résultat">
          <option value="">Toutes</option>
          <option value="true">Réussies</option>
          <option value="false">Échouées</option>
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
                <TableHead>Date</TableHead>
                <TableHead>Identifiant</TableHead>
                <TableHead>Résultat</TableHead>
                <TableHead>Appareil</TableHead>
                <TableHead>Adresse IP</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.items.length ? (
                data.items.map((event) => (
                  <TableRow key={event.id}>
                    <TableCell className="whitespace-nowrap text-xs">{formatDateTime(event.at)}</TableCell>
                    <TableCell className="font-medium">{event.username}</TableCell>
                    <TableCell>
                      {event.success ? (
                        <Badge variant="success">Réussie</Badge>
                      ) : (
                        <Badge variant="destructive">{LOGIN_REASONS[event.reason ?? ''] ?? 'Échec'}</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{describeUserAgent(event.userAgent)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{event.ip ?? '—'}</TableCell>
                  </TableRow>
                ))
              ) : (
                <TableEmpty colSpan={5}>Aucune connexion.</TableEmpty>
              )}
            </TableBody>
          </Table>
          {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} /> : null}
        </>
      )}
    </>
  );
}

export default function JournalPage() {
  const [tab, setTab] = useState<'audit' | 'logins'>('audit');
  return (
    <>
      <PageHeader
        title="Journaux"
        description="Journal des actions (non modifiable, protégé par la base de données) et journal des connexions."
      />
      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'audit', label: 'Actions' },
          { value: 'logins', label: 'Connexions' },
        ]}
      />
      <Card>
        <CardContent className="pt-5">{tab === 'audit' ? <AuditTab /> : <LoginTab />}</CardContent>
      </Card>
    </>
  );
}
