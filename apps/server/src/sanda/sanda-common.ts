import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import { type SandaRules, sandaTimingFor } from '@wcp/rules-engine';
import { hasPermission, type PermissionCode } from '@wcp/shared';
import type { MatchAthleteDto, MatchOfficialsDto, MatchSummaryDto } from '@wcp/types';
import type { AuthContext } from '../auth/auth.types.js';
import { decimalToString } from '../common/competition-access.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { athleteName } from '../registrations/registrations.service.js';
import { parseStoredConfig } from '../rules/rules.service.js';

export interface AccessScope {
  competitionId: string;
  arenaId?: string | null;
}

export function can(auth: AuthContext, permission: PermissionCode, scope: AccessScope): boolean {
  return hasPermission(auth.grants, permission, { competitionId: scope.competitionId, arenaId: scope.arenaId ?? null });
}

export function assertCan(auth: AuthContext, permission: PermissionCode | PermissionCode[], scope: AccessScope): void {
  const list = Array.isArray(permission) ? permission : [permission];
  if (!list.some((p) => can(auth, p, scope))) {
    throw new ForbiddenException(`Permission insuffisante (${list.join(' ou ')})`);
  }
}

export const REGISTRATION_SELECT = {
  id: true,
  bibNumber: true,
  athlete: { select: { firstName: true, lastName: true } },
  club: { select: { name: true } },
  weighIns: {
    where: { result: 'COMPLIANT' },
    orderBy: { attemptNumber: 'desc' },
    take: 1,
    select: { measuredWeightKg: true },
  },
} as const satisfies Prisma.RegistrationSelect;

export type RegistrationRow = Prisma.RegistrationGetPayload<{ select: typeof REGISTRATION_SELECT }>;

export const MATCH_INCLUDE = {
  category: { select: { code: true, name: true } },
  arena: { select: { name: true } },
  resultValidatedBy: { select: { displayName: true } },
  red: { select: REGISTRATION_SELECT },
  blue: { select: REGISTRATION_SELECT },
  previousMatches: { select: { number: true, nextMatchCorner: true } },
  loserPrevious: { select: { number: true, loserNextMatchCorner: true } },
} as const satisfies Prisma.MatchInclude;

export type MatchRow = Prisma.MatchGetPayload<{ include: typeof MATCH_INCLUDE }>;

export function athleteDto(row: RegistrationRow | null): MatchAthleteDto | null {
  if (!row) return null;
  return {
    registrationId: row.id,
    athleteName: athleteName(row.athlete),
    clubName: row.club?.name ?? null,
    bibNumber: row.bibNumber,
    weightKg: decimalToString(row.weighIns[0]?.measuredWeightKg ?? null),
  };
}

function pendingLabel(row: MatchRow, corner: 'RED' | 'BLUE'): string | null {
  const winnerOf = row.previousMatches.find((m) => m.nextMatchCorner === corner);
  if (winnerOf) return `Vainqueur du combat ${winnerOf.number}`;
  const loserOf = row.loserPrevious.find((m) => m.loserNextMatchCorner === corner);
  if (loserOf) return `Perdant du combat ${loserOf.number}`;
  return null;
}

export function matchSummary(row: MatchRow): MatchSummaryDto {
  return {
    id: row.id,
    competitionId: row.competitionId,
    number: row.number,
    categoryId: row.categoryId,
    categoryCode: row.category.code,
    categoryName: row.category.name,
    bracketId: row.bracketId,
    arenaId: row.arenaId,
    arenaName: row.arena?.name ?? null,
    sequence: row.sequence,
    roundLabel: row.roundLabel,
    bracketRound: row.bracketRound,
    bracketPosition: row.bracketPosition,
    isThirdPlace: row.isThirdPlace,
    red: athleteDto(row.red),
    blue: athleteDto(row.blue),
    redPending: row.red ? null : pendingLabel(row, 'RED'),
    bluePending: row.blue ? null : pendingLabel(row, 'BLUE'),
    status: row.status,
    winnerCorner: row.winnerCorner,
    winMethod: row.winMethod,
    winMethodDetail: row.winMethodDetail,
    decisionReason: row.decisionReason,
    roundsCount: row.roundsCount,
    roundDurationSec: row.roundDurationSec,
    restDurationSec: row.restDurationSec,
    startedAt: row.startedAt?.toISOString() ?? null,
    endedAt: row.endedAt?.toISOString() ?? null,
    resultValidatedAt: row.resultValidatedAt?.toISOString() ?? null,
    resultValidatedByName: row.resultValidatedBy?.displayName ?? null,
    publishedAt: row.publishedAt?.toISOString() ?? null,
  };
}

