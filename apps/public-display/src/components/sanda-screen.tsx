'use client';

import { MATCH_STATUS_LABELS, WIN_METHOD_LABELS } from '@wcp/shared';
import type { Corner, DisplayAthleteDto, SandaDisplayDto, SandaDisplayMatchDto } from '@wcp/types';
import { clockText } from '@/lib/clock';
import { useServerNow } from '@/lib/display';

const CORNER = {
  RED: { label: 'Rouge', panel: 'bg-red-700', soft: 'bg-red-950/60', text: 'text-red-300' },
  BLUE: { label: 'Bleu', panel: 'bg-blue-700', soft: 'bg-blue-950/60', text: 'text-blue-300' },
} as const;

function Athlete({ corner, athlete, pending }: { corner: Corner; athlete: DisplayAthleteDto | null; pending: string | null }) {
  return (
    <div className={`keep-colors flex min-w-0 flex-col justify-center gap-2 rounded-2xl px-8 py-6 text-white ${CORNER[corner].panel}`} data-testid={`sanda-${corner.toLowerCase()}`}>
      <div className="text-[1.6vw] font-semibold uppercase tracking-widest opacity-80">{CORNER[corner].label}</div>
      <div className="truncate text-[4.2vw] font-black leading-tight">{athlete?.name ?? pending ?? 'À définir'}</div>
      <div className="flex flex-wrap items-center gap-4 text-[1.8vw] opacity-90">
        {athlete?.country ? <span className="rounded bg-white/20 px-2 font-mono font-bold">{athlete.country}</span> : null}
        {athlete?.club ? <span className="truncate">{athlete.club}</span> : null}
        {athlete?.bib ? <span className="tabular-nums opacity-80">n° {athlete.bib}</span> : null}
      </div>
    </div>
  );
}

function Clock({ match, offsetMs }: { match: SandaDisplayMatchDto; offsetMs: number }) {
  const now = useServerNow(offsetMs, 100);
  const text = clockText(match.clock, now);
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4" data-testid="sanda-clock">
      <div className={`font-mono text-[9vw] font-black tabular-nums leading-none ${text?.rest ? 'text-amber-300' : text?.running ? 'text-white' : 'text-white/70'}`}>
        {text?.time ?? '—'}
      </div>
      <div className="text-center text-[1.8vw] font-semibold text-white/80">{text?.label ?? MATCH_STATUS_LABELS[match.status]}</div>
      {match.clock?.recovered ? <div className="text-[1.2vw] text-amber-300">Temps repris après redémarrage</div> : null}
    </div>
  );
}

function Score({ match, corner }: { match: SandaDisplayMatchDto; corner: Corner }) {
  return (
    <div className={`flex flex-col gap-3 rounded-2xl p-6 ${CORNER[corner].soft}`}>
      <div className="flex items-baseline justify-between">
        <span className="text-[1.6vw] text-white/70">Rounds gagnés</span>
        <span className="text-[5vw] font-black tabular-nums leading-none text-white" data-testid={`sanda-rounds-${corner.toLowerCase()}`}>
          {match.roundsWon[corner]}
        </span>
      </div>
      {match.penalties.map((p) => (
        <div key={p.code} className="flex items-baseline justify-between text-[1.6vw]">
          <span className="text-white/70">{p.label}</span>
          <span className={`font-bold tabular-nums ${p[corner] > 0 ? 'text-amber-300' : 'text-white/60'}`}>{p[corner]}</span>
        </div>
      ))}
      {match.sheets ? (
        <div className="flex flex-wrap gap-2 pt-1 text-[1.4vw]" data-testid={`sanda-sheets-${corner.toLowerCase()}`}>
          {match.sheets.map((s, i) => (
            <span key={s.seat ?? `t${i}`} className="rounded bg-black/30 px-2 py-0.5 tabular-nums text-white/90">
              {s.seat ? `J${s.seat}` : 'Points'} : {s.round[corner]}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Result({ match }: { match: SandaDisplayMatchDto }) {
  if (!match.result) return null;
  if (!match.result.validated) {
    return (
      <div className="rounded-2xl bg-white/10 px-8 py-4 text-center text-[2.4vw] font-semibold text-white" data-testid="sanda-result">
        Combat terminé · résultat en attente de validation
      </div>
    );
  }
  const winner = match.result.winnerCorner;
  const athlete = winner === 'RED' ? match.red : winner === 'BLUE' ? match.blue : null;
  return (
    <div className={`rounded-2xl px-8 py-4 text-center text-white ${winner ? `keep-colors ${CORNER[winner].panel}` : 'bg-white/10'}`} data-testid="sanda-result">
      <div className="text-[1.6vw] uppercase tracking-widest opacity-80">Vainqueur</div>
      <div className="text-[3.6vw] font-black">{athlete?.name ?? (winner ? CORNER[winner].label : 'Sans vainqueur')}</div>
      {match.result.winMethod ? <div className="text-[1.8vw] opacity-90">{WIN_METHOD_LABELS[match.result.winMethod]}</div> : null}
    </div>
  );
}

export function SandaScreen({ data, offsetMs }: { data: SandaDisplayDto; offsetMs: number }) {
  const match = data.match;
  if (!match) {
    return <div className="flex flex-1 items-center justify-center text-[3vw] text-white/70">Aucun combat programmé sur cette aire.</div>;
  }
  return (
    <div className="flex flex-1 flex-col gap-4" data-testid="sanda-screen">
      <div className="flex flex-wrap items-baseline justify-between gap-4 text-white">
        <div className="text-[2.6vw] font-bold">
          Combat {match.number} <span className="font-normal text-white/70">· {match.categoryName}</span>
        </div>
        <div className="text-[1.8vw] text-white/70">
          {match.roundLabel ?? ''} {match.roundsCount ? `· ${match.roundsCount} round(s)` : ''}
        </div>
      </div>
      <div className="grid flex-1 grid-cols-[1fr_auto_1fr] items-stretch gap-4">
        <Athlete corner="RED" athlete={match.red} pending={match.redPending} />
        <Clock match={match} offsetMs={offsetMs} />
        <Athlete corner="BLUE" athlete={match.blue} pending={match.bluePending} />
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] gap-4">
        <Score match={match} corner="RED" />
        <div className="flex flex-col items-center justify-center gap-2 px-4">
          {match.rounds.map((r) => (
            <div key={r.round} className="flex items-center gap-2 text-[1.5vw] text-white/80">
              <span>R{r.round}</span>
              <span className={`keep-colors inline-block size-[1.6vw] rounded-full ${r.winner === 'RED' ? 'bg-red-600' : r.winner === 'BLUE' ? 'bg-blue-600' : 'bg-white/40'}`} />
            </div>
          ))}
        </div>
        <Score match={match} corner="BLUE" />
      </div>
      <Result match={match} />
      {data.next.length ? (
        <div className="flex flex-wrap items-center gap-x-8 gap-y-1 rounded-xl bg-white/5 px-6 py-3 text-[1.6vw] text-white/80" data-testid="sanda-next">
          <span className="font-semibold uppercase tracking-wider text-white/60">À suivre</span>
          {data.next.map((n) => (
            <span key={n.number}>
              <b className="text-white">Combat {n.number}</b> · <span className={CORNER.RED.text}>{n.red}</span> – <span className={CORNER.BLUE.text}>{n.blue}</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
