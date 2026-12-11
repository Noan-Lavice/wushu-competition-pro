import { Injectable } from '@nestjs/common';
import type { ImportReportDto, ImportRowReportDto } from '@wcp/types';
import { type ImportRegistrationsInput, type ImportRow, importRowSchema } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { fromDateOnly, toDateOnly } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CATEGORY_INCLUDE, type CategoryWithRefs, EligibilityService } from './eligibility.service.js';
import { RegistrationsService } from './registrations.service.js';

interface PlannedRow {
  report: ImportRowReportDto;
  data: ImportRow;
  category: CategoryWithRefs;
  athleteId: string | null;
  athleteKey: string;
  clubKey: string | null;
  existingClubId: string | null;
  age: number | null;
}

const athleteKey = (row: Pick<ImportRow, 'lastName' | 'firstName' | 'birthDate'>) =>
  `${row.lastName.toLowerCase()}|${row.firstName.toLowerCase()}|${row.birthDate}`;

/**
 * Import d'inscriptions. Deux passes :
 *  1. contrôle de chaque ligne (format, catégorie, club, athlète existant,
 *     éligibilité, doublons dans la base et dans le fichier) ;
 *  2. si demandé et si le contrôle le permet, enregistrement de tout dans une
 *     seule transaction (tout ou rien).
 * Le journal d'audit ne garde que des totaux (aucune donnée personnelle).
 */
