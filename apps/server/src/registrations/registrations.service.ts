import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import { checkWeight } from '@wcp/rules-engine';
import type { Paginated, RegistrationDto, RegistrationStatus, WeighInDto } from '@wcp/types';
import type { CreateRegistrationInput, ListRegistrationsQuery, UpdateRegistrationInput } from '@wcp/validation';

import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { assertCompetitionEditable, decimalToString } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type CategoryWithRefs, type CompetitionRules, EligibilityService, weightBounds } from './eligibility.service.js';

const REGISTRATION_STATUS_LABELS: Record<RegistrationStatus, string> = {
  PENDING: 'à valider',
  VALIDATED: 'validée',
  REJECTED: 'refusée',
  CANCELLED: 'annulée',
};

export const WEIGH_IN_INCLUDE = {
  athlete: { select: { firstName: true, lastName: true } },
  officer: { select: { displayName: true } },
  reweighAuthorizedBy: { select: { displayName: true } },
  plannedWeightCategory: true,
  validatedWeightCategory: { select: { name: true } },
} as const;
type WeighInRow = Prisma.WeighInGetPayload<{ include: typeof WEIGH_IN_INCLUDE }>;

const REGISTRATION_INCLUDE = {
  athlete: { select: { firstName: true, lastName: true, sex: true, birthDate: true } },
  club: { select: { name: true } },
  category: { select: { code: true, name: true } },
  validatedBy: { select: { displayName: true } },
  weighIns: { include: WEIGH_IN_INCLUDE, orderBy: { attemptNumber: 'desc' as const }, take: 1 },
} as const;
type RegistrationRow = Prisma.RegistrationGetPayload<{ include: typeof REGISTRATION_INCLUDE }>;

/** Statuts de compétition où l'on peut encore inscrire. */
const OPEN_FOR_REGISTRATION = ['PREPARATION', 'REGISTRATION_OPEN'];

export function athleteName(athlete: { firstName: string; lastName: string }): string {
  return `${athlete.lastName.toUpperCase()} ${athlete.firstName}`;
}

/** Explication lisible d'une pesée, recalculée avec le règlement de la compétition. */
export function weighInDetail(row: WeighInRow, competition: CompetitionRules | null): string | null {
  const rules = competition?.rules.SANDA?.weighIn;
  if (!rules || !row.plannedWeightCategory) return null;
  const measured = decimalToString(row.measuredWeightKg)!;
  const check = checkWeight(measured, weightBounds(row.plannedWeightCategory), rules);
  if (check.compliant) return `Conforme à « ${row.plannedWeightCategory.name} »`;
  return `${check.reason === 'TOO_HEAVY' ? 'Trop lourd' : 'Trop léger'} pour « ${row.plannedWeightCategory.name} » (limite ${check.limitKg} kg)`;
}

export function weighInDto(row: WeighInRow, competition: CompetitionRules | null): WeighInDto {
  return {
    id: row.id,
    registrationId: row.registrationId,
    athleteName: athleteName(row.athlete),
    measuredWeightKg: decimalToString(row.measuredWeightKg)!,
    measuredAt: row.measuredAt.toISOString(),
    officerName: row.officer.displayName,
    attemptNumber: row.attemptNumber,
    result: row.result,
    detail: weighInDetail(row, competition),
    plannedWeightCategoryName: row.plannedWeightCategory?.name ?? null,
    validatedWeightCategoryName: row.validatedWeightCategory?.name ?? null,
    reweighAuthorizedByName: row.reweighAuthorizedBy?.displayName ?? null,
    notes: row.notes,
  };
}

