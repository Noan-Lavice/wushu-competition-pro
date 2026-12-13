'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { CompetitionPicker } from '@/components/board/competition-picker';
import { DisplaysManager } from '@/components/board/displays-manager';
import { LoadingBlock, PageHeader } from '@/components/common';

function Displays() {
  const competitionId = useSearchParams().get('competition');
  return (
    <div className="flex flex-col gap-6">
      <CompetitionPicker id="displays-competition" value={competitionId} />
      {competitionId ? <DisplaysManager competitionId={competitionId} /> : null}
    </div>
  );
}

export default function DisplaysPage() {
  return (
    <>
      <PageHeader
        title="Écrans publics"
        description="Écrans de salle en lecture seule : combat Sanda d'une aire, passage Taolu d'une aire, ou écran général de toutes les aires et des résultats."
      />
      <Suspense fallback={<LoadingBlock />}>
        <Displays />
      </Suspense>
    </>
  );
}
