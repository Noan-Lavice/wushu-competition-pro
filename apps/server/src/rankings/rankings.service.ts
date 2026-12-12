import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { medalForRank, medalTable, rankTaolu, type TaoluScoreResult } from '@wcp/rules-engine';
import { REALTIME_EVENTS } from '@wcp/shared';
import type { CategoryRankingDto, CategoryRankingRowDto, CompetitionRankingsDto, PublishedRankingDto } from '@wcp/types';
import type { PublishRankingInput, RankingsQuery } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { decimalToString } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { athleteName } from '../registrations/registrations.service.js';
import { BracketsService } from '../sanda/brackets.service.js';
import { competitionTaoluRules, RESULT_FINAL, toJson, versionTaoluRules } from '../taolu/taolu-common.js';

interface Computed {
  rows: CategoryRankingRowDto[];
  blockers: string[];
  unresolved: { registrationId: string; athleteName: string }[][];
  /** Décimales de la note finale (Taolu) pour l'affichage. */
  scoreDecimals?: number | null;
}

const REGISTRATION_SELECT = {
  id: true,
  bibNumber: true,
  clubId: true,
  athleteId: true,
  athlete: { select: { firstName: true, lastName: true } },
  club: { select: { name: true } },
} as const;

const NOTES: Record<string, string> = {
  DID_NOT_START: 'Non partant',
  CANCELLED: 'Annulé',
};

const sameRows = (a: CategoryRankingRowDto[], b: CategoryRankingRowDto[]) => {
  const key = (rows: CategoryRankingRowDto[]) =>
    rows
      .filter((r) => r.rank !== null)
      .map((r) => `${r.registrationId}:${r.rank}:${r.score ?? ''}`)
      .sort()
      .join('|');
  return key(a) === key(b);
};

/**
 * Classements : classement de chaque catégorie (Taolu : notes finales et
 * critères de départage du règlement ; Sanda : résultat du tableau), publication
 * versionnée (chaque publication ajoute une version, rien n'est effacé), et
 * tableaux des médailles par club calculés sur les versions publiées.
 */
