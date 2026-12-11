import { ConflictException } from '@nestjs/common';
import { type AccessContext, hasPermission, type PermissionCode, type PermissionGrant } from '@wcp/shared';
import type { CompetitionStatus } from '@wcp/types';
import type { Request } from 'express';

/** Contexte d'accès des routes /competitions/:competitionId/... */
export function competitionContext(request: Request): AccessContext {
  const id = request.params['competitionId'] ?? request.params['id'];
  return { competitionId: typeof id === 'string' ? id : null };
}

/**
 * Compétitions visibles pour une permission : toutes si l'utilisateur la
 * détient globalement, sinon celles de ses attributions (compétition ou aire,
 * une attribution d'aire donnant la lecture au niveau de la compétition).
 */
export function competitionsWithPermission(
  grants: readonly PermissionGrant[],
  permission: PermissionCode,
): 'ALL' | string[] {
  if (hasPermission(grants, permission, {})) return 'ALL';
  const ids = new Set<string>();
  for (const grant of grants) {
    if (grant.competitionId && hasPermission([grant], permission, { competitionId: grant.competitionId })) {
      ids.add(grant.competitionId);
    }
  }
  return [...ids];
}

const LOCKED_STATUSES: readonly CompetitionStatus[] = ['FINISHED', 'ARCHIVED'];

/** Refuse toute modification d'une compétition terminée ou archivée. */
export function assertCompetitionEditable(competition: { status: string; name?: string }): void {
  if (LOCKED_STATUSES.includes(competition.status as CompetitionStatus)) {
    throw new ConflictException(
      competition.status === 'ARCHIVED'
        ? 'Compétition archivée : elle est en lecture seule.'
        : 'Compétition terminée : rouvrez-la avant de la modifier.',
    );
  }
}

/** Date civile (colonne DATE) → AAAA-MM-JJ. */
export function toDateOnly(value: Date): string;
export function toDateOnly(value: Date | null): string | null;
export function toDateOnly(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

/** AAAA-MM-JJ → Date à minuit UTC (colonne DATE). */
export function fromDateOnly(value: string): Date;
export function fromDateOnly(value: string | undefined): Date | undefined;
export function fromDateOnly(value: string | null | undefined): Date | null | undefined;
export function fromDateOnly(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return new Date(`${value}T00:00:00Z`);
}

/** Décimal Prisma → chaîne (« 60.5 »), sans zéros superflus. */
export function decimalToString(value: { toString(): string } | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const text = value.toString();
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text;
}
