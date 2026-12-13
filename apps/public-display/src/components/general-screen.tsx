'use client';

import type { DisplayConfig, DisplayGeneralPage, GeneralDisplayArenaDto, GeneralDisplayDto } from '@wcp/types';
import { useEffect, useState } from 'react';
import { clockText } from '@/lib/clock';
import { useServerNow } from '@/lib/display';

const TITLES: Record<DisplayGeneralPage, string> = {
  ARENAS: 'Sur les aires',
  RESULTS: 'Derniers résultats',
  PODIUMS: 'Podiums',
  MEDALS: 'Médailles par club',
};

const MEDAL_COLORS = ['bg-amber-400 text-black', 'bg-zinc-300 text-black', 'bg-orange-700 text-white'];

/** État de l'élément en cours ; pour un combat, l'étape du chronomètre et le temps restant. */
function CurrentHeader({ current, offsetMs }: { current: NonNullable<GeneralDisplayArenaDto['current']>; offsetMs: number }) {
  const now = useServerNow(offsetMs, 250);
  const text = current.clock ? clockText(current.clock, now) : null;
  return (
    <div className="flex items-center justify-between gap-2 text-[1.4vw] text-amber-300">
      <span>{text ? `${current.status} · ${text.label}` : current.status}</span>
      {text ? <span className="rounded bg-black/40 px-2 font-mono tabular-nums">{text.time}</span> : null}
    </div>
  );
}

