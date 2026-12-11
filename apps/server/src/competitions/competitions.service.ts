import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import { COMPETITION_STATUS_LABELS, hasPermission, PERMISSIONS } from '@wcp/shared';
import type { CompetitionDto, CompetitionStatus, Discipline, Paginated } from '@wcp/types';
import type {
  CreateCompetitionInput,
  DuplicateCompetitionInput,
  ListCompetitionsQuery,
  UpdateCompetitionInput,
} from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import {
  assertCompetitionEditable,
  competitionsWithPermission,
  fromDateOnly,
  toDateOnly,
} from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';

const COMPETITION_INCLUDE = {
  federation: { select: { name: true } },
  taoluRuleVersion: { select: { id: true, version: true, status: true, ruleSet: { select: { name: true } } } },
  sandaRuleVersion: { select: { id: true, version: true, status: true, ruleSet: { select: { name: true } } } },
  _count: { select: { arenas: true, categories: true, registrations: true } },
} as const;

type CompetitionRow = Prisma.CompetitionGetPayload<{ include: typeof COMPETITION_INCLUDE }>;

/**
 * Cycle de vie d'une compétition. Les retours en arrière d'une étape sont
 * permis (rouvrir les inscriptions, rouvrir une compétition terminée), sauf
 * depuis l'archivage, définitif.
 */
export const STATUS_TRANSITIONS: Record<CompetitionStatus, CompetitionStatus[]> = {
  PREPARATION: ['REGISTRATION_OPEN'],
  REGISTRATION_OPEN: ['PREPARATION', 'REGISTRATION_CLOSED'],
  REGISTRATION_CLOSED: ['REGISTRATION_OPEN', 'IN_PROGRESS'],
  IN_PROGRESS: ['REGISTRATION_CLOSED', 'FINISHED'],
  FINISHED: ['IN_PROGRESS', 'ARCHIVED'],
  ARCHIVED: [],
};

const DISCIPLINE_LABELS: Record<Discipline, string> = { TAOLU: 'Taolu', SANDA: 'Sanda' };

