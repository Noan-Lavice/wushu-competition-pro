'use client';

import { useQuery } from '@tanstack/react-query';
import type { DashboardSummaryDto } from '@wcp/types';
import { Badge } from '@wcp/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Activity, CheckCircle2, Circle, Database, Lock, ShieldAlert, Smartphone, Trophy, Users } from 'lucide-react';
import Link from 'next/link';
import { ErrorAlert, LoadingBlock, PageHeader, StatCard } from '@/components/common';
import { api } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { formatRelative } from '@/lib/format';

const ROADMAP = [
  { phase: 1, label: 'Architecture, comptes, rôles et permissions', done: true },
  { phase: 2, label: 'Compétitions, clubs, athlètes, catégories, inscriptions, pesées, import', done: true },
  { phase: 3, label: 'Module Sanda : combats, chronomètre serveur, événements, résultats', done: false },
  { phase: 4, label: 'Module Taolu : jurys, notes, déductions, calculs, classements', done: false },
  { phase: 5, label: 'Application mobile Android et iOS, appairage QR, hors connexion', done: false },
  { phase: 6, label: 'Multi-aires et écrans publics temps réel', done: false },
  { phase: 7, label: 'Installateur Windows, sauvegardes, restauration, documentation', done: false },
];

export default function DashboardPage() {
  const { data: me } = useMe();
  const { data, error, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api<DashboardSummaryDto>('/dashboard/summary'),
    refetchInterval: 15_000,
  });

  return (
    <>
      <PageHeader
        title={`Bonjour ${me?.displayName ?? ''}`}
        description="Vue d'ensemble du serveur de compétition."
      />
      <ErrorAlert error={error} />
      {isLoading || !data ? (
        <LoadingBlock />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Base de données"
              value={data.database.connected ? 'En ligne' : 'Hors ligne'}
              detail={data.database.latencyMs !== null ? `Latence ${data.database.latencyMs} ms` : undefined}
              icon={<Database />}
              tone={data.database.connected ? 'success' : 'danger'}
            />
            {data.users ? (
              <StatCard
                label="Comptes actifs"
                value={data.users.active}
                detail={`${data.users.total} au total${data.users.locked ? ` · ${data.users.locked} verrouillé(s)` : ''}`}
                icon={data.users.locked ? <Lock /> : <Users />}
                tone={data.users.locked ? 'warning' : 'default'}
              />
            ) : null}
            {data.activeSessions !== null ? (
              <StatCard label="Sessions ouvertes" value={data.activeSessions} icon={<Activity />} />
            ) : null}
            {data.loginFailuresLast24h !== null ? (
              <StatCard
                label="Échecs de connexion (24 h)"
                value={data.loginFailuresLast24h}
                icon={<ShieldAlert />}
                tone={data.loginFailuresLast24h > 10 ? 'warning' : 'default'}
              />
            ) : null}
            {data.devices ? (
              <StatCard
                label="Appareils autorisés"
                value={data.devices.authorized}
                detail={`${data.devices.pending} en attente · ${data.devices.revoked} révoqué(s)`}
                icon={<Smartphone />}
              />
            ) : null}
            {data.competitions ? (
              <StatCard
                label="Compétitions"
                value={data.competitions.total}
                detail={<Link className="underline-offset-4 hover:underline" href="/competitions/">Voir les compétitions</Link>}
                icon={<Trophy />}
              />
            ) : null}
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader>
                <CardTitle>Dernières actions</CardTitle>
                <CardDescription>Extraites du journal d&apos;audit (non modifiable).</CardDescription>
              </CardHeader>
              <CardContent>
                {data.recentActions ? (
                  data.recentActions.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Aucune action enregistrée.</p>
                  ) : (
                    <ul className="divide-y">
                      {data.recentActions.map((action) => (
                        <li key={action.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                          <div className="min-w-0">
                            <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{action.action}</code>
                            <span className="ml-2 text-muted-foreground">
                              {action.actor ? `par ${action.actor.displayName}` : 'système'}
                            </span>
                          </div>
                          <span className="shrink-0 text-xs text-muted-foreground">{formatRelative(action.at)}</span>
                        </li>
                      ))}
                    </ul>
                  )
                ) : (
                  <p className="text-sm text-muted-foreground">Le journal n&apos;est pas accessible avec vos rôles.</p>
                )}
                {data.recentActions ? (
                  <Link href="/journal" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
                    Ouvrir le journal complet
                  </Link>
                ) : null}
              </CardContent>
            </Card>

            <div className="flex flex-col gap-6">
              <Card>
                <CardHeader>
                  <CardTitle>Mes rôles</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  {me?.grants.length ? (
                    me.grants.map((grant) => (
                      <div key={grant.id} className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium">{grant.roleLabel}</span>
                        <Badge variant="secondary">
                          {grant.scope === 'GLOBAL'
                            ? 'Global'
                            : grant.scope === 'COMPETITION'
                              ? grant.competitionName
                              : `${grant.competitionName} · ${grant.arenaName}`}
                        </Badge>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Aucun rôle attribué. Demandez à l&apos;organisateur de vous affecter.
                    </p>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Avancement du logiciel</CardTitle>
                  <CardDescription>Développement par phases validées.</CardDescription>
                </CardHeader>
                <CardContent>
                  <ol className="flex flex-col gap-2 text-sm">
                    {ROADMAP.map((step) => (
                      <li key={step.phase} className="flex gap-2">
                        {step.done ? (
                          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                        ) : (
                          <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                        )}
                        <span className={step.done ? '' : 'text-muted-foreground'}>
                          <strong>Phase {step.phase}.</strong> {step.label}
                        </span>
                      </li>
                    ))}
                  </ol>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
