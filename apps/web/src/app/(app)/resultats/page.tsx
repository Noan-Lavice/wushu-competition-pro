'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { LoadingBlock, PageHeader } from '@/components/common';
import { RankingsView } from '@/components/results/rankings-view';

function ResultsFromQuery() {
  const params = useSearchParams();
  return <RankingsView competitionId={params.get('competition')} categoryId={params.get('categorie')} />;
}

export default function ResultsPage() {
  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title="Résultats et classements"
          description="Classements par catégorie (publiés en versions successives), podiums, médailles par club et résultats par athlète."
        />
      </div>
      <Suspense fallback={<LoadingBlock />}>
        <ResultsFromQuery />
      </Suspense>
    </>
  );
}