@Injectable()
export class RegistrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly eligibility: EligibilityService,
  ) {}

  async list(competitionId: string, query: ListRegistrationsQuery): Promise<Paginated<RegistrationDto>> {
    const competition = await this.eligibility.competitionRules(competitionId);
    const search = query.search?.trim();
    const where: Prisma.RegistrationWhereInput = {
      competitionId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.discipline ? { discipline: query.discipline } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.clubId ? { clubId: query.clubId } : {}),
      ...(query.weighInStatus ? { weighInStatus: query.weighInStatus } : {}),
      ...(search
        ? {
            OR: [
              { bibNumber: search },
              { athlete: { lastName: { contains: search, mode: 'insensitive' } } },
              { athlete: { firstName: { contains: search, mode: 'insensitive' } } },
              { club: { name: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.db.registration.count({ where }),
      this.prisma.db.registration.findMany({
        where,
        include: REGISTRATION_INCLUDE,
        orderBy: [{ category: { sortOrder: 'asc' } }, { category: { code: 'asc' } }, { athlete: { lastName: 'asc' } }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return { items: rows.map((row) => this.toDto(row, competition)), total, page: query.page, pageSize: query.pageSize };
  }

  async get(competitionId: string, id: string): Promise<RegistrationDto> {
    const competition = await this.eligibility.competitionRules(competitionId);
    return this.toDto(await this.find(competitionId, id), competition);
  }

  async create(auth: AuthContext, competitionId: string, input: CreateRegistrationInput, meta: RequestMeta): Promise<RegistrationDto> {
    const competition = await this.eligibility.competitionRules(competitionId);
    this.assertOpen(competition);
    const athlete = await this.prisma.db.athlete.findUnique({ where: { id: input.athleteId } });
    if (!athlete) throw new NotFoundException('Athlète introuvable');
    if (athlete.anonymizedAt) throw new ConflictException('Un athlète anonymisé ne peut pas être inscrit');
    const category = await this.eligibility.loadCategory(competitionId, input.categoryId);
    const result = this.eligibility.check(athlete, category, competition, input.declaredWeightKg);
    if (result.errors.length > 0) throw new ConflictException(`Inscription refusée : ${result.errors.join(' ; ')}`);

    const existing = await this.prisma.db.registration.findFirst({
      where: { competitionId, athleteId: athlete.id, categoryId: category.id },
    });
    if (existing) {
      throw new ConflictException(
        existing.status === 'CANCELLED' || existing.status === 'REJECTED'
          ? 'Cet athlète a déjà une inscription annulée ou refusée dans cette catégorie : réactivez-la.'
          : 'Cet athlète est déjà inscrit dans cette catégorie.',
      );
    }

    const id = await this.prisma.db.$transaction(async (tx) => {
      const created = await this.insert(tx, auth, competition, athlete, category, {
        declaredWeightKg: input.declaredWeightKg ?? null,
        feeAmountCents: input.feeAmountCents ?? null,
        notes: input.notes ?? null,
        age: result.age,
      });
      await this.audit.log(
        {
          action: 'registration.create',
          actorUserId: auth.user.id,
          entityType: 'registration',
          entityId: created.id,
          competitionId,
          metadata: { athleteId: athlete.id, categoryId: category.id, bibNumber: created.bibNumber },
        },
        meta,
        tx,
      );
      return created.id;
    });
    return { ...(await this.get(competitionId, id)), warnings: result.warnings };
  }

  /**
   * Insère une inscription et attribue le dossard. Un verrou transactionnel
   * par compétition évite que deux saisies simultanées obtiennent le même
   * numéro ; un athlète déjà inscrit garde son dossard.
   */
  async insert(
    tx: Prisma.TransactionClient,
    auth: AuthContext,
    competition: CompetitionRules,
    athlete: { id: string; clubId: string | null },
    category: CategoryWithRefs,
    data: { declaredWeightKg: string | null; feeAmountCents: number | null; notes: string | null; age: number | null },
  ) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${competition.id}))`;
    const sameAthlete = await tx.registration.findFirst({
      where: { competitionId: competition.id, athleteId: athlete.id, bibNumber: { not: null } },
      select: { bibNumber: true },
    });
    let bibNumber = sameAthlete?.bibNumber ?? null;
    if (!bibNumber) {
      const [row] = await tx.$queryRaw<{ max: number | null }[]>`
        SELECT max(bib_number::int) AS max FROM registrations
        WHERE competition_id = ${competition.id}::uuid AND bib_number ~ '^[0-9]{1,9}$'`;
      bibNumber = String((row?.max ?? 0) + 1);
    }
    return tx.registration.create({
      data: {
        competitionId: competition.id,
        athleteId: athlete.id,
        categoryId: category.id,
        clubId: athlete.clubId,
        discipline: category.discipline,
        weighInStatus: category.discipline === 'SANDA' ? 'PENDING' : 'NOT_REQUIRED',
        paymentStatus: data.feeAmountCents ? 'DUE' : 'NOT_REQUIRED',
        feeAmountCents: data.feeAmountCents,
        bibNumber,
        ageAtReference: data.age,
        declaredWeightKg: data.declaredWeightKg,
        notes: data.notes,
        registeredById: auth.user.id,
      },
    });
  }

  async update(auth: AuthContext, competitionId: string, id: string, input: UpdateRegistrationInput, meta: RequestMeta): Promise<RegistrationDto> {
    const competition = await this.eligibility.competitionRules(competitionId);
    assertCompetitionEditable(competition);
    const current = await this.find(competitionId, id);
    if (current.status === 'CANCELLED' || current.status === 'REJECTED') {
      throw new ConflictException('Inscription annulée ou refusée : réactivez-la avant de la modifier.');
    }
    let warnings: string[] = [];
    let categoryChange: { age: number | null; weighInStatus: RegistrationRow['weighInStatus'] } | null = null;

    if (input.categoryId && input.categoryId !== current.categoryId) {
      const category = await this.eligibility.loadCategory(competitionId, input.categoryId);
      if (category.discipline !== current.discipline) {
        throw new ConflictException('Le changement de catégorie doit rester dans la même discipline : créez une autre inscription.');
      }
      const duplicate = await this.prisma.db.registration.findFirst({
        where: { competitionId, athleteId: current.athleteId, categoryId: category.id, id: { not: id } },
      });
      if (duplicate) throw new ConflictException('Cet athlète a déjà une inscription dans cette catégorie.');
      const athlete = { birthDate: current.athlete.birthDate, sex: current.athlete.sex };
      const result = this.eligibility.check(athlete, category, competition, input.declaredWeightKg ?? decimalToString(current.declaredWeightKg));
      if (result.errors.length > 0) throw new ConflictException(`Changement refusé : ${result.errors.join(' ; ')}`);
      warnings = result.warnings;
      categoryChange = { age: result.age, weighInStatus: this.weighInStatusFor(current, category, competition) };
    }

    await this.prisma.db.$transaction(async (tx) => {
      await tx.registration.update({
        where: { id },
        data: {
          categoryId: input.categoryId,
          declaredWeightKg: input.declaredWeightKg,
          feeAmountCents: input.feeAmountCents,
          paymentStatus: input.paymentStatus,
          administrativeStatus: input.administrativeStatus,
          notes: input.notes,
          ...(categoryChange ? { ageAtReference: categoryChange.age, weighInStatus: categoryChange.weighInStatus } : {}),
        },
      });
      await this.audit.log(
        {
          action: categoryChange ? 'registration.category_change' : 'registration.update',
          actorUserId: auth.user.id,
          entityType: 'registration',
          entityId: id,
          competitionId,
          before: categoryChange ? { categoryId: current.categoryId, weighInStatus: current.weighInStatus } : undefined,
          after: categoryChange ? { categoryId: input.categoryId, weighInStatus: categoryChange.weighInStatus } : undefined,
          metadata: { fields: Object.keys(input) },
        },
        meta,
        tx,
      );
    });
    return { ...(await this.get(competitionId, id)), warnings };
  }

  async changeStatus(
    auth: AuthContext,
    competitionId: string,
    id: string,
    target: RegistrationStatus,
    reason: string | undefined,
    meta: RequestMeta,
  ): Promise<RegistrationDto> {
    const competition = await this.eligibility.competitionRules(competitionId);
    assertCompetitionEditable(competition);
    const current = await this.find(competitionId, id);
    const allowed: Record<RegistrationStatus, RegistrationStatus[]> = {
      PENDING: ['VALIDATED', 'REJECTED', 'CANCELLED'],
      VALIDATED: ['PENDING', 'CANCELLED'],
      REJECTED: ['PENDING'],
      CANCELLED: ['PENDING'],
    };
    if (!allowed[current.status].includes(target)) {
      throw new ConflictException(
        `Passage impossible de « ${REGISTRATION_STATUS_LABELS[current.status]} » à « ${REGISTRATION_STATUS_LABELS[target]} »`,
      );
    }
    // Réactiver = refaire les contrôles (le règlement ou la fiche ont pu changer).
    if (target === 'PENDING' && (current.status === 'CANCELLED' || current.status === 'REJECTED') && current.categoryId) {
      const category = await this.eligibility.loadCategory(competitionId, current.categoryId);
      const result = this.eligibility.check(current.athlete, category, competition);
      if (result.errors.length > 0) throw new ConflictException(`Réactivation refusée : ${result.errors.join(' ; ')}`);
    }
    const now = new Date();
    await this.prisma.db.$transaction(async (tx) => {
      await tx.registration.update({
        where: { id },
        data: {
          status: target,
          validatedById: target === 'VALIDATED' ? auth.user.id : target === 'PENDING' ? null : undefined,
          validatedAt: target === 'VALIDATED' ? now : target === 'PENDING' ? null : undefined,
          cancelledAt: target === 'CANCELLED' ? now : target === 'PENDING' ? null : undefined,
        },
      });
      await this.audit.log(
        {
          action: `registration.${target.toLowerCase()}`,
          actorUserId: auth.user.id,
          entityType: 'registration',
          entityId: id,
          competitionId,
          before: { status: current.status },
          after: { status: target },
          metadata: reason ? { reason } : undefined,
        },
        meta,
        tx,
      );
    });
    return this.get(competitionId, id);
  }

  /** Statut de pesée après un changement de catégorie : la dernière pesée est rejugée. */
  private weighInStatusFor(current: RegistrationRow, category: CategoryWithRefs, competition: CompetitionRules): RegistrationRow['weighInStatus'] {
    if (category.discipline !== 'SANDA') return 'NOT_REQUIRED';
    const last = current.weighIns[0];
    const rules = competition.rules.SANDA?.weighIn;
    if (!last || !rules || !category.weightCategory) return 'PENDING';
    const check = checkWeight(decimalToString(last.measuredWeightKg)!, weightBounds(category.weightCategory), rules);
    return check.compliant ? 'PASSED' : 'FAILED';
  }

  assertOpen(competition: { status: string }): void {
    assertCompetitionEditable(competition);
    if (!OPEN_FOR_REGISTRATION.includes(competition.status)) {
      throw new ConflictException('Les inscriptions sont fermées pour cette compétition.');
    }
  }

  private async find(competitionId: string, id: string): Promise<RegistrationRow> {
    const row = await this.prisma.db.registration.findFirst({ where: { id, competitionId }, include: REGISTRATION_INCLUDE });
    if (!row) throw new NotFoundException('Inscription introuvable');
    return row;
  }

  private toDto(row: RegistrationRow, competition: CompetitionRules): RegistrationDto {
    const last = row.weighIns[0];
    return {
      id: row.id,
      competitionId: row.competitionId,
      athleteId: row.athleteId,
      athleteName: athleteName(row.athlete),
      athleteSex: row.athlete.sex,
      birthYear: row.athlete.birthDate.getUTCFullYear(),
      clubId: row.clubId,
      clubName: row.club?.name ?? null,
      categoryId: row.categoryId,
      categoryCode: row.category?.code ?? null,
      categoryName: row.category?.name ?? null,
      discipline: row.discipline,
      status: row.status,
      administrativeStatus: row.administrativeStatus,
      weighInStatus: row.weighInStatus,
      paymentStatus: row.paymentStatus,
      feeAmountCents: row.feeAmountCents,
      bibNumber: row.bibNumber,
      ageAtReference: row.ageAtReference,
      declaredWeightKg: decimalToString(row.declaredWeightKg),
      notes: row.notes,
      validatedAt: row.validatedAt?.toISOString() ?? null,
      validatedByName: row.validatedBy?.displayName ?? null,
      cancelledAt: row.cancelledAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      lastWeighIn: last ? weighInDto(last, competition) : null,
    };
  }
}