@Injectable()
export class CompetitionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // -------------------------------------------------------------------------
  // Lecture
  // -------------------------------------------------------------------------

  async list(auth: AuthContext, query: ListCompetitionsQuery): Promise<Paginated<CompetitionDto>> {
    const visible = competitionsWithPermission(auth.grants, PERMISSIONS.COMPETITIONS_READ);
    const where: Prisma.CompetitionWhereInput = {
      ...(visible === 'ALL' ? {} : { id: { in: visible } }),
      ...(query.includeArchived ? {} : { status: { not: 'ARCHIVED' } }),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { city: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.db.competition.count({ where }),
      this.prisma.db.competition.findMany({
        where,
        include: COMPETITION_INCLUDE,
        orderBy: [{ startDate: 'desc' }, { name: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    const items = await Promise.all(rows.map((row) => this.toDto(row)));
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  async get(id: string): Promise<CompetitionDto> {
    return this.toDto(await this.findOrThrow(id));
  }

  async findOrThrow(id: string): Promise<CompetitionRow> {
    const row = await this.prisma.db.competition.findUnique({ where: { id }, include: COMPETITION_INCLUDE });
    if (!row) throw new NotFoundException('Compétition introuvable');
    return row;
  }

  // -------------------------------------------------------------------------
  // Écriture
  // -------------------------------------------------------------------------

  async create(auth: AuthContext, input: CreateCompetitionInput, meta: RequestMeta): Promise<CompetitionDto> {
    await this.assertRuleVersions(input.disciplines, input.taoluRuleVersionId, input.sandaRuleVersionId);
    const created = await this.prisma.db.$transaction(async (tx) => {
      const competition = await tx.competition.create({
        data: {
          name: input.name,
          organizerName: input.organizerName,
          federationId: input.federationId ?? null,
          country: input.country,
          city: input.city,
          address: input.address ?? null,
          startDate: fromDateOnly(input.startDate),
          endDate: fromDateOnly(input.endDate),
          ageReferenceDate: fromDateOnly(input.ageReferenceDate),
          disciplines: input.disciplines,
          taoluRuleVersionId: input.disciplines.includes('TAOLU') ? (input.taoluRuleVersionId ?? null) : null,
          sandaRuleVersionId: input.disciplines.includes('SANDA') ? (input.sandaRuleVersionId ?? null) : null,
          createdById: auth.user.id,
        },
      });
      await this.audit.log(
        {
          action: 'competition.create',
          actorUserId: auth.user.id,
          entityType: 'competition',
          entityId: competition.id,
          competitionId: competition.id,
          after: { name: competition.name, startDate: input.startDate, disciplines: input.disciplines },
        },
        meta,
        tx,
      );
      return competition;
    });
    return this.get(created.id);
  }

  async update(auth: AuthContext, id: string, input: UpdateCompetitionInput, meta: RequestMeta): Promise<CompetitionDto> {
    const current = await this.findOrThrow(id);
    assertCompetitionEditable(current);

    const disciplines = input.disciplines ?? (current.disciplines as Discipline[]);
    const taoluId = input.taoluRuleVersionId !== undefined ? input.taoluRuleVersionId : current.taoluRuleVersionId;
    const sandaId = input.sandaRuleVersionId !== undefined ? input.sandaRuleVersionId : current.sandaRuleVersionId;
    await this.assertRuleVersions(disciplines, taoluId, sandaId);

    const start = input.startDate ?? toDateOnly(current.startDate);
    const end = input.endDate ?? toDateOnly(current.endDate);
    if (end < start) throw new BadRequestException('La date de fin précède la date de début');

    // Changer de règlement ou de date de référence change les âges calculés :
    // interdit dès qu'il existe des inscriptions dans la discipline concernée.
    const changedDisciplines: Discipline[] = [];
    if (taoluId !== current.taoluRuleVersionId) changedDisciplines.push('TAOLU');
    if (sandaId !== current.sandaRuleVersionId) changedDisciplines.push('SANDA');
    if (input.ageReferenceDate && input.ageReferenceDate !== toDateOnly(current.ageReferenceDate)) {
      changedDisciplines.push('TAOLU', 'SANDA');
    }
    const removed = (current.disciplines as Discipline[]).filter((d) => !disciplines.includes(d));
    const sensitive = [...new Set([...changedDisciplines, ...removed])];
    if (sensitive.length > 0) {
      const registrations = await this.prisma.db.registration.count({
        where: { competitionId: id, discipline: { in: sensitive }, status: { not: 'CANCELLED' } },
      });
      if (registrations > 0) {
        throw new ConflictException(
          'Des inscriptions existent déjà : le règlement, la date de référence de l’âge et les disciplines ne peuvent plus changer.',
        );
      }
    }

    await this.prisma.db.$transaction(async (tx) => {
      await tx.competition.update({
        where: { id },
        data: {
          name: input.name,
          organizerName: input.organizerName,
          federationId: input.federationId,
          country: input.country,
          city: input.city,
          address: input.address,
          startDate: fromDateOnly(input.startDate),
          endDate: fromDateOnly(input.endDate),
          ageReferenceDate: fromDateOnly(input.ageReferenceDate),
          disciplines,
          taoluRuleVersionId: disciplines.includes('TAOLU') ? (taoluId ?? null) : null,
          sandaRuleVersionId: disciplines.includes('SANDA') ? (sandaId ?? null) : null,
        },
      });
      await this.audit.log(
        {
          action: 'competition.update',
          actorUserId: auth.user.id,
          entityType: 'competition',
          entityId: id,
          competitionId: id,
          metadata: { fields: Object.keys(input) },
        },
        meta,
        tx,
      );
    });
    return this.get(id);
  }

  async changeStatus(auth: AuthContext, id: string, status: CompetitionStatus, meta: RequestMeta): Promise<CompetitionDto> {
    const current = await this.findOrThrow(id);
    const from = current.status as CompetitionStatus;
    if (from === status) return this.toDto(current);
    if (!STATUS_TRANSITIONS[from].includes(status)) {
      throw new ConflictException(
        `Passage impossible de « ${COMPETITION_STATUS_LABELS[from]} » à « ${COMPETITION_STATUS_LABELS[status]} »`,
      );
    }
    // Clôturer et archiver relèvent d'une permission dédiée (sensible).
    const closing = status === 'FINISHED' || status === 'ARCHIVED';
    if (closing && !hasPermission(auth.grants, PERMISSIONS.COMPETITIONS_ARCHIVE, { competitionId: id })) {
      throw new ForbiddenException(`Permission insuffisante (${PERMISSIONS.COMPETITIONS_ARCHIVE})`);
    }
    if (status === 'REGISTRATION_OPEN') {
      const blockers = await this.openingBlockers(current);
      if (blockers.length > 0) {
        throw new ConflictException(`Impossible d'ouvrir les inscriptions : ${blockers.join(' ; ')}`);
      }
    }

    const now = new Date();
    await this.prisma.db.$transaction(async (tx) => {
      await tx.competition.update({
        where: { id },
        data: {
          status,
          closedAt: status === 'FINISHED' ? now : status === 'IN_PROGRESS' ? null : undefined,
          archivedAt: status === 'ARCHIVED' ? now : undefined,
        },
      });
      await this.audit.log(
        {
          action: status === 'ARCHIVED' ? 'competition.archive' : 'competition.status_change',
          actorUserId: auth.user.id,
          entityType: 'competition',
          entityId: id,
          competitionId: id,
          before: { status: from },
          after: { status },
        },
        meta,
        tx,
      );
    });
    return this.get(id);
  }

  /**
   * Duplique la structure d'une compétition (aires, catégories d'âge, de poids
   * et de compétition, paramètres), sans athlètes ni inscriptions.
   */
  async duplicate(auth: AuthContext, sourceId: string, input: DuplicateCompetitionInput, meta: RequestMeta): Promise<CompetitionDto> {
    const source = await this.prisma.db.competition.findUnique({
      where: { id: sourceId },
      include: { arenas: true, ageCategories: true, weightCategories: true, categories: true, settings: true },
    });
    if (!source) throw new NotFoundException('Compétition introuvable');

    const createdId = await this.prisma.db.$transaction(async (tx) => {
      const copy = await tx.competition.create({
        data: {
          name: input.name,
          organizerName: source.organizerName,
          federationId: source.federationId,
          country: source.country,
          city: source.city,
          address: source.address,
          startDate: fromDateOnly(input.startDate),
          endDate: fromDateOnly(input.endDate),
          ageReferenceDate: fromDateOnly(input.ageReferenceDate),
          disciplines: source.disciplines,
          taoluRuleVersionId: source.taoluRuleVersionId,
          sandaRuleVersionId: source.sandaRuleVersionId,
          duplicatedFromId: source.id,
          createdById: auth.user.id,
        },
      });
      for (const arena of source.arenas) {
        await tx.arena.create({
          data: { competitionId: copy.id, number: arena.number, name: arena.name, color: arena.color },
        });
      }
      const ageIds = new Map<string, string>();
      for (const age of source.ageCategories) {
        const created = await tx.ageCategory.create({
          data: {
            competitionId: copy.id,
            ruleVersionId: age.ruleVersionId,
            discipline: age.discipline,
            code: age.code,
            name: age.name,
            sex: age.sex,
            minAge: age.minAge,
            maxAge: age.maxAge,
            sortOrder: age.sortOrder,
          },
        });
        ageIds.set(age.id, created.id);
      }
      const weightIds = new Map<string, string>();
      for (const weight of source.weightCategories) {
        const created = await tx.weightCategory.create({
          data: {
            competitionId: copy.id,
            ruleVersionId: weight.ruleVersionId,
            ageCategoryId: weight.ageCategoryId ? (ageIds.get(weight.ageCategoryId) ?? null) : null,
            code: weight.code,
            name: weight.name,
            sex: weight.sex,
            minWeightKg: weight.minWeightKg,
            maxWeightKg: weight.maxWeightKg,
            isFederalException: weight.isFederalException,
            notes: weight.notes,
            sortOrder: weight.sortOrder,
          },
        });
        weightIds.set(weight.id, created.id);
      }
      for (const category of source.categories) {
        await tx.category.create({
          data: {
            competitionId: copy.id,
            discipline: category.discipline,
            code: category.code,
            name: category.name,
            sex: category.sex,
            ageCategoryId: category.ageCategoryId ? (ageIds.get(category.ageCategoryId) ?? null) : null,
            weightCategoryId: category.weightCategoryId ? (weightIds.get(category.weightCategoryId) ?? null) : null,
            taoluEvent: category.taoluEvent,
            weapon: category.weapon,
            level: category.level,
            technicalCategory: category.technicalCategory,
            bracketFormat: category.bracketFormat,
            sortOrder: category.sortOrder,
          },
        });
      }
      for (const setting of source.settings) {
        await tx.competitionSetting.create({
          data: { competitionId: copy.id, key: setting.key, value: setting.value as Prisma.InputJsonValue },
        });
      }
      await this.audit.log(
        {
          action: 'competition.duplicate',
          actorUserId: auth.user.id,
          entityType: 'competition',
          entityId: copy.id,
          competitionId: copy.id,
          metadata: {
            sourceId: source.id,
            arenas: source.arenas.length,
            ageCategories: source.ageCategories.length,
            weightCategories: source.weightCategories.length,
            categories: source.categories.length,
          },
        },
        meta,
        tx,
      );
      return copy.id;
    });
    return this.get(createdId);
  }

  // -------------------------------------------------------------------------
  // Règles internes
  // -------------------------------------------------------------------------

  /** Un règlement attaché doit être validé et de la bonne discipline. */
  private async assertRuleVersions(
    disciplines: readonly Discipline[],
    taoluId: string | null | undefined,
    sandaId: string | null | undefined,
  ): Promise<void> {
    const checks: [Discipline, string | null | undefined][] = [
      ['TAOLU', taoluId],
      ['SANDA', sandaId],
    ];
    for (const [discipline, versionId] of checks) {
      if (!versionId || !disciplines.includes(discipline)) continue;
      const version = await this.prisma.db.ruleVersion.findUnique({
        where: { id: versionId },
        select: { status: true, ruleSet: { select: { discipline: true } } },
      });
      if (!version) throw new BadRequestException(`Règlement ${DISCIPLINE_LABELS[discipline]} introuvable`);
      if (version.ruleSet.discipline !== discipline) {
        throw new BadRequestException(`Le règlement choisi n'est pas un règlement ${DISCIPLINE_LABELS[discipline]}`);
      }
      if (version.status !== 'VALIDATED') {
        throw new BadRequestException(`Le règlement ${DISCIPLINE_LABELS[discipline]} doit être une version validée`);
      }
    }
  }

  async openingBlockers(competition: CompetitionRow): Promise<string[]> {
    const blockers: string[] = [];
    if (!competition.ageReferenceDate) blockers.push("date de référence de l'âge non définie");
    for (const discipline of competition.disciplines as Discipline[]) {
      const version = discipline === 'TAOLU' ? competition.taoluRuleVersion : competition.sandaRuleVersion;
      if (!version) blockers.push(`aucun règlement ${DISCIPLINE_LABELS[discipline]} validé n'est choisi`);
      else if (version.status !== 'VALIDATED') blockers.push(`le règlement ${DISCIPLINE_LABELS[discipline]} n'est plus valide`);
      const categories = await this.prisma.db.category.count({ where: { competitionId: competition.id, discipline } });
      if (categories === 0) blockers.push(`aucune catégorie ${DISCIPLINE_LABELS[discipline]}`);
    }
    return blockers;
  }

  private async toDto(row: CompetitionRow): Promise<CompetitionDto> {
    const ref = (v: CompetitionRow['taoluRuleVersion']) =>
      v ? { id: v.id, ruleSetName: v.ruleSet.name, version: v.version } : null;
    const status = row.status as CompetitionStatus;
    return {
      id: row.id,
      name: row.name,
      organizerName: row.organizerName,
      federationId: row.federationId,
      federationName: row.federation?.name ?? null,
      country: row.country,
      city: row.city,
      address: row.address,
      startDate: toDateOnly(row.startDate),
      endDate: toDateOnly(row.endDate),
      ageReferenceDate: toDateOnly(row.ageReferenceDate),
      disciplines: row.disciplines as Discipline[],
      status,
      taoluRuleVersion: ref(row.taoluRuleVersion),
      sandaRuleVersion: ref(row.sandaRuleVersion),
      duplicatedFromId: row.duplicatedFromId,
      closedAt: row.closedAt?.toISOString() ?? null,
      archivedAt: row.archivedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      counts: { arenas: row._count.arenas, categories: row._count.categories, registrations: row._count.registrations },
      allowedTransitions: STATUS_TRANSITIONS[status],
      openingBlockers: status === 'PREPARATION' ? await this.openingBlockers(row) : [],
    };
  }
}
