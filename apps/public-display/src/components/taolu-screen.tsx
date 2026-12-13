'use client';

import type { PerformanceStatus, TaoluDisplayDto } from '@wcp/types';
import { frenchNumber } from '@/lib/display';

const STATUS: Partial<Record<PerformanceStatus, string>> = {
  SCHEDULED: 'À venir',
  CALLED: 'Appelé(e)',
  IN_PROGRESS: 'En piste',
  SCORING: 'Notation en cours',
  SCORED: 'Notes complètes',
  VALIDATED: 'Note validée',
  PUBLISHED: 'Note publiée',
  DID_NOT_START: 'Non partant(e)',
};

export function TaoluScreen({ data }: { data: TaoluDisplayDto }) {
  const p = data.performance;
  const rankingDecimals = data.ranking?.scoreDecimals ?? null;
  if (!p) return <div className="flex flex-1 items-center justify-center text-[3vw] text-white/70">Aucun passage programmé sur cette aire.</div>;
  const waitingText =
    p.status === 'IN_PROGRESS' || p.status === 'CALLED' || p.status === 'SCHEDULED' || p.status === 'DID_NOT_START'
      ? null
      : p.status === 'SCORING'
        ? 'Notation en cours…'
        : 'Note en attente de validation';
  return (
    <div className="grid flex-1 grid-cols-[2fr_1fr] gap-6" data-testid="taolu-screen">
      <div className="flex flex-col gap-4">
        <div className="text-[2vw] text-white/70">
          {p.categoryName}
          {p.event ? ` · ${p.event}` : ''}
          {p.weapon ? ` · ${p.weapon}` : ''}
          <span className="ml-4 text-white/50">
            Passage {p.order} / {p.totalInCategory}
          </span>
        </div>
        <div className="rounded-2xl bg-white/10 px-8 py-6">
          <div className="text-[1.6vw] font-semibold uppercase tracking-widest text-amber-300">{STATUS[p.status] ?? p.status}</div>
          <div className="truncate text-[4.6vw] font-black leading-tight text-white" data-testid="taolu-athlete">
            {p.athlete.name}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[1.8vw] text-white/80">
            {p.athlete.country ? <span className="rounded bg-white/20 px-2 font-mono font-bold">{p.athlete.country}</span> : null}
            {p.athlete.club ? <span>{p.athlete.club}</span> : null}
            {p.athlete.bib ? <span className="tabular-nums text-white/60">n° {p.athlete.bib}</span> : null}
          </div>
        </div>
        {p.scoresVisible ? (
          <div className="flex flex-1 flex-col gap-4" data-testid="taolu-scores">
            <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.max(1, p.panels.length)}, minmax(0, 1fr))` }}>
              {p.panels.map((panel) => (
                <div key={panel.code} className="rounded-xl bg-white/5 p-4">
                  <div className="text-[1.4vw] text-white/70">{panel.label}</div>
                  <div className="text-[3.4vw] font-black tabular-nums text-white">{frenchNumber(panel.score)}</div>
                  <div className="mt-1 flex flex-wrap gap-2 text-[1.3vw] tabular-nums">
                    {panel.judges.map((j) => (
                      <span key={j.seat} className={j.excluded ? 'text-white/40 line-through' : 'text-white/80'}>
                        {frenchNumber(j.score)}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {p.deductions.length ? (
              <div className="text-[1.6vw] text-amber-300">
                {p.deductions.map((d) => (
                  <span key={`${d.label}-${d.value}`} className="mr-6">
                    {d.label} : −{frenchNumber(d.value)}
                  </span>
                ))}
              </div>
            ) : null}
            <div className="keep-colors flex items-baseline justify-between rounded-2xl bg-amber-400 px-8 py-4 text-black">
              <span className="text-[2.2vw] font-bold">Note finale{p.validated ? '' : ' (non validée)'}</span>
              <span className="text-[6vw] font-black tabular-nums leading-none" data-testid="taolu-final">
                {frenchNumber(p.finalScore, p.finalDecimals)}
              </span>
            </div>
          </div>
        ) : waitingText ? (
          <div className="flex flex-1 items-center justify-center rounded-2xl bg-white/5 text-[2.6vw] text-white/70" data-testid="taolu-waiting">
            {waitingText}
          </div>
        ) : (
          <div className="flex-1" />
        )}
      </div>
      <div className="flex flex-col gap-4">
        {data.ranking ? (
          <div className="rounded-2xl bg-white/5 p-5" data-testid="taolu-ranking">
            <div className="mb-2 text-[1.6vw] font-semibold text-white">
              Classement {data.ranking.published ? 'publié' : 'provisoire'} <span className="text-white/60">· {data.ranking.categoryCode}</span>
            </div>
            <ol className="flex flex-col gap-1 text-[1.6vw]">
              {data.ranking.rows.map((r, i) => (
                <li key={`${r.name}-${i}`} className="flex items-baseline gap-3 text-white/90">
                  <span className="w-[2.5vw] text-right font-bold tabular-nums">{r.rank}</span>
                  <span className="min-w-0 flex-1 truncate">{r.name}</span>
                  <span className="font-semibold tabular-nums">{frenchNumber(r.score, rankingDecimals)}</span>
                </li>
              ))}
              {data.ranking.rows.length === 0 ? <li className="text-white/60">Aucune note validée pour l’instant.</li> : null}
            </ol>
          </div>
        ) : null}
        {data.next.length ? (
          <div className="rounded-2xl bg-white/5 p-5" data-testid="taolu-next">
            <div className="mb-2 text-[1.6vw] font-semibold uppercase tracking-wider text-white/60">À suivre</div>
            <ol className="flex flex-col gap-1 text-[1.6vw] text-white/90">
              {data.next.map((n) => (
                <li key={`${n.categoryCode}-${n.order}`} className="truncate">
                  <span className="text-white/60">{n.order}.</span> {n.athlete} <span className="text-white/50">· {n.categoryCode}</span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </div>
    </div>
  );
}
