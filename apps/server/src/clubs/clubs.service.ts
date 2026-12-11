import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import { hasPermissionAnywhere, type PermissionGrant, PERMISSIONS } from '@wcp/shared';
import type { ClubDto, FederationDto, Paginated } from '@wcp/types';
import type { ClubInput, FederationInput, ListClubsQuery, UpdateClubInput } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';

const CLUB_INCLUDE = { federation: { select: { name: true } }, _count: { select: { athletes: true } } } as const;
type ClubRow = Prisma.ClubGetPayload<{ include: typeof CLUB_INCLUDE }>;

/**
 * Les coordonnées du contact (personne physique) ne sont transmises qu'aux
 * utilisateurs qui gèrent les clubs.
 */
function clubDto(row: ClubRow, showContact = true): ClubDto {
  return {
    id: row.id,
    name: row.name,
    shortName: row.shortName,
    federationId: row.federationId,
    federationName: row.federation?.name ?? null,
    country: row.country,
    city: row.city,
    contactName: showContact ? row.contactName : null,
    contactEmail: showContact ? row.contactEmail : null,
    contactPhone: showContact ? row.contactPhone : null,
    athleteCount: row._count.athletes,
  };
}

/** Fédérations et clubs : référentiels communs à toutes les compétitions. */
@Injectable()
export class ClubsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listFederations(): Promise<FederationDto[]> {
    const rows = await this.prisma.db.federation.findMany({ orderBy: { name: 'asc' } });
    return rows.map((r) => ({ id: r.id, name: r.name, shortName: r.shortName, code: r.code, country: r.country }));
  }

  async createFederation(auth: AuthContext, input: FederationInput, meta: RequestMeta): Promise<FederationDto> {
    if (input.code && (await this.prisma.db.federation.findUnique({ where: { code: input.code } }))) {
      throw new ConflictException(`Le code ${input.code} est déjà utilisé`);
    }
    const row = await this.prisma.db.$transaction(async (tx) => {
      const created = await tx.federation.create({
        data: { name: input.name, shortName: input.shortName ?? null, code: input.code ?? null, country: input.country ?? null },
      });
      await this.audit.log(
        { action: 'federation.create', actorUserId: auth.user.id, entityType: 'federation', entityId: created.id, after: input },
        meta,
        tx,
      );
      return created;
    });
    return { id: row.id, name: row.name, shortName: row.shortName, code: row.code, country: row.country };
  }

  async listClubs(grants: readonly PermissionGrant[], query: ListClubsQuery): Promise<Paginated<ClubDto>> {
    const showContact = hasPermissionAnywhere(grants, PERMISSIONS.CLUBS_MANAGE);
    const where: Prisma.ClubWhereInput = query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { shortName: { contains: query.search, mode: 'insensitive' } },
            { city: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {};
    const [total, rows] = await Promise.all([
      this.prisma.db.club.count({ where }),
      this.prisma.db.club.findMany({
        where,
        include: CLUB_INCLUDE,
        orderBy: { name: 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return { items: rows.map((row) => clubDto(row, showContact)), total, page: query.page, pageSize: query.pageSize };
  }

  async createClub(auth: AuthContext, input: ClubInput, meta: RequestMeta): Promise<ClubDto> {
    await this.assertNameFree(input.name);
    const row = await this.prisma.db.$transaction(async (tx) => {
      const created = await tx.club.create({
        data: {
          name: input.name,
          shortName: input.shortName ?? null,
          federationId: input.federationId ?? null,
          country: input.country ?? null,
          city: input.city ?? null,
          contactName: input.contactName ?? null,
          contactEmail: input.contactEmail ?? null,
          contactPhone: input.contactPhone ?? null,
        },
        include: CLUB_INCLUDE,
      });
      await this.audit.log(
        { action: 'club.create', actorUserId: auth.user.id, entityType: 'club', entityId: created.id, after: { name: input.name } },
        meta,
        tx,
      );
      return created;
    });
    return clubDto(row);
  }

  async updateClub(auth: AuthContext, id: string, input: UpdateClubInput, meta: RequestMeta): Promise<ClubDto> {
    const current = await this.prisma.db.club.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Club introuvable');
    if (input.name && input.name.toLowerCase() !== current.name.toLowerCase()) await this.assertNameFree(input.name);
    const row = await this.prisma.db.$transaction(async (tx) => {
      const updated = await tx.club.update({ where: { id }, data: input, include: CLUB_INCLUDE });
      await this.audit.log(
        { action: 'club.update', actorUserId: auth.user.id, entityType: 'club', entityId: id, metadata: { fields: Object.keys(input) } },
        meta,
        tx,
      );
      return updated;
    });
    return clubDto(row);
  }

  async deleteClub(auth: AuthContext, id: string, meta: RequestMeta): Promise<void> {
    const club = await this.prisma.db.club.findUnique({
      where: { id },
      include: { _count: { select: { athletes: true, registrations: true } } },
    });
    if (!club) throw new NotFoundException('Club introuvable');
    if (club._count.athletes + club._count.registrations > 0) {
      throw new ConflictException('Ce club a des athlètes ou des inscriptions : il ne peut pas être supprimé.');
    }
    await this.prisma.db.$transaction(async (tx) => {
      await tx.club.delete({ where: { id } });
      await this.audit.log(
        { action: 'club.delete', actorUserId: auth.user.id, entityType: 'club', entityId: id, before: { name: club.name } },
        meta,
        tx,
      );
    });
  }

  /** Recherche d'un club par nom exact, sans tenir compte de la casse. */
  findByName(name: string, tx?: Prisma.TransactionClient) {
    return (tx ?? this.prisma.db).club.findFirst({ where: { name: { equals: name.trim(), mode: 'insensitive' } } });
  }

  private async assertNameFree(name: string): Promise<void> {
    if (await this.findByName(name)) throw new ConflictException(`Un club nommé « ${name} » existe déjà`);
  }
}
