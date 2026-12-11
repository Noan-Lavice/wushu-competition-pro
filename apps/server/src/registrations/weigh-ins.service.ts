import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { checkWeight } from '@wcp/rules-engine';
import { hasPermission, PERMISSIONS } from '@wcp/shared';
import type { Paginated, RegistrationDto, WeighInDto } from '@wcp/types';
import type { ListWeighInsQuery, RecordWeighInInput } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { assertCompetitionEditable } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EligibilityService, weightBounds } from './eligibility.service.js';
import { RegistrationsService, WEIGH_IN_INCLUDE, weighInDto } from './registrations.service.js';

/**
 * Pesées officielles (Sanda). Une pesée enregistrée n'est jamais modifiée
 * (déclencheur en base) : une nouvelle pesée est une nouvelle tentative, qui
 * exige la permission d'autoriser une repesée.
 */
@Injectable()
export class WeighInsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly eligibility: EligibilityService,
    private readonly registrations: RegistrationsService,
  ) {}

  async list(competitionId: string, query: ListWeighInsQuery): Promise<Paginated<WeighInDto>> {
    const competition = await this.eligibility.competitionRules(competitionId);
    const where = {
      competitionId,
      ...(query.registrationId ? { registrationId: query.registrationId } : {}),
      ...(query.categoryId ? { registration: { categoryId: query.categoryId } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.db.weighIn.count({ where }),
      this.prisma.db.weighIn.findMany({
        where,
        include: WEIGH_IN_INCLUDE,
        orderBy: { measuredAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return { items: rows.map((row) => weighInDto(row, competition)), total, page: query.page, pageSize: query.pageSize };
  }

  async record(auth: AuthContext, competitionId: string, input: RecordWeighInInput, meta: RequestMeta): Promise<RegistrationDto> {
    const competition = await this.eligibility.competitionRules(competitionId);
    assertCompetitionEditable(competition);
    const registration = await this.prisma.db.registration.findFirst({
      where: { id: input.registrationId, competitionId },
      include: { category: { include: { weightCategory: true } }, _count: { select: { weighIns: true } } },
    });
    if (!registration) throw new NotFoundException('Inscription introuvable');
    if (registration.discipline !== 'SANDA') throw new ConflictException('La pesée ne concerne que les inscriptions Sanda');
    if (registration.status === 'CANCELLED' || registration.status === 'REJECTED') {
      throw new ConflictException('Inscription annulée ou refusée : pas de pesée');
    }
    const weightCategory = registration.category?.weightCategory;
    if (!weightCategory) throw new ConflictException("La catégorie de l'inscription n'a pas de catégorie de poids");
    const rules = competition.rules.SANDA?.weighIn;
    if (!rules) throw new ConflictException('Le règlement Sanda de la compétition ne définit pas les règles de pesée');

    const attemptNumber = registration._count.weighIns + 1;
    const reweigh = attemptNumber > 1;
    if (reweigh && !hasPermission(auth.grants, PERMISSIONS.WEIGHINS_AUTHORIZE_REWEIGH, { competitionId })) {
      throw new ForbiddenException(
        `Cet athlète a déjà été pesé : une nouvelle pesée doit être faite ou autorisée par un responsable (${PERMISSIONS.WEIGHINS_AUTHORIZE_REWEIGH}).`,
      );
    }

    const check = checkWeight(input.measuredWeightKg, weightBounds(weightCategory), rules);
    const compliant = check.compliant;
    await this.prisma.db.$transaction(async (tx) => {
      const weighIn = await tx.weighIn.create({
        data: {
          competitionId,
          registrationId: registration.id,
          athleteId: registration.athleteId,
          measuredWeightKg: input.measuredWeightKg,
          officerId: auth.user.id,
          plannedWeightCategoryId: weightCategory.id,
          validatedWeightCategoryId: compliant ? weightCategory.id : null,
          result: compliant ? 'COMPLIANT' : 'NON_COMPLIANT',
          attemptNumber,
          reweighAuthorizedById: reweigh ? auth.user.id : null,
          notes: input.notes ?? null,
        },
      });
      await tx.registration.update({
        where: { id: registration.id },
        data: { weighInStatus: compliant ? 'PASSED' : 'FAILED' },
      });
      await this.audit.log(
        {
          action: reweigh ? 'weighin.reweigh' : 'weighin.record',
          actorUserId: auth.user.id,
          entityType: 'weigh_in',
          entityId: weighIn.id,
          competitionId,
          metadata: {
            registrationId: registration.id,
            attemptNumber,
            measuredWeightKg: input.measuredWeightKg,
            result: compliant ? 'COMPLIANT' : 'NON_COMPLIANT',
          },
        },
        meta,
        tx,
      );
    });
    return this.registrations.get(competitionId, registration.id);
  }
}
