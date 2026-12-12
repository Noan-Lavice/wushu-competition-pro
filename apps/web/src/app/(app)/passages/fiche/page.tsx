'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { LoadingBlock } from '@/components/common';
import { PerformanceSheet } from '@/components/taolu/performance-sheet';

function PerformanceFromQuery() {
  const params = useSearchParams();
  const competitionId = params.get('competition');
  const id = params.get('id');
  if (!competitionId || !id) return <p className="text-sm text-muted-foreground">Aucun passage sélectionné.</p>;
  return <PerformanceSheet key={id} competitionId={competitionId} performanceId={id} />;
}

export default function PerformanceSheetPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <PerformanceFromQuery />
    </Suspense>
  );
}
