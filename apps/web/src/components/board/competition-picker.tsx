'use client';

import { useQuery } from '@tanstack/react-query';
import type { CompetitionDto, Paginated } from '@wcp/types';
import { Select } from '@wcp/ui/select';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Field } from '@/components/common';
import { api } from '@/lib/api';

const ACTIVE = ['REGISTRATION_CLOSED', 'IN_PROGRESS', 'REGISTRATION_OPEN', 'PREPARATION', 'FINISHED'];

/**
 * Choix de la compétition, gardé dans l'adresse (?competition=) pour pouvoir
 * recharger la page ou la partager. Une seule compétition en cours : elle est
 * choisie d'office.
 */
export function CompetitionPicker({ value, id }: { value: string | null; id: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const competitions = useQuery({
    queryKey: ['competitions', 'board-picker'],
    queryFn: () => api<Paginated<CompetitionDto>>('/competitions', { query: { page: 1, pageSize: 100 } }),
  });
  const items = (competitions.data?.items ?? []).filter((c) => ACTIVE.includes(c.status));
  const select = (next: string) => router.replace(next ? `${pathname}?competition=${encodeURIComponent(next)}` : pathname);

  useEffect(() => {
    if (value || !competitions.data) return;
    const running = items.filter((c) => c.status === 'IN_PROGRESS');
    if (running.length === 1) select(running[0]!.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- choix initial uniquement
  }, [competitions.data, value]);

  return (
    <Field label="Compétition" htmlFor={id} className="min-w-64 max-w-md">
      <Select id={id} value={value ?? ''} onChange={(e) => select(e.target.value)}>
        <option value="">Choisir…</option>
        {items.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}
