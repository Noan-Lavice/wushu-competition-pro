'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { LoadingBlock } from '@/components/common';
import { TaoluJudgePad } from '@/components/taolu/taolu-judge-pad';

function PadFromQuery() {
  const params = useSearchParams();
  const competitionId = params.get('competition');
  const arenaId = params.get('aire');
  if (!competitionId || !arenaId) return <p className="p-6 text-sm text-muted-foreground">Aucune aire sélectionnée.</p>;
  return <TaoluJudgePad competitionId={competitionId} arenaId={arenaId} />;
}

export default function TaoluJudgePadPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <PadFromQuery />
    </Suspense>
  );
}
