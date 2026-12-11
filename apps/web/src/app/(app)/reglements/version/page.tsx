'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { LoadingBlock } from '@/components/common';
import { RuleVersionEditor } from '@/components/rules/version-editor';

function VersionFromQuery() {
  const id = useSearchParams().get('id');
  if (!id) return <p className="text-sm text-muted-foreground">Aucune version sélectionnée.</p>;
  return <RuleVersionEditor key={id} id={id} />;
}

export default function RuleVersionPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <VersionFromQuery />
    </Suspense>
  );
}
