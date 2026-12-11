'use client';

import type { ReactNode } from 'react';
import { AuthGate } from '@/components/auth-gate';

/**
 * Écrans plein écran des officiels (pupitre de juge) : authentifiés, sans menu,
 * pensés pour une tablette ou un téléphone tenu en main.
 */
export default function FullScreenLayout({ children }: { children: ReactNode }) {
  return <AuthGate>{() => <div className="min-h-dvh bg-background">{children}</div>}</AuthGate>;
}
