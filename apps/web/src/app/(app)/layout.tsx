'use client';

import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { AuthGate } from '@/components/auth-gate';

/** Zone authentifiée avec menu de navigation. */
export default function AuthenticatedLayout({ children }: { children: ReactNode }) {
  return <AuthGate>{(user) => <AppShell user={user}>{children}</AppShell>}</AuthGate>;
}