@Injectable()
export class ImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly eligibility: EligibilityService,
    private readonly registrations: RegistrationsService,
  ) {}

  async importRegistrations(auth: AuthContext, competitionId: string, input: ImportRegistrationsInput, meta: RequestMeta): Promise<ImportReportDto> {
    const competition = await this.eligibility.competitionRules(competitionId);
    this.registrations.assertOpen(competition);

    const categories = new Map(
      (await this.prisma.db.category.findMany({ where: { competitionId }, include: CATEGORY_INCLUDE })).map((c) => [c.code.toLowerCase(), c]),
    );
    const clubs = new Map((await this.prisma.db.club.findMany({ select: { id: true, name: true } })).map((c) => [c.name.toLowerCase(), c.id]));
    const newClubs = new Set<string>();
    const seenRegistrations = new Set<string>();
    const newAthletes = new Map<string, ImportRow>();

    const planned: PlannedRow[] = [];
    const reports: ImportRowReportDto[] = [];

    for (const [index, raw] of input.rows.entries()) {
      const report: ImportRowReportDto = { row: index + 1, status: 'OK', errors: [], warnings: [], athlete: null, club: null, summary: null };
      reports.push(report);
      const parsed = importRowSchema.safeParse(raw);
      if (!parsed.success) {
        report.errors.push(...parsed.error.issues.map((issue) => issue.message));
        report.status = 'ERROR';
        continue;
      }
      const data = parsed.data;
      report.summary = `${data.lastName.toUpperCase()} ${data.firstName} → ${data.categoryCode}`;

      const category = categories.get(data.categoryCode.toLowerCase());
      if (!category) report.errors.push(`Catégorie inconnue : ${data.categoryCode}`);

      // Club
      let clubKey: string | null = null;
      if (data.club) {
        clubKey = data.club.toLowerCase();
        if (clubs.has(clubKey)) report.club = 'EXISTING';
        else if (input.createMissingClubs) {
          report.club = 'NEW';
          newClubs.add(data.club);
        } else report.errors.push(`Club inconnu : ${data.club}`);
      } else report.club = 'NONE';

      // Athlète : par licence, sinon par nom, prénom et date de naissance.
      const key = athleteKey(data);
      const existing = await this.prisma.db.athlete.findFirst({
        where: {
          anonymizedAt: null,
          OR: [
            ...(data.licenseNumber ? [{ licenseNumber: data.licenseNumber }] : []),
            {
              lastName: { equals: data.lastName, mode: 'insensitive' },
              firstName: { equals: data.firstName, mode: 'insensitive' },
              birthDate: fromDateOnly(data.birthDate),
            },
          ],
        },
      });
      let athlete: { birthDate: Date; sex: 'MALE' | 'FEMALE' };
      if (existing) {
        report.athlete = 'EXISTING';
        athlete = existing;
        if (toDateOnly(existing.birthDate) !== data.birthDate) {
          report.errors.push(`La licence ${data.licenseNumber} appartient à un athlète né le ${toDateOnly(existing.birthDate)} (fichier : ${data.birthDate})`);
        }
        if (existing.sex !== data.sex) report.errors.push('Le sexe diffère de la fiche existante de cet athlète');
      } else {
        report.athlete = 'NEW';
        athlete = { birthDate: fromDateOnly(data.birthDate), sex: data.sex };
        const previous = newAthletes.get(key);
        if (previous && previous.sex !== data.sex) report.errors.push('Le même athlète apparaît avec deux sexes différents dans le fichier');
        newAthletes.set(key, data);
      }

      let age: number | null = null;
      if (category) {
        const result = this.eligibility.check(athlete, category, competition, data.declaredWeightKg);
        report.errors.push(...result.errors);
        report.warnings.push(...result.warnings);
        age = result.age;
        const registrationKey = `${existing?.id ?? key}|${category.id}`;
        if (seenRegistrations.has(registrationKey)) report.errors.push('Ligne en double dans le fichier (même athlète, même catégorie)');
        seenRegistrations.add(registrationKey);
        if (existing) {
          const already = await this.prisma.db.registration.findFirst({
            where: { competitionId, athleteId: existing.id, categoryId: category.id },
            select: { id: true },
          });
          if (already) report.errors.push('Déjà inscrit dans cette catégorie');
        }
      }

      if (report.errors.length > 0) report.status = 'ERROR';
      else planned.push({ report, data, category: category!, athleteId: existing?.id ?? null, athleteKey: key, clubKey, existingClubId: existing?.clubId ?? null, age });
    }

    const errorCount = reports.filter((r) => r.status === 'ERROR').length;
    const commit = !input.dryRun && planned.length > 0 && (errorCount === 0 || input.skipInvalid);
    const totals = {
      rows: reports.length,
      ok: planned.length,
      errors: errorCount,
      newAthletes: new Set(planned.filter((p) => !p.athleteId).map((p) => p.athleteKey)).size,
      newClubs: new Set(planned.filter((p) => p.report.club === 'NEW').map((p) => p.clubKey)).size,
      registrations: commit ? planned.length : 0,
    };

    if (commit) {
      await this.prisma.db.$transaction(
        async (tx) => {
          const clubIds = new Map(clubs);
          for (const name of newClubs) {
            const keyName = name.toLowerCase();
            if (!planned.some((p) => p.clubKey === keyName) || clubIds.has(keyName)) continue;
            const club = await tx.club.create({ data: { name } });
            clubIds.set(keyName, club.id);
          }
          const athleteIds = new Map<string, string>();
          for (const plan of planned) {
            let athleteId = plan.athleteId ?? athleteIds.get(plan.athleteKey) ?? null;
            const clubId = plan.clubKey ? (clubIds.get(plan.clubKey) ?? null) : plan.existingClubId;
            if (!athleteId) {
              const created = await tx.athlete.create({
                data: {
                  firstName: plan.data.firstName,
                  lastName: plan.data.lastName,
                  birthDate: fromDateOnly(plan.data.birthDate),
                  sex: plan.data.sex,
                  nationality: plan.data.nationality ?? null,
                  licenseNumber: plan.data.licenseNumber ?? null,
                  clubId,
                },
              });
              athleteId = created.id;
              athleteIds.set(plan.athleteKey, athleteId);
            }
            await this.registrations.insert(tx, auth, competition, { id: athleteId, clubId }, plan.category, {
              declaredWeightKg: plan.data.declaredWeightKg ?? null,
              feeAmountCents: null,
              notes: null,
              age: plan.age,
            });
          }
          await this.audit.log(
            {
              action: 'registration.import',
              actorUserId: auth.user.id,
              entityType: 'competition',
              entityId: competitionId,
              competitionId,
              metadata: totals,
            },
            meta,
            tx,
          );
        },
        { timeout: 120_000, maxWait: 10_000 },
      );
    }

    return { dryRun: input.dryRun, committed: commit, totals, rows: reports };
  }
}
