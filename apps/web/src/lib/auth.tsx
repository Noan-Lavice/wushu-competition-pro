'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type AccessContext, hasPermission, hasPermissionAnywhere, type PermissionCode } from '@wcp/shared';
import type { AuthUserDto } from '@wcp/types';
import { useCallback, useMemo } from 'react';
import { api, ApiError } from './api';

export const ME_QUERY_KEY = ['auth', 'me'] as const;

export function useMe() {
  return useQuery<AuthUserDto, ApiError>({
    queryKey: ME_QUERY_KEY,
    queryFn: () => api<AuthUserDto>('/auth/me'),
    retry: (count, error) => error.status === 0 && count < 2,
    staleTime: 30_000,
  });
}

/** Contrôle des permissions côté interface (le serveur reste l'autorité). */
export function usePermissions() {
  const { data } = useMe();
  const grants = data?.grants ?? [];
  const can = useCallback(
    (permission: PermissionCode, context?: AccessContext) => hasPermission(grants, permission, context),
    [grants],
  );
  const canAnywhere = useCallback(
    (permission: PermissionCode) => hasPermissionAnywhere(grants, permission),
    [grants],
  );
  return useMemo(() => ({ can, canAnywhere, isSystemAdmin: !!data?.isSystemAdmin }), [can, canAnywhere, data]);
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // Session déjà expirée : on redirige quand même.
    }
    queryClient.clear();
    window.location.assign('/login/');
  }, [queryClient]);
}
