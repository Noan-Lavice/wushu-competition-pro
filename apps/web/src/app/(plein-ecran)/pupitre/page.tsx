'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { LoadingBlock } from '@/components/common';
import { JudgePad } from '@/components/sanda/judge-pad';

function PadFromQuery() {
  const params = useSearchParams();
  const competitionId = params.get('competition');
  const arenaId = params.get('aire');
  if (!competitionId || !arenaId) return <p className="p-6 text-sm text-muted-foreground">Aucune aire sélectionnée.</p>;
  return <JudgePad competitionId={competitionId} arenaId={arenaId} />;
}

export default function JudgePadPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <PadFromQuery />
    </Suspense>
  );
}
