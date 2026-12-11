'use client';

import type * as React from 'react';
import { cn } from './utils';

export interface TabItem<T extends string> {
  value: T;
  label: React.ReactNode;
}

/** Onglets simples contrôlés (pas de dépendance supplémentaire). */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  className,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="tablist" className={cn('inline-flex h-10 items-center rounded-md bg-muted p-1 text-muted-foreground', className)}>
      {items.map((item) => (
        <button
          key={item.value}
          role="tab"
          type="button"
          aria-selected={value === item.value}
          onClick={() => onChange(item.value)}
          className={cn(
            'inline-flex h-8 items-center justify-center rounded-sm px-3 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            value === item.value && 'bg-background text-foreground shadow-sm',
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
