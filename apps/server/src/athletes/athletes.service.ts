import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import { hasPermission, hasPermissionAnywhere, PERMISSIONS, type PermissionGrant } from '@wcp/shared';
import type { AthleteDto, Paginated } from '@wcp/types';
import type { AthleteInput, ListAthletesQuery, UpdateAthleteInput } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { competitionsWithPermission, fromDateOnly, toDateOnly } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EligibilityService } from '../registrations/eligibility.service.js';

const ATHLETE_INCLUDE = {
  club: { select: { name: true } },
  registrations: { select: { competitionId: true, status: true } },
} as const;
type AthleteRow = Prisma.AthleteGetPayload<{ include: typeof ATHLETE_INCLUDE }>;

/** Champs dont la modification exige de voir les données personnelles. */
const PERSONAL_FIELDS = ['birthDate', 'licenseNumber', 'notes', 'nationality'] as const;

/**
 * Athlètes : annuaire commun à toutes les compétitions.
 *
 * Protection des données (RGPD) :
 *  - la date de naissance complète, la licence et les notes ne sont visibles
 *    qu'avec `athletes.personal_data` (globale, ou dans une compétition où
 *    l'athlète est inscrit) ; sinon seule l'année de naissance est donnée ;
 *  - le journal d'audit, non modifiable, ne contient jamais ces valeurs
 *    (seulement les noms des champs modifiés), pour que l'anonymisation reste
 *    effective ;
 *  - l'anonymisation est irréversible.
 */
