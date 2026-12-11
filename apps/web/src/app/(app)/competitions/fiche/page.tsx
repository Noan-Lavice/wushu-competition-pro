'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { LoadingBlock } from '@/components/common';
import { CompetitionDetail } from '@/components/competition/detail';

function CompetitionFromQuery() {
  const params = useSearchParams();
  const id = params.get('id');
  if (!id) return <p className="text-sm text-muted-foreground">Aucune compétition sélectionnée.</p>;
  return <CompetitionDetail id={id} initialTab={params.get('onglet')} />;
}

export default function CompetitionPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <CompetitionFromQuery />
    </Suspense>
  );
}
