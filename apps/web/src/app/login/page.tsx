'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { LoginResponseDto } from '@wcp/types';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Input } from '@wcp/ui/input';
import { Loader2, LogIn } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { Logo } from '@/components/app-shell';
import { ErrorAlert, Field } from '@/components/common';
import { api, ApiError } from '@/lib/api';
import { ME_QUERY_KEY } from '@/lib/auth';

export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  // Déjà connecté : aller directement au tableau de bord.
  useEffect(() => {
    api('/auth/me')
      .then(() => router.replace('/'))
      .catch(() => undefined);
  }, [router]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await api<LoginResponseDto>('/auth/login', {
        method: 'POST',
        body: { username, password, client: 'web' },
      });
      queryClient.setQueryData(ME_QUERY_KEY, result.user);
      router.replace(result.user.mustChangePassword ? '/changer-mot-de-passe/' : '/');
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, String(e)));
      setPassword('');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex min-h-screen">
      <div className="hidden flex-1 flex-col justify-between bg-sidebar p-10 text-sidebar-foreground lg:flex">
        <Logo />
        <div className="max-w-md">
          <h2 className="text-3xl font-bold leading-tight">Gestion des compétitions de Wushu, Taolu et Sanda.</h2>
          <p className="mt-4 text-sidebar-muted">
            Inscriptions, pesées, arbitrage, notation, chronométrage et affichage public sur le réseau local de la salle,
            sans aucune connexion Internet.
          </p>
        </div>
        <p className="text-xs text-sidebar-muted">Les données restent sur l&apos;ordinateur de l&apos;organisateur.</p>
      </div>
      <div className="flex flex-1 items-center justify-center p-6">
        <Card className="w-full max-w-sm">
          <CardHeader>
            <Logo className="mb-4 lg:hidden" />
            <CardTitle className="text-xl">Connexion</CardTitle>
            <CardDescription>Identifiez-vous avec le compte fourni par l&apos;organisateur.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
              <Field label="Identifiant" htmlFor="username" error={error?.fieldErrors.username}>
                <Input
                  id="username"
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                />
              </Field>
              <Field label="Mot de passe" htmlFor="password" error={error?.fieldErrors.password}>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </Field>
              {error && !error.issues?.length ? <ErrorAlert error={error} title="Connexion refusée" /> : null}
              <Button type="submit" size="lg" disabled={pending || !username || !password}>
                {pending ? <Loader2 className="animate-spin" /> : <LogIn />}
                Se connecter
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
