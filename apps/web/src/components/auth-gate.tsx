'use client';

import type { AuthUserDto } from '@wcp/types';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { ErrorAlert, LoadingBlock } from '@/components/common';
import { useMe } from '@/lib/auth';
import { RealtimeProvider } from '@/lib/realtime';

/**
 * Zone authentifiée : redirige vers la connexion ou le changement de mot de
 * passe, puis ouvre la connexion temps réel partagée par les écrans.
 */
export function AuthGate({ children }: { children: (user: AuthUserDto) => ReactNode }) {
  const router = useRouter();
  const { data: user, error, isLoading } = useMe();

  useEffect(() => {
    if (error?.status === 401) router.replace('/login/');
    else if (user?.mustChangePassword) router.replace('/changer-mot-de-passe/');
  }, [error, user, router]);

  if (isLoading || error?.status === 401 || user?.mustChangePassword) {
    return <LoadingBlock label="Vérification de la session…" />;
  }
  if (error || !user) {
    return (
      <div className="mx-auto max-w-lg p-8">
        <ErrorAlert error={error} title="Impossible de joindre le serveur" />
      </div>
    );
  }
  return <RealtimeProvider>{children(user)}</RealtimeProvider>;
}
