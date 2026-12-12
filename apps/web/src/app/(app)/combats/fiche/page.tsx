'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { LoadingBlock } from '@/components/common';
import { MatchSheet } from '@/components/sanda/match-sheet';

function MatchFromQuery() {
  const params = useSearchParams();
  const competitionId = params.get('competition');
  const id = params.get('id');
  if (!competitionId || !id) return <p className="text-sm text-muted-foreground">Aucun combat sélectionné.</p>;
  return <MatchSheet key={id} competitionId={competitionId} matchId={id} />;
}

export default function MatchSheetPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <MatchFromQuery />
    </Suspense>
  );
}
