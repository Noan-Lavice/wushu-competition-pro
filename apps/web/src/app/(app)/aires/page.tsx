'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { ArenasBoard } from '@/components/board/arenas-board';
import { CompetitionPicker } from '@/components/board/competition-picker';
import { LoadingBlock, PageHeader } from '@/components/common';

function Board() {
  const competitionId = useSearchParams().get('competition');
  return (
    <div className="flex flex-col gap-6">
      <CompetitionPicker id="board-competition" value={competitionId} />
      {competitionId ? <ArenasBoard competitionId={competitionId} /> : null}
    </div>
  );
}

export default function ArenasPage() {
  return (
    <>
      <PageHeader
        title="Aires"
        description="Vue d'ensemble de toutes les aires : combats et passages en cours, prochains, horaires prévus et retards, jury et écrans."
      />
      <Suspense fallback={<LoadingBlock />}>
        <Board />
      </Suspense>
    </>
  );
}