/** Statuts d'un combat qui n'a pas encore commencé. */
export const NOT_STARTED: readonly string[] = ['SCHEDULED', 'READY'];
/** Statuts d'un combat dont le résultat est acquis. */
export const RESULT_FINAL: readonly string[] = ['VALIDATED', 'PUBLISHED'];

export interface CompetitionSandaRules {
  ruleVersionId: string;
  rules: SandaRules;
}

/** Règles de combat Sanda de la compétition (version validée, partie Sanda renseignée). */
export async function competitionSandaRules(prisma: PrismaService, competitionId: string): Promise<CompetitionSandaRules> {
  const competition = await prisma.db.competition.findUnique({
    where: { id: competitionId },
    select: { sandaRuleVersion: { select: { id: true, status: true, config: true } } },
  });
  const version = competition?.sandaRuleVersion;
  if (!version) throw new ConflictException('Choisissez d’abord le règlement Sanda de la compétition.');
  if (version.status !== 'VALIDATED') throw new ConflictException('Le règlement Sanda de la compétition doit être validé.');
  const config = parseStoredConfig(version.config);
  if (!config.sanda) {
    throw new ConflictException(
      'Le règlement Sanda de la compétition ne contient pas les règles de combat (durées, événements, décision) : complétez une nouvelle version.',
    );
  }
  return { ruleVersionId: version.id, rules: config.sanda };
}

/** Règles d'un combat : celles de la version enregistrée sur le combat. */
export async function matchSandaRules(prisma: PrismaService, ruleVersionId: string | null): Promise<SandaRules | null> {
  if (!ruleVersionId) return null;
  const version = await prisma.db.ruleVersion.findUnique({ where: { id: ruleVersionId }, select: { config: true } });
  if (!version) return null;
  return parseStoredConfig(version.config).sanda;
}

export function timingForCategory(rules: SandaRules, ageCategoryCode: string | null | undefined) {
  return sandaTimingFor(rules, ageCategoryCode);
}

export function parseOfficials(value: Prisma.JsonValue | null): MatchOfficialsDto | null {
  if (!value || typeof value !== 'object') return null;
  return value as unknown as MatchOfficialsDto;
}

/** Jury actuel d'une aire, au format du combat. */
export async function arenaOfficials(prisma: PrismaService, arenaId: string): Promise<MatchOfficialsDto> {
  const rows = await prisma.db.arenaAssignment.findMany({
    where: { arenaId, function: { in: ['CENTRAL_REFEREE', 'SANDA_JUDGE', 'TABLE_SECRETARY', 'TIMEKEEPER'] } },
    include: { user: { select: { displayName: true } } },
    orderBy: [{ seatNumber: 'asc' }, { createdAt: 'asc' }],
  });
  const referee = rows.find((r) => r.function === 'CENTRAL_REFEREE');
  return {
    referee: referee ? { userId: referee.userId, name: referee.user.displayName } : null,
    judges: rows
      .filter((r) => r.function === 'SANDA_JUDGE' && r.seatNumber !== null)
      .map((r) => ({ seat: r.seatNumber!, userId: r.userId, name: r.user.displayName })),
    table: rows
      .filter((r) => r.function === 'TABLE_SECRETARY' || r.function === 'TIMEKEEPER')
      .map((r) => ({ userId: r.userId, name: r.user.displayName })),
  };
}

/** Prochains numéros de combat libres de la compétition, en réutilisant d'abord ceux fournis. */
export async function allocateMatchNumbers(
  tx: Prisma.TransactionClient,
  competitionId: string,
  count: number,
  reuse: number[] = [],
): Promise<number[]> {
  const pool = [...reuse].sort((a, b) => a - b).slice(0, count);
  if (pool.length < count) {
    const max = await tx.match.aggregate({ where: { competitionId }, _max: { number: true } });
    let next = Math.max(max._max.number ?? 0, ...reuse, 0) + 1;
    while (pool.length < count) pool.push(next++);
  }
  return pool;
}

/** Exécute les opérations d'un même combat l'une après l'autre (un seul serveur). */
export class KeyedMutex {
  private readonly tails = new Map<string, Promise<unknown>>();

  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    const result = previous.catch(() => undefined).then(task);
    const tail = result.catch(() => undefined);
    this.tails.set(key, tail);
    void tail.then(() => {
      if (this.tails.get(key) === tail) this.tails.delete(key);
    });
    return result;
  }
}
