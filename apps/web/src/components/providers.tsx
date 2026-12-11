'use client';

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Toaster } from 'sonner';
import { ApiError } from '@/lib/api';

function redirectToLoginOn401(error: unknown) {
  if (error instanceof ApiError && error.status === 401 && !window.location.pathname.startsWith('/login')) {
    window.location.assign('/login/');
  }
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({ onError: redirectToLoginOn401 }),
        mutationCache: new MutationCache({ onError: redirectToLoginOn401 }),
        defaultOptions: {
          queries: { refetchOnWindowFocus: true, staleTime: 10_000 },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      {children}
      <Toaster richColors position="top-right" closeButton />
    </QueryClientProvider>
  );
}