@Injectable()
export class AthletesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly eligibility: EligibilityService,
  ) {}

  async list(auth: AuthContext, query: ListAthletesQuery): Promise<Paginated<AthleteDto>> {
    const where: Prisma.AthleteWhereInput = {
      ...this.visibilityFilter(auth.grants),
      ...(query.clubId ? { clubId: query.clubId } : {}),
      ...(query.search
        ? {
            OR: [
              { lastName: { contains: query.search, mode: 'insensitive' } },
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { licenseNumber: { equals: query.search } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.db.athlete.count({ where }),
      this.prisma.db.athlete.findMany({
        where,
        include: ATHLETE_INCLUDE,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return { items: rows.map((row) => this.toDto(row, auth.grants)), total, page: query.page, pageSize: query.pageSize };
  }

  async get(auth: AuthContext, id: string): Promise<AthleteDto> {
    const row = await this.prisma.db.athlete.findFirst({ where: { id, ...this.visibilityFilter(auth.grants) }, include: ATHLETE_INCLUDE });
    if (!row) throw new NotFoundException('Athlète introuvable');
    return this.toDto(row, auth.grants);
  }

  async create(auth: AuthContext, input: AthleteInput, meta: RequestMeta): Promise<AthleteDto> {
    const duplicate = await this.findDuplicate(input);
    if (duplicate) {
      throw new ConflictException(
        `Un athlète identique existe déjà : ${duplicate.lastName.toUpperCase()} ${duplicate.firstName} (même nom, prénom et date de naissance${input.licenseNumber ? ' ou même licence' : ''}).`,
      );
    }
    const row = await this.prisma.db.$transaction(async (tx) => {
      const created = await tx.athlete.create({
        data: {
          firstName: input.firstName,
          lastName: input.lastName,
          birthDate: fromDateOnly(input.birthDate),
          sex: input.sex,
          nationality: input.nationality ?? null,
          country: input.country ?? null,
          clubId: input.clubId ?? null,
          federationId: input.federationId ?? null,
          licenseNumber: input.licenseNumber ?? null,
          level: input.level ?? null,
          administrativeStatus: input.administrativeStatus,
          notes: input.notes ?? null,
        },
        include: ATHLETE_INCLUDE,
      });
      await this.audit.log(
        { action: 'athlete.create', actorUserId: auth.user.id, entityType: 'athlete', entityId: created.id, metadata: { clubId: created.clubId } },
        meta,
        tx,
      );
      return created;
    });
    return this.toDto(row, auth.grants);
  }

  async update(auth: AuthContext, id: string, input: UpdateAthleteInput, meta: RequestMeta): Promise<AthleteDto> {
    const current = await this.prisma.db.athlete.findUnique({ where: { id }, include: ATHLETE_INCLUDE });
    if (!current) throw new NotFoundException('Athlète introuvable');
    if (current.anonymizedAt) throw new ConflictException('Athlète anonymisé : sa fiche ne peut plus être modifiée.');
    const touchesPersonal = PERSONAL_FIELDS.some((field) => input[field] !== undefined);
    if (touchesPersonal && !this.canSeePersonalData(auth.grants, current)) {
      throw new ForbiddenException(`Permission insuffisante (${PERMISSIONS.ATHLETES_PERSONAL_DATA})`);
    }

    const row = await this.prisma.db.$transaction(async (tx) => {
      const updated = await tx.athlete.update({
        where: { id },
        data: {
          ...input,
          birthDate: fromDateOnly(input.birthDate),
        },
        include: ATHLETE_INCLUDE,
      });
      // La date de naissance ou le sexe changent l'éligibilité : on recontrôle
      // chaque inscription active et on refuse la correction si l'une devient
      // invalide (l'utilisateur doit d'abord changer de catégorie).
      if (input.birthDate !== undefined || input.sex !== undefined) {
        await this.recheckRegistrations(tx, updated);
      }
      await this.audit.log(
        { action: 'athlete.update', actorUserId: auth.user.id, entityType: 'athlete', entityId: id, metadata: { fields: Object.keys(input) } },
        meta,
        tx,
      );
      return updated;
    });
    return this.toDto(row, auth.grants);
  }

  async anonymize(auth: AuthContext, id: string, meta: RequestMeta): Promise<AthleteDto> {
    const current = await this.prisma.db.athlete.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Athlète introuvable');
    if (current.anonymizedAt) throw new ConflictException('Cet athlète est déjà anonymisé.');
    const year = current.birthDate.getUTCFullYear();
    const row = await this.prisma.db.$transaction(async (tx) => {
      await tx.athleteDocument.deleteMany({ where: { athleteId: id } });
      const updated = await tx.athlete.update({
        where: { id },
        data: {
          firstName: 'Athlète',
          lastName: `anonyme ${id.slice(-6).toUpperCase()}`,
          // L'année est conservée (catégories d'âge des résultats passés).
          birthDate: new Date(Date.UTC(year, 0, 1)),
          licenseNumber: null,
          photoPath: null,
          notes: null,
          nationality: null,
          anonymizedAt: new Date(),
        },
        include: ATHLETE_INCLUDE,
      });
      await this.audit.log(
        { action: 'athlete.anonymize', actorUserId: auth.user.id, entityType: 'athlete', entityId: id },
        meta,
        tx,
      );
      return updated;
    });
    return this.toDto(row, auth.grants);
  }

  /** Athlète identique : même licence, ou mêmes nom, prénom et date de naissance. */
  findDuplicate(
    input: { firstName: string; lastName: string; birthDate: string; licenseNumber?: string | null },
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma.db;
    return db.athlete.findFirst({
      where: {
        anonymizedAt: null,
        OR: [
          ...(input.licenseNumber ? [{ licenseNumber: input.licenseNumber }] : []),
          {
            lastName: { equals: input.lastName, mode: 'insensitive' },
            firstName: { equals: input.firstName, mode: 'insensitive' },
            birthDate: fromDateOnly(input.birthDate),
          },
        ],
      },
    });
  }

  private async recheckRegistrations(
    tx: Prisma.TransactionClient,
    athlete: { id: string; birthDate: Date; sex: 'MALE' | 'FEMALE' },
  ): Promise<void> {
    const registrations = await tx.registration.findMany({
      where: { athleteId: athlete.id, status: { in: ['PENDING', 'VALIDATED'] }, categoryId: { not: null } },
      include: { competition: { select: { status: true } } },
    });
    for (const registration of registrations) {
      if (['FINISHED', 'ARCHIVED'].includes(registration.competition.status)) continue;
      const competition = await this.eligibility.competitionRules(registration.competitionId, tx);
      const category = await this.eligibility.loadCategory(registration.competitionId, registration.categoryId!, tx);
      const result = this.eligibility.check(athlete, category, competition);
      if (result.errors.length > 0) {
        throw new ConflictException(
          `Correction refusée : l'inscription en « ${category.name} » (${competition.name}) deviendrait invalide — ${result.errors.join(' ; ')}. Changez d'abord de catégorie.`,
        );
      }
      await tx.registration.update({ where: { id: registration.id }, data: { ageAtReference: result.age } });
    }
  }

  /** Qui voit quels athlètes : tous, ou ceux inscrits dans ses compétitions. */
  private visibilityFilter(grants: readonly PermissionGrant[]): Prisma.AthleteWhereInput {
    if (hasPermission(grants, PERMISSIONS.ATHLETES_READ, {}) || hasPermissionAnywhere(grants, PERMISSIONS.ATHLETES_MANAGE)) {
      return {};
    }
    const competitions = competitionsWithPermission(grants, PERMISSIONS.ATHLETES_READ);
    if (competitions === 'ALL') return {};
    return { registrations: { some: { competitionId: { in: competitions } } } };
  }

  private canSeePersonalData(grants: readonly PermissionGrant[], athlete: Pick<AthleteRow, 'registrations'>): boolean {
    const competitions = competitionsWithPermission(grants, PERMISSIONS.ATHLETES_PERSONAL_DATA);
    if (competitions === 'ALL') return true;
    return athlete.registrations.some((r) => competitions.includes(r.competitionId));
  }

  toDto(row: AthleteRow, grants: readonly PermissionGrant[]): AthleteDto {
    const visible = this.canSeePersonalData(grants, row);
    return {
      id: row.id,
      firstName: row.firstName,
      lastName: row.lastName,
      birthDate: visible ? toDateOnly(row.birthDate) : null,
      birthYear: row.birthDate.getUTCFullYear(),
      sex: row.sex,
      nationality: visible ? row.nationality : null,
      country: row.country,
      clubId: row.clubId,
      clubName: row.club?.name ?? null,
      federationId: row.federationId,
      licenseNumber: visible ? row.licenseNumber : null,
      level: row.level,
      administrativeStatus: row.administrativeStatus,
      notes: visible ? row.notes : null,
      anonymized: row.anonymizedAt !== null,
      personalDataVisible: visible,
      registrationCount: row.registrations.filter((r) => r.status !== 'CANCELLED').length,
    };
  }
}
