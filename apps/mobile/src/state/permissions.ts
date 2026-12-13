import { hasPermission, type AccessContext, type PermissionCode } from '@wcp/shared';
import { useCallback } from 'react';
import { useAppState } from './app-state';

/** Droits de l'officiel connecté (mêmes règles que le serveur, qui reste seul juge). */
export function usePermissions() {
  const { session } = useAppState();
  const grants = session?.user.grants ?? [];
  return useCallback((permission: PermissionCode, context?: AccessContext) => hasPermission(grants, permission, context), [grants]);
}
