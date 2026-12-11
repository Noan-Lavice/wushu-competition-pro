'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { Logo } from '@/components/app-shell';
import { ChangePasswordForm } from '@/components/change-password-form';
import { LoadingBlock } from '@/components/common';
import { ME_QUERY_KEY, useLogout, useMe } from '@/lib/auth';

/** Changement obligatoire du mot de passe provisoire (première connexion). */
export default function ForcedPasswordChangePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const logout = useLogout();
  const { data: user, error, isLoading } = useMe();

  useEffect(() => {
    if (error?.status === 401) router.replace('/login/');
  }, [error, router]);

  if (isLoading || !user) return <LoadingBlock />;

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <Logo className="mb-4" />
          <CardTitle className="text-xl">Choisissez votre mot de passe</CardTitle>
          <CardDescription>
            Bonjour {user.displayName}. Votre mot de passe actuel est provisoire : remplacez-le avant de continuer.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ChangePasswordForm
            onDone={async () => {
              toast.success('Mot de passe modifié');
              await queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
              router.replace('/');
            }}
          />
          <Button variant="ghost" onClick={() => void logout()}>
            Se déconnecter
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