function Arenas({ data, offsetMs }: { data: GeneralDisplayDto; offsetMs: number }) {
  if (data.arenas.length === 0) return <Empty text="Aucune aire en service." />;
  return (
    <div className="grid flex-1 gap-4" style={{ gridTemplateColumns: `repeat(${Math.min(3, data.arenas.length)}, minmax(0, 1fr))` }} data-testid="general-arenas">
      {data.arenas.map((arena) => (
        <div key={arena.id} className="flex flex-col gap-3 rounded-2xl bg-white/5 p-5">
          <div className="flex items-baseline justify-between text-white">
            <span className="text-[2.2vw] font-bold">{arena.name}</span>
            {arena.status === 'PAUSED' ? <span className="text-[1.4vw] text-amber-300">En pause</span> : null}
          </div>
          {arena.current ? (
            <div className="rounded-xl bg-white/10 p-4">
              <CurrentHeader current={arena.current} offsetMs={offsetMs} />
              <div className="text-[1.8vw] font-semibold text-white">
                {arena.current.label} <span className="font-normal text-white/60">· {arena.current.categoryCode}</span>
              </div>
              <div className="text-[1.8vw] text-white/90">{arena.current.athletes}</div>
            </div>
          ) : (
            <div className="text-[1.6vw] text-white/60">Rien en cours.</div>
          )}
          <ol className="flex flex-col gap-1 text-[1.4vw] text-white/80">
            {arena.next.map((n, i) => (
              <li key={`${n.label}-${i}`} className="truncate">
                <b className="text-white">{n.label}</b> · {n.athletes} <span className="text-white/50">· {n.categoryCode}</span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

function Results({ data }: { data: GeneralDisplayDto }) {
  if (data.results.length === 0) return <Empty text="Pas encore de résultat." />;
  return (
    <ol className="flex flex-1 flex-col gap-2" data-testid="general-results">
      {data.results.map((r, i) => (
        <li key={`${r.label}-${r.at}-${i}`} className="flex items-center gap-4 rounded-xl bg-white/5 px-6 py-3 text-[1.9vw] text-white">
          <span className="flex w-[18vw] shrink-0 flex-col leading-tight">
            <span className="font-semibold">{r.label}</span>
            <span className="truncate text-[1.4vw] text-white/60">{r.categoryCode}</span>
          </span>
          <span className="min-w-0 flex-1 truncate">{r.text}</span>
        </li>
      ))}
    </ol>
  );
}

function Podiums({ data }: { data: GeneralDisplayDto }) {
  if (data.podiums.length === 0) return <Empty text="Aucun classement publié pour l’instant." />;
  return (
    <div className="grid flex-1 auto-rows-min grid-cols-3 gap-4" data-testid="general-podiums">
      {data.podiums.slice(0, 9).map((c) => (
        <div key={c.categoryCode} className="rounded-2xl bg-white/5 p-4">
          <div className="mb-2 truncate text-[1.5vw] font-semibold text-white">{c.categoryName}</div>
          <ol className="flex flex-col gap-1">
            {c.rows.map((r, i) => (
              <li key={`${r.name}-${i}`} className="flex items-center gap-3 text-[1.4vw] text-white/90">
                <span className={`keep-colors inline-flex size-[2vw] items-center justify-center rounded-full font-bold ${MEDAL_COLORS[r.rank - 1] ?? 'bg-white/20'}`}>{r.rank}</span>
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                {r.club ? <span className="truncate text-white/50">{r.club}</span> : null}
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

function Medals({ data }: { data: GeneralDisplayDto }) {
  if (data.medals.length === 0) return <Empty text="Aucune médaille attribuée pour l’instant." />;
  return (
    <table className="w-full text-[1.9vw] text-white" data-testid="general-medals">
      <thead className="text-white/60">
        <tr>
          <th className="w-[6vw] text-left font-normal">Rang</th>
          <th className="text-left font-normal">Club</th>
          <th className="w-[8vw] font-normal">Or</th>
          <th className="w-[8vw] font-normal">Argent</th>
          <th className="w-[8vw] font-normal">Bronze</th>
          <th className="w-[8vw] font-normal">Total</th>
        </tr>
      </thead>
      <tbody>
        {data.medals.slice(0, 12).map((m) => (
          <tr key={m.label} className="border-t border-white/10">
            <td className="py-1 font-bold tabular-nums">{m.rank}</td>
            <td className="truncate py-1">{m.label}</td>
            <td className="text-center tabular-nums">{m.gold}</td>
            <td className="text-center tabular-nums">{m.silver}</td>
            <td className="text-center tabular-nums">{m.bronze}</td>
            <td className="text-center font-bold tabular-nums">{m.total}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="flex flex-1 items-center justify-center text-[2.6vw] text-white/60">{text}</div>;
}

/** Écran général : les pages choisies défilent tour à tour. */
export function GeneralScreen({ data, config, offsetMs }: { data: GeneralDisplayDto; config: DisplayConfig; offsetMs: number }) {
  const pages = config.generalPages.length ? config.generalPages : (['ARENAS'] as DisplayGeneralPage[]);
  const [index, setIndex] = useState(0);
  const key = pages.join(',');
  useEffect(() => {
    setIndex(0);
    if (pages.length < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % pages.length), Math.max(5, config.rotateSeconds) * 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dépend de la liste des pages
  }, [key, config.rotateSeconds]);
  const page = pages[index % pages.length]!;
  return (
    <div className="flex flex-1 flex-col gap-4" data-testid="general-screen" data-page={page}>
      <div className="flex items-baseline justify-between">
        <h2 className="text-[2.8vw] font-bold text-white">{TITLES[page]}</h2>
        {pages.length > 1 ? (
          <div className="flex gap-2" aria-hidden>
            {pages.map((p, i) => (
              <span key={p} className={`size-[1vw] rounded-full ${i === index % pages.length ? 'bg-white' : 'bg-white/30'}`} />
            ))}
          </div>
        ) : null}
      </div>
      {page === 'ARENAS' ? <Arenas data={data} offsetMs={offsetMs} /> : null}
      {page === 'RESULTS' ? <Results data={data} /> : null}
      {page === 'PODIUMS' ? <Podiums data={data} /> : null}
      {page === 'MEDALS' ? <Medals data={data} /> : null}
    </div>
  );
}
