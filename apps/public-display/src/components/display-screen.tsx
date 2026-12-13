'use client';

import { useEffect, useState } from 'react';
import { type DisplayState, useDisplay, useServerNow } from '@/lib/display';
import { GeneralScreen } from './general-screen';
import { SandaScreen } from './sanda-screen';
import { TaoluScreen } from './taolu-screen';

const hour = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

function Message({ title, text }: { title: string; text: string }) {
  return (
    <main className="flex h-full flex-col items-center justify-center gap-4 bg-[#0b1020] p-10 text-center text-white" data-testid="display-message">
      <h1 className="text-[3vw] font-bold">{title}</h1>
      <p className="max-w-[70vw] text-[1.8vw] text-white/70">{text}</p>
    </main>
  );
}

function FullscreenButton() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  if (full) return null;
  return (
    <button
      type="button"
      className="rounded-lg border border-white/30 px-3 py-1 text-[1vw] text-white/70 hover:bg-white/10"
      onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}
    >
      Plein écran
    </button>
  );
}

function Header({ state }: { state: Extract<DisplayState, { status: 'ready' }> }) {
  const now = useServerNow(state.offsetMs, 1000);
  const { view } = state;
  return (
    <header className="flex items-center justify-between gap-6 text-white">
      <div className="min-w-0">
        <div className="truncate text-[1.6vw] text-white/60">
          {view.competition.name}
          {view.competition.city ? ` · ${view.competition.city}` : ''}
        </div>
        <div className="truncate text-[2.4vw] font-bold" data-testid="display-title">
          {view.arena ? view.arena.name : view.display.name}
          {view.arena?.status === 'PAUSED' ? <span className="ml-4 text-[1.6vw] text-amber-300">Aire en pause</span> : null}
        </div>
      </div>
      <div className="flex items-center gap-4">
        <FullscreenButton />
        <span
          className={`inline-block size-[1vw] rounded-full ${state.connected && !state.error ? 'bg-emerald-400' : 'bg-red-500'}`}
          title={state.connected ? 'Connecté au serveur' : 'Connexion au serveur perdue'}
          data-testid="display-connection"
          data-connected={state.connected ? 'true' : 'false'}
        />
        <span className="font-mono text-[2.4vw] tabular-nums">{hour.format(new Date(now))}</span>
      </div>
    </header>
  );
}

/** Écran public : choisit la présentation selon le contenu de l'écran. */
export function DisplayScreen() {
  const state = useDisplay();
  if (state.status === 'no-token') {
    return <Message title="Écran public" text="Ouvrez le lien de cet écran (menu « Écrans publics » de l’interface d’organisation)." />;
  }
  if (state.status === 'revoked') return <Message title="Écran déconnecté" text={state.message} />;
  if (state.status === 'paused') return <Message title="Écran en pause" text={state.message} />;
  if (state.status === 'loading') return <Message title="Écran public" text="Connexion au serveur…" />;

  const { view } = state;
  const theme = view.display.config.theme === 'LIGHT' ? 'theme-light' : '';
  return (
    <main className={`flex h-full flex-col gap-[1.5vw] bg-[#0b1020] p-[2vw] ${theme}`} data-testid="display-screen" data-mode={view.display.mode}>
      <Header state={state} />
      {!state.connected ? (
        <div className="rounded-lg bg-red-600/80 px-4 py-1 text-center text-[1.4vw] text-white" data-testid="display-offline">
          Connexion au serveur perdue : affichage du {new Date(state.updatedAt).toLocaleTimeString('fr-FR')} — reconnexion en cours…
        </div>
      ) : null}
      {view.display.mode === 'SANDA' ? (
        view.sanda ? <SandaScreen data={view.sanda} offsetMs={state.offsetMs} /> : <Message title="Aire non définie" text="Choisissez l’aire de cet écran dans l’interface d’organisation." />
      ) : null}
      {view.display.mode === 'TAOLU' ? (
        view.taolu ? <TaoluScreen data={view.taolu} /> : <Message title="Aire non définie" text="Choisissez l’aire de cet écran dans l’interface d’organisation." />
      ) : null}
      {view.display.mode === 'GENERAL' && view.general ? <GeneralScreen data={view.general} config={view.display.config} offsetMs={state.offsetMs} /> : null}
    </main>
  );
}
