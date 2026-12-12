import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import type { TaoluRules } from '@wcp/rules-engine';
import type { PerformanceOfficialsDto, PerformanceSummaryDto } from '@wcp/types';
import { decimalToString } from '../common/competition-access.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { athleteName } from '../registrations/registrations.service.js';
import { parseStoredConfig } from '../rules/rules.service.js';

export type Tx = Prisma.TransactionClient;

export const toJson = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

export const PERFORMANCE_INCLUDE = {
  category: { select: { code: true, name: true } },
  arena: { select: { name: true } },
  validatedBy: { select: { displayName: true } },
  registration: {
    select: {
      id: true,
      bibNumber: true,
      athlete: { select: { firstName: true, lastName: true } },
      club: { select: { name: true } },
    },
  },
} as const satisfies Prisma.TaoluPerformanceInclude;

export type PerformanceRow = Prisma.TaoluPerformanceGetPayload<{ include: typeof PERFORMANCE_INCLUDE }>;

/** Programme d'une aire : ordre du programme, puis catégorie et ordre de passage. */
export const PERFORMANCE_ORDER: Prisma.TaoluPerformanceOrderByWithRelationInput[] = [{ sequence: 'asc' }, { categoryId: 'asc' }, { order: 'asc' }];

export function performanceSummary(row: PerformanceRow): PerformanceSummaryDto {
  return {
    id: row.id,
    competitionId: row.competitionId,
    categoryId: row.categoryId,
    categoryCode: row.category.code,
    categoryName: row.category.name,
    event: row.event,
    weapon: row.weapon,
    order: row.order,
    arenaId: row.arenaId,
    arenaName: row.arena?.name ?? null,
    sequence: row.sequence,
    status: row.status,
    statusReason: row.statusReason,
    athlete: {
      registrationId: row.registration.id,
      athleteName: athleteName(row.registration.athlete),
      clubName: row.registration.club?.name ?? null,
      bibNumber: row.registration.bibNumber,
    },
    finalScore: decimalToString(row.finalScore),
    startedAt: row.startedAt?.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
    validatedAt: row.validatedAt?.toISOString() ?? null,
    validatedByName: row.validatedBy?.displayName ?? null,
    publishedAt: row.publishedAt?.toISOString() ?? null,
  };
}

/** Passages pas encore commencés. */
export const NOT_STARTED: readonly string[] = ['SCHEDULED', 'CALLED'];
/** Passages en cours sur l'aire (prestation ou notation). */
export const ACTIVE: readonly string[] = ['IN_PROGRESS', 'SCORING'];
/** Passages dont la note est acquise. */
export const RESULT_FINAL: readonly string[] = ['VALIDATED', 'PUBLISHED'];

/** Passage courant d'une aire (en cours ou en notation) et prochain passage à appeler. */
export function currentOfTaoluArena<T extends { status: string }>(performances: T[]): { current: T | null; next: T | null } {
  const current = performances.find((p) => ACTIVE.includes(p.status)) ?? null;
  const next = performances.find((p) => p.status === 'CALLED') ?? performances.find((p) => p.status === 'SCHEDULED') ?? null;
  return { current, next };
}

export interface CompetitionTaoluRules {
  ruleVersionId: string;
  rules: TaoluRules;
}

/** Règles de notation Taolu de la compétition (version validée, partie Taolu renseignée). */
export async function competitionTaoluRules(prisma: PrismaService, competitionId: string): Promise<CompetitionTaoluRules> {
  const competition = await prisma.db.competition.findUnique({
    where: { id: competitionId },
    select: { taoluRuleVersion: { select: { id: true, status: true, config: true } } },
  });
  const version = competition?.taoluRuleVersion;
  if (!version) throw new ConflictException('Choisissez d’abord le règlement Taolu de la compétition.');
  if (version.status !== 'VALIDATED') throw new ConflictException('Le règlement Taolu de la compétition doit être validé.');
  const config = parseStoredConfig(version.config);
  if (!config.taolu) {
    throw new ConflictException(
      'Le règlement Taolu de la compétition ne contient pas les règles de notation (jury, notes, calcul) : complétez une nouvelle version.',
    );
  }
  return { ruleVersionId: version.id, rules: config.taolu };
}

/** Règles d'une version donnée (celle enregistrée sur le passage). */
export async function versionTaoluRules(prisma: PrismaService, ruleVersionId: string | null): Promise<TaoluRules | null> {
  if (!ruleVersionId) return null;
  const version = await prisma.db.ruleVersion.findUnique({ where: { id: ruleVersionId }, select: { config: true } });
  if (!version) return null;
  return parseStoredConfig(version.config).taolu;
}

/** Règles d'un passage : celles du passage s'il a commencé, sinon celles de la compétition. */
export async function performanceRules(prisma: PrismaService, row: { ruleVersionId: string | null; competitionId: string }): Promise<{ ruleVersionId: string | null; rules: TaoluRules | null }> {
  if (row.ruleVersionId) return { ruleVersionId: row.ruleVersionId, rules: await versionTaoluRules(prisma, row.ruleVersionId) };
  const current = await competitionTaoluRules(prisma, row.competitionId).catch(() => null);
  return { ruleVersionId: current?.ruleVersionId ?? null, rules: current?.rules ?? null };
}

/** Jury Taolu actuel d'une aire. */
export async function taoluArenaOfficials(prisma: PrismaService | Tx, arenaId: string): Promise<PerformanceOfficialsDto> {
  const client = 'db' in prisma ? prisma.db : prisma;
  const rows = await client.arenaAssignment.findMany({
    where: { arenaId, function: { in: ['TAOLU_HEAD_JUDGE', 'TAOLU_JUDGE', 'TABLE_SECRETARY'] } },
    include: { user: { select: { displayName: true } } },
    orderBy: [{ panelGroup: 'asc' }, { seatNumber: 'asc' }, { createdAt: 'asc' }],
  });
  const head = rows.find((r) => r.function === 'TAOLU_HEAD_JUDGE');
  return {
    headJudge: head ? { userId: head.userId, name: head.user.displayName } : null,
    judges: rows
      .filter((r) => r.function === 'TAOLU_JUDGE' && r.seatNumber !== null && r.panelGroup !== null)
      .map((r) => ({ panelCode: r.panelGroup!, seat: r.seatNumber!, userId: r.userId, name: r.user.displayName })),
    table: rows.filter((r) => r.function === 'TABLE_SECRETARY').map((r) => ({ userId: r.userId, name: r.user.displayName })),
  };
}

export function parsePerformanceOfficials(value: Prisma.JsonValue | null): PerformanceOfficialsDto | null {
  if (!value || typeof value !== 'object') return null;
  return value as unknown as PerformanceOfficialsDto;
}

/** Sièges du jury qui manquent au regard des règles (« A1, A3 »). */
export function missingSeats(rules: TaoluRules, officials: PerformanceOfficialsDto): string[] {
  const taken = new Set(officials.judges.map((j) => `${j.panelCode}#${j.seat}`));
  const missing: string[] = [];
  for (const panel of rules.panels) {
    for (let seat = 1; seat <= panel.judgesCount; seat += 1) {
      if (!taken.has(`${panel.code}#${seat}`)) missing.push(`${panel.code}${seat}`);
    }
  }
  return missing;
}
