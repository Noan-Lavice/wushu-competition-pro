'use client';

import { Badge } from '@wcp/ui/badge';
import { Button } from '@wcp/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@wcp/ui/dropdown-menu';
import { cn } from '@wcp/ui/utils';
import {
  Archive,
  Award,
  BookOpen,
  Building2,
  ChevronDown,
  FileClock,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Network,
  ShieldCheck,
  Smartphone,
  Sun,
  Swords,
  Trophy,
  UserCog,
  Users,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import type { AuthUserDto } from '@wcp/types';
import { PERMISSIONS } from '@wcp/shared';
import { usePermissions, useLogout } from '@/lib/auth';
import { useBackupStatus } from '@/lib/backups';
import { type NavIcon, visibleNavigation } from '@/lib/navigation';
import { useRealtime } from '@/lib/realtime';

const ICONS: Record<NavIcon, LucideIcon> = {
  dashboard: LayoutDashboard,
  competitions: Trophy,
  athletes: Users,
  rules: BookOpen,
  sanda: Swords,
  taolu: Wind,
  arenas: Building2,
  results: Award,
  display: Monitor,
  users: UserCog,
  roles: ShieldCheck,
  audit: FileClock,
  devices: Smartphone,
  system: Network,
  backups: Archive,
};

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-sm font-black tracking-tighter text-primary-foreground">
        武
      </div>
      <div className="leading-tight">
        <div className="text-sm font-extrabold uppercase tracking-wide">Wushu</div>
        <div className="text-[11px] font-medium uppercase tracking-[0.18em] opacity-70">Competition Pro</div>
      </div>
    </div>
  );
}

function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains('dark')), []);
  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('wcp-theme', next ? 'dark' : 'light');
    setDark(next);
  };
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={dark ? 'Passer en mode clair' : 'Passer en mode sombre'}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}

function RealtimeIndicator() {
  const status = useRealtime();
  const offset = status.clockOffsetMs;
  return (
    <div
      className="hidden items-center gap-2 rounded-full border px-3 py-1 text-xs sm:flex"
      title={
        status.connected
          ? `Connexion temps réel active. Aller-retour : ${status.roundTripMs ?? '?'} ms. Décalage d'horloge : ${offset ?? '?'} ms.`
          : 'Connexion temps réel interrompue : reconnexion automatique en cours.'
      }
      data-testid="realtime-status"
    >
      <span className={cn('size-2 rounded-full', status.connected ? 'bg-success' : 'animate-pulse bg-destructive')} />
      {status.connected ? (
        <span>
          Temps réel{offset !== null ? <span className="text-muted-foreground"> · horloge {offset >= 0 ? '+' : ''}{offset} ms</span> : null}
        </span>
      ) : (
        <span>Reconnexion…</span>
      )}
    </div>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { canAnywhere } = usePermissions();
  const sections = visibleNavigation(canAnywhere);

  return (
    <nav className="flex h-full flex-col gap-6 overflow-y-auto bg-sidebar px-3 py-5 text-sidebar-foreground">
      <Logo className="px-2" />
      {sections.map((section) => (
        <div key={section.title} className="flex flex-col gap-1">
          <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-sidebar-muted">
            {section.title}
          </div>
          {section.items.map((item) => {
            const Icon = ICONS[item.icon];
            const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            if (item.plannedPhase) {
              return (
                <div
                  key={item.href}
                  className="flex cursor-not-allowed items-center gap-3 rounded-md px-2 py-2 text-sm text-sidebar-muted/70"
                  title={`Module prévu en phase ${item.plannedPhase}`}
                >
                  <Icon className="size-4" />
                  <span className="flex-1">{item.label}</span>
                  <span className="rounded bg-sidebar-active px-1.5 py-0.5 text-[10px] font-semibold">P{item.plannedPhase}</span>
                </div>
              );
            }
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className={cn(
                  'flex items-center gap-3 rounded-md px-2 py-2 text-sm font-medium transition-colors hover:bg-sidebar-active',
                  active && 'bg-sidebar-active text-white shadow-[inset_3px_0_0_var(--primary)]',
                )}
              >
                <Icon className="size-4" />
                {item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/**
 * Alerte de sauvegarde visible sur toutes les pages pour les responsables :
 * un échec ne doit pas passer inaperçu pendant une compétition.
 */
function BackupBanner() {
  const { canAnywhere } = usePermissions();
  const allowed = canAnywhere(PERMISSIONS.BACKUPS_MANAGE);
  const pathname = usePathname();
  const { data } = useBackupStatus(allowed);
  const errors = data?.alerts.filter((a) => a.level === 'error') ?? [];
  if (!allowed || errors.length === 0 || pathname.startsWith('/sauvegardes')) return null;
  return (
    <div className="border-b border-destructive/40 bg-destructive/10 px-4 py-2 text-sm text-destructive sm:px-6 print:hidden" role="alert" data-testid="backup-banner">
      <strong>Sauvegardes :</strong> {errors[0]?.message}{' '}
      <Link href="/sauvegardes" className="font-semibold underline">
        Voir les sauvegardes
      </Link>
    </div>
  );
}

export function AppShell({ user, children }: { user: AuthUserDto; children: ReactNode }) {
  const logout = useLogout();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mainRole = user.grants[0]?.roleLabel ?? 'Aucun rôle';

  return (
    <div className="flex min-h-screen">
      <aside className="fixed inset-y-0 left-0 hidden w-64 lg:block print:hidden">
        <Sidebar />
      </aside>
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72">
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64 print:pl-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur sm:px-6 print:hidden">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Menu">
            <Menu />
          </Button>
          <div className="flex-1" />
          <RealtimeIndicator />
          <ThemeToggle />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="gap-2 px-2" data-testid="user-menu">
                <div className="flex size-8 items-center justify-center rounded-full bg-secondary text-xs font-bold uppercase">
                  {user.displayName.slice(0, 2)}
                </div>
                <div className="hidden text-left leading-tight sm:block">
                  <div className="text-sm font-semibold">{user.displayName}</div>
                  <div className="text-xs text-muted-foreground">{mainRole}</div>
                </div>
                <ChevronDown className="text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>
                {user.displayName}
                <div className="text-xs font-normal text-muted-foreground">@{user.username}</div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/compte">
                  <KeyRound /> Mon compte et mes sessions
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void logout()} className="text-destructive focus:text-destructive">
                <LogOut /> Se déconnecter
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <BackupBanner />
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
        <footer className="border-t px-6 py-3 text-xs text-muted-foreground">
          Wushu Competition Pro · fonctionnement 100 % local{' '}
          {user.isSystemAdmin ? <Badge variant="outline" className="ml-2">Administrateur</Badge> : null}
        </footer>
      </div>
    </div>
  );
}
