'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SessionDto } from '@wcp/types';
import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { toast } from 'sonner';
import { ChangePasswordForm } from '@/components/change-password-form';
import { ErrorAlert, LoadingBlock, PageHeader } from '@/components/common';
import { api, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { describeUserAgent, formatDateTime, formatRelative } from '@/lib/format';

export default function AccountPage() {
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const sessions = useQuery({ queryKey: ['my-sessions'], queryFn: () => api<SessionDto[]>('/auth/sessions') });

  const revoke = async (id: string) => {
    try {
      await api(`/auth/sessions/${id}`, { method: 'DELETE' });
      toast.success('Session fermée');
      await queryClient.invalidateQueries({ queryKey: ['my-sessions'] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <>
      <PageHeader title="Mon compte" description={me ? `${me.displayName} (@${me.username})` : undefined} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Changer mon mot de passe</CardTitle>
            <CardDescription>Vos autres sessions seront fermées automatiquement.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChangePasswordForm
              onDone={() => {
                toast.success('Mot de passe modifié');
                void queryClient.invalidateQueries({ queryKey: ['my-sessions'] });
              }}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Mes sessions ouvertes</CardTitle>
            <CardDescription>
              Fermez une session si vous ne reconnaissez pas l&apos;appareil. Connexion précédente :{' '}
              {formatDateTime(me?.lastLoginAt)}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ErrorAlert error={sessions.error} />
            {sessions.isLoading ? (
              <LoadingBlock />
            ) : (
              <ul className="divide-y">
                {sessions.data?.map((session) => (
                  <li key={session.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <div className="font-medium">
                        {describeUserAgent(session.userAgent)}{' '}
                        {session.current ? <Badge variant="success">Cette session</Badge> : null}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {session.ip ?? 'IP inconnue'} · ouverte le {formatDateTime(session.createdAt)} · active{' '}
                        {formatRelative(session.lastSeenAt)}
                      </div>
                    </div>
                    {!session.current ? (
                      <Button size="sm" variant="outline" onClick={() => void revoke(session.id)}>
                        Fermer
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