@Injectable()
export class RankingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    private readonly brackets: BracketsService,
  ) {}

  async category(competitionId: string, categoryId: string): Promise<CategoryRankingDto> {
    const category = await this.loadCategory(competitionId, categoryId);
    const computed = await this.compute(competitionId, category);
    const published = await this.latestPublished(categoryId);
    return {
      categoryId: category.id,
      code: category.code,
      name: category.name,
      discipline: category.discipline,
      sex: category.sex,
      rows: computed.rows,
      blockers: computed.blockers,
      unresolved: computed.unresolved,
      scoreDecimals: computed.scoreDecimals ?? null,
      published,
      outdated: published !== null && !sameRows(published.rows, computed.rows),
    };
  }

  async publish(auth: AuthContext, competitionId: string, categoryId: string, input: PublishRankingInput, meta: RequestMeta): Promise<CategoryRankingDto> {
    const category = await this.loadCategory(competitionId, categoryId);
    const competition = await this.prisma.db.competition.findUnique({ where: { id: competitionId }, select: { status: true } });
    if (competition?.status === 'ARCHIVED') throw new ConflictException('Compétition archivée : elle est en lecture seule.');
    const computed = await this.compute(competitionId, category, input.decisions);
    if (computed.blockers.length > 0) throw new ConflictException(computed.blockers.join(' ; '));
    const ranked = computed.rows.filter((r) => r.rank !== null);
    if (ranked.length === 0) throw new ConflictException('Aucun athlète classé dans cette catégorie.');

    const clubs = new Map(
      (
        await this.prisma.db.registration.findMany({ where: { id: { in: ranked.map((r) => r.registrationId) } }, select: { id: true, clubId: true } })
      ).map((r) => [r.id, r.clubId]),
    );
    const now = new Date();
    await this.prisma.db.$transaction(async (tx) => {
      const max = await tx.ranking.aggregate({ where: { categoryId, scope: 'CATEGORY' }, _max: { version: true } });
      const version = (max._max.version ?? 0) + 1;
      await tx.ranking.createMany({
        data: ranked.map((row) => ({
          competitionId,
          scope: 'CATEGORY' as const,
          categoryId,
          discipline: category.discipline,
          sex: category.sex,
          clubId: clubs.get(row.registrationId) ?? null,
          registrationId: row.registrationId,
          rank: row.rank!,
          score: row.score,
          medal: row.medal,
          tieBreakDetails: toJson({ tied: row.tied, decidedBy: row.decidedBy }),
          version,
          computedAt: now,
          isPublished: true,
          publishedAt: now,
          publishedById: auth.user.id,
        })),
      });
      await tx.resultRevision.create({
        data: {
          entityType: 'RANKING',
          entityId: categoryId,
          revision: version,
          reason: input.reason ?? null,
          createdById: auth.user.id,
          data: toJson({ decisions: input.decisions, rows: ranked.map((r) => ({ registrationId: r.registrationId, rank: r.rank, score: r.score, medal: r.medal })) }),
        },
      });
      await this.audit.log(
        {
          action: 'ranking.publish',
          actorUserId: auth.user.id,
          entityType: 'category',
          entityId: categoryId,
          competitionId,
          after: { version, decisions: input.decisions, reason: input.reason ?? null, podium: ranked.filter((r) => r.medal).map((r) => `${r.rank}. ${r.athleteName}`) },
        },
        meta,
        tx,
      );
    });
    this.realtime.emitToRoom(`competition:${competitionId}`, REALTIME_EVENTS.PERFORMANCES_CHANGED, { competitionId, categoryId });
    this.realtime.emitToRoom(`competition:${competitionId}`, REALTIME_EVENTS.MATCHES_CHANGED, { competitionId, categoryId });
    return this.category(competitionId, categoryId);
  }

  /** Classements publiés de la compétition : podiums, tableau des médailles par club, résultats par athlète. */
  async competition(competitionId: string, query: RankingsQuery): Promise<CompetitionRankingsDto> {
    const categories = await this.prisma.db.category.findMany({
      where: { competitionId },
      orderBy: [{ discipline: 'asc' }, { sortOrder: 'asc' }, { code: 'asc' }],
      select: { id: true, code: true, name: true, discipline: true, sex: true },
    });
    const rows = await this.prisma.db.ranking.findMany({
      where: { competitionId, scope: 'CATEGORY', isPublished: true },
      include: { registration: { select: REGISTRATION_SELECT } },
      orderBy: [{ version: 'desc' }, { rank: 'asc' }],
    });
    const latest = new Map<string, number>();
    for (const row of rows) if (row.categoryId && !latest.has(row.categoryId)) latest.set(row.categoryId, row.version);
    const current = rows.filter((r) => r.categoryId && latest.get(r.categoryId) === r.version);
    const byCategory = new Map(categories.map((c) => [c.id, c]));
    const included = current.filter((r) => {
      const category = byCategory.get(r.categoryId!);
      return category && (!query.discipline || category.discipline === query.discipline) && (!query.sex || category.sex === query.sex);
    });

    const athletes = new Map<string, CompetitionRankingsDto['athletes'][number]>();
    for (const row of included) {
      const registration = row.registration;
      const category = byCategory.get(row.categoryId!)!;
      if (!registration) continue;
      const entry = athletes.get(registration.athleteId) ?? {
        athleteId: registration.athleteId,
        athleteName: athleteName(registration.athlete),
        clubName: registration.club?.name ?? null,
        results: [],
      };
      entry.results.push({
        categoryId: category.id,
        categoryCode: category.code,
        categoryName: category.name,
        discipline: category.discipline,
        rank: row.rank,
        medal: row.medal,
        score: decimalToString(row.score),
      });
      athletes.set(registration.athleteId, entry);
    }

    return {
      competitionId,
      categories: categories
        .filter((c) => (!query.discipline || c.discipline === query.discipline) && (!query.sex || c.sex === query.sex))
        .map((c) => {
          const version = latest.get(c.id);
          const categoryRows = current.filter((r) => r.categoryId === c.id);
          return {
            categoryId: c.id,
            code: c.code,
            name: c.name,
            discipline: c.discipline,
            sex: c.sex,
            published: version ? { version, publishedAt: categoryRows[0]!.publishedAt!.toISOString() } : null,
            podium: categoryRows
              .filter((r) => r.medal)
              .map((r) => ({
                rank: r.rank,
                medal: r.medal!,
                athleteName: r.registration ? athleteName(r.registration.athlete) : '—',
                clubName: r.registration?.club?.name ?? null,
              })),
          };
        }),
      clubs: medalTable(
        included.map((r) => ({ key: r.clubId ?? 'none', label: r.registration?.club?.name ?? 'Sans club', medal: r.medal })),
      ),
      athletes: [...athletes.values()].sort((a, b) => a.athleteName.localeCompare(b.athleteName, 'fr')),
    };
  }

  // ---------------------------------------------------------------------------

  private async loadCategory(competitionId: string, categoryId: string) {
    const category = await this.prisma.db.category.findFirst({
      where: { id: categoryId, competitionId },
      select: { id: true, code: true, name: true, discipline: true, sex: true },
    });
    if (!category) throw new NotFoundException('Catégorie introuvable');
    return category;
  }

  private compute(
    competitionId: string,
    category: { id: string; discipline: 'TAOLU' | 'SANDA' },
    decisions: readonly (readonly string[])[] = [],
  ): Promise<Computed> {
    return category.discipline === 'TAOLU' ? this.computeTaolu(competitionId, category.id, decisions) : this.computeSanda(competitionId, category.id, decisions);
  }

  private async computeTaolu(competitionId: string, categoryId: string, decisions: readonly (readonly string[])[]): Promise<Computed> {
    const performances = await this.prisma.db.taoluPerformance.findMany({
      where: { categoryId, phase: 1 },
      include: { registration: { select: REGISTRATION_SELECT } },
      orderBy: { order: 'asc' },
    });
    if (performances.length === 0) return { rows: [], blockers: ['L’ordre de passage n’est pas établi'], unresolved: [] };

    const versionId = performances.find((p) => p.ruleVersionId)?.ruleVersionId ?? null;
    const rules = versionId ? await versionTaoluRules(this.prisma, versionId) : (await competitionTaoluRules(this.prisma, competitionId).catch(() => null))?.rules;
    if (!rules) return { rows: [], blockers: ['Règles de notation Taolu introuvables'], unresolved: [] };

    const byRegistration = new Map(performances.map((p) => [p.registrationId, p]));
    const entries = performances.map((p) => ({
      id: p.registrationId,
      final: RESULT_FINAL.includes(p.status) ? decimalToString(p.finalScore) : null,
      metrics: RESULT_FINAL.includes(p.status) ? ((p.computationDetails as unknown as TaoluScoreResult | null)?.metrics ?? {}) : {},
    }));
    const ranking = rankTaolu(rules, entries, decisions);
    const rows = ranking.rows.map((r): CategoryRankingRowDto => {
      const p = byRegistration.get(r.id)!;
      return {
        registrationId: r.id,
        athleteName: athleteName(p.registration.athlete),
        clubName: p.registration.club?.name ?? null,
        bibNumber: p.registration.bibNumber,
        rank: r.rank,
        medal: medalForRank(r.rank),
        score: RESULT_FINAL.includes(p.status) ? decimalToString(p.finalScore) : null,
        tied: r.tied,
        decidedBy: r.decidedBy,
        unresolvedGroup: r.unresolvedGroup,
        note: r.rank === null ? (NOTES[p.status] ?? 'En attente de note validée') : null,
      };
    });
    const pending = performances.filter((p) => !RESULT_FINAL.includes(p.status) && !['DID_NOT_START', 'CANCELLED'].includes(p.status)).length;
    const blockers: string[] = [];
    if (pending > 0) blockers.push(`${pending} passage(s) sans note validée`);
    const unresolved = ranking.unresolved.map((group) =>
      group.map((id) => ({ registrationId: id, athleteName: athleteName(byRegistration.get(id)!.registration.athlete) })),
    );
    for (const group of unresolved) blockers.push(`Égalité à trancher : ${group.map((g) => g.athleteName).join(', ')}`);
    return { rows, blockers, unresolved, scoreDecimals: rules.final.rounding.decimals };
  }

  private async computeSanda(competitionId: string, categoryId: string, decisions: readonly (readonly string[])[]): Promise<Computed> {
    const bracket = await this.prisma.db.bracket.findFirst({ where: { categoryId }, select: { id: true, status: true } });
    if (!bracket) return { rows: [], blockers: ['Le tableau n’est pas tiré'], unresolved: [] };
    const dto = await this.brackets.get(competitionId, bracket.id);
    const registrations = new Map(
      (
        await this.prisma.db.registration.findMany({
          where: { id: { in: dto.entries.map((e) => e.registrationId).filter((id): id is string => !!id) } },
          select: REGISTRATION_SELECT,
        })
      ).map((r) => [r.id, r]),
    );
    const base = (registrationId: string) => {
      const r = registrations.get(registrationId);
      return {
        registrationId,
        athleteName: r ? athleteName(r.athlete) : '—',
        clubName: r?.club?.name ?? null,
        bibNumber: r?.bibNumber ?? null,
        score: null,
        tied: false,
        decidedBy: null,
        unresolvedGroup: null,
        note: null,
      };
    };

    const blockers: string[] = [];
    if (bracket.status !== 'COMPLETED') blockers.push('Le tableau n’est pas terminé (combats à valider)');
    const unresolved: Computed['unresolved'] = [];
    let rows: CategoryRankingRowDto[];

    if (dto.standings) {
      // Poule : égalités non tranchées par les victoires et la confrontation directe.
      const groups = new Map<number, typeof dto.standings>();
      for (const s of dto.standings) groups.set(s.rank, [...(groups.get(s.rank) ?? []), s]);
      rows = [];
      for (const [rank, group] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
        const tied = group.length > 1 && group.some((s) => s.unresolvedTie);
        const ids = group.map((s) => s.registrationId);
        const decision = tied ? decisions.find((d) => d.length === ids.length && d.every((id) => ids.includes(id))) : undefined;
        if (decision) {
          decision.forEach((id, index) => rows.push({ ...base(id), rank: rank + index, medal: medalForRank(rank + index), tied: true, decidedBy: 'décision de la direction de compétition' }));
        } else {
          const groupIndex = tied ? unresolved.length : null;
          if (tied) unresolved.push(group.map((s) => ({ registrationId: s.registrationId, athleteName: s.athleteName })));
          for (const s of group) rows.push({ ...base(s.registrationId), rank, medal: medalForRank(rank), tied, unresolvedGroup: groupIndex });
        }
      }
      for (const group of unresolved) blockers.push(`Égalité à trancher : ${group.map((g) => g.athleteName).join(', ')}`);
    } else {
      const podium = new Map(dto.podium.map((p) => [p.registrationId, p.rank]));
      rows = dto.entries
        .filter((e) => e.registrationId)
        .map((e) => {
          const rank = podium.get(e.registrationId!) ?? null;
          return { ...base(e.registrationId!), rank, medal: medalForRank(rank), note: rank === null ? (bracket.status === 'COMPLETED' ? 'Éliminé' : 'En compétition') : null };
        })
        .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || a.athleteName.localeCompare(b.athleteName, 'fr'));
      const tiedRanks = new Set(rows.filter((r, i) => r.rank !== null && rows.findIndex((o) => o.rank === r.rank) !== i).map((r) => r.rank));
      for (const row of rows) if (tiedRanks.has(row.rank)) row.tied = true;
    }
    return { rows, blockers, unresolved };
  }

  private async latestPublished(categoryId: string): Promise<PublishedRankingDto | null> {
    const max = await this.prisma.db.ranking.aggregate({ where: { categoryId, scope: 'CATEGORY', isPublished: true }, _max: { version: true } });
    const version = max._max.version;
    if (!version) return null;
    const rows = await this.prisma.db.ranking.findMany({
      where: { categoryId, scope: 'CATEGORY', version },
      include: { registration: { select: REGISTRATION_SELECT }, publishedBy: { select: { displayName: true } } },
      orderBy: [{ rank: 'asc' }],
    });
    return {
      version,
      publishedAt: rows[0]!.publishedAt!.toISOString(),
      publishedByName: rows[0]!.publishedBy?.displayName ?? null,
      rows: rows.map((r) => {
        const details = (r.tieBreakDetails ?? {}) as { tied?: boolean; decidedBy?: string | null };
        return {
          registrationId: r.registrationId!,
          athleteName: r.registration ? athleteName(r.registration.athlete) : '—',
          clubName: r.registration?.club?.name ?? null,
          bibNumber: r.registration?.bibNumber ?? null,
          rank: r.rank,
          medal: r.medal,
          score: decimalToString(r.score),
          tied: details.tied ?? false,
          decidedBy: details.decidedBy ?? null,
          unresolvedGroup: null,
          note: null,
        };
      }),
    };
  }
}
