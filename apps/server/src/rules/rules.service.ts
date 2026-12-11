import { createHash } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import { type Discipline, type RuleVersionConfig, ruleVersionConfigSchema, validationBlockers } from '@wcp/rules-engine';
import type { RuleSetDto, RuleVersionDto, RuleVersionSummaryDto } from '@wcp/types';
import type { CreateRuleSetInput, CreateRuleVersionInput, UpdateRuleVersionInput } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { fromDateOnly, toDateOnly } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';

const VERSION_INCLUDE = {
  ruleSet: { select: { name: true, discipline: true } },
  createdBy: { select: { displayName: true } },
  validatedBy: { select: { displayName: true } },
  _count: { select: { taoluCompetitions: true, sandaCompetitions: true } },
} as const;

type VersionRow = Prisma.RuleVersionGetPayload<{ include: typeof VERSION_INCLUDE }>;

/** JSON canonique (clés triées) : l'empreinte d'une version ne dépend pas de l'ordre des clés. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Relit la configuration stockée avec le schéma courant du moteur de règles. */
export function parseStoredConfig(config: unknown): RuleVersionConfig {
  const parsed = ruleVersionConfigSchema.safeParse(config);
  if (!parsed.success) {
    throw new ConflictException('La configuration enregistrée de ce règlement est illisible : contactez un administrateur.');
  }
  return parsed.data;
}

@Injectable()
export class RulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listRuleSets(): Promise<RuleSetDto[]> {
    const rows = await this.prisma.db.ruleSet.findMany({
      include: { versions: { orderBy: { createdAt: 'desc' } } },
      orderBy: [{ discipline: 'asc' }, { name: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      description: row.description,
      discipline: row.discipline,
      scope: row.scope,
      federationId: row.federationId,
      versions: row.versions.map((v) => this.toSummary(v)),
    }));
  }

  async createRuleSet(auth: AuthContext, input: CreateRuleSetInput, meta: RequestMeta): Promise<RuleSetDto> {
    const exists = await this.prisma.db.ruleSet.findUnique({ where: { code: input.code } });
    if (exists) throw new ConflictException(`Le code ${input.code} est déjà utilisé`);
    const created = await this.prisma.db.$transaction(async (tx) => {
      const ruleSet = await tx.ruleSet.create({
        data: {
          code: input.code,
          name: input.name,
          description: input.description ?? null,
          discipline: input.discipline,
          scope: input.scope,
          federationId: input.federationId ?? null,
        },
      });
      await this.audit.log(
        { action: 'rules.ruleset_create', actorUserId: auth.user.id, entityType: 'rule_set', entityId: ruleSet.id, after: input },
        meta,
        tx,
      );
      return ruleSet;
    });
    return { ...created, versions: [] };
  }

  async getVersion(id: string): Promise<RuleVersionDto> {
    return this.toDto(await this.findVersion(id));
  }

  async createVersion(auth: AuthContext, ruleSetId: string, input: CreateRuleVersionInput, meta: RequestMeta): Promise<RuleVersionDto> {
    const ruleSet = await this.prisma.db.ruleSet.findUnique({ where: { id: ruleSetId } });
    if (!ruleSet) throw new NotFoundException('Règlement introuvable');
    await this.assertVersionFree(ruleSetId, input.version);
    const created = await this.prisma.db.$transaction(async (tx) => {
      const version = await tx.ruleVersion.create({
        data: {
          ruleSetId,
          version: input.version,
          config: input.config as Prisma.InputJsonValue,
          sourceTitle: input.sourceTitle,
          sourceEdition: input.sourceEdition ?? null,
          sourceReference: input.sourceReference ?? null,
          effectiveFrom: fromDateOnly(input.effectiveFrom ?? null),
          notes: input.notes ?? null,
          createdById: auth.user.id,
        },
      });
      await this.audit.log(
        {
          action: 'rules.version_create',
          actorUserId: auth.user.id,
          entityType: 'rule_version',
          entityId: version.id,
          metadata: { ruleSetId, version: input.version, pending: input.config.pendingValidation.length },
        },
        meta,
        tx,
      );
      return version;
    });
    return this.getVersion(created.id);
  }

  /** Nouvelle version brouillon reprenant le contenu d'une version existante. */
  async copyVersion(auth: AuthContext, id: string, version: string, meta: RequestMeta): Promise<RuleVersionDto> {
    const source = await this.findVersion(id);
    return this.createVersion(
      auth,
      source.ruleSetId,
      {
        version,
        sourceTitle: source.sourceTitle,
        sourceEdition: source.sourceEdition ?? undefined,
        sourceReference: source.sourceReference ?? undefined,
        effectiveFrom: toDateOnly(source.effectiveFrom),
        notes: source.notes ?? undefined,
        config: parseStoredConfig(source.config),
      },
      meta,
    );
  }

  async updateVersion(auth: AuthContext, id: string, input: UpdateRuleVersionInput, meta: RequestMeta): Promise<RuleVersionDto> {
    const current = await this.findVersion(id);
    if (current.status !== 'DRAFT') {
      throw new ConflictException('Version validée : son contenu ne peut plus changer. Créez une nouvelle version.');
    }
    if (input.version && input.version !== current.version) await this.assertVersionFree(current.ruleSetId, input.version);
    await this.prisma.db.$transaction(async (tx) => {
      await tx.ruleVersion.update({
        where: { id },
        data: {
          version: input.version,
          config: input.config as Prisma.InputJsonValue | undefined,
          sourceTitle: input.sourceTitle,
          sourceEdition: input.sourceEdition,
          sourceReference: input.sourceReference,
          effectiveFrom: fromDateOnly(input.effectiveFrom),
          notes: input.notes,
        },
      });
      await this.audit.log(
        { action: 'rules.version_update', actorUserId: auth.user.id, entityType: 'rule_version', entityId: id, metadata: { fields: Object.keys(input) } },
        meta,
        tx,
      );
    });
    return this.getVersion(id);
  }

  async validateVersion(auth: AuthContext, id: string, meta: RequestMeta): Promise<RuleVersionDto> {
    const current = await this.findVersion(id);
    if (current.status !== 'DRAFT') throw new ConflictException('Seule une version brouillon peut être validée');
    const config = parseStoredConfig(current.config);
    const blockers = validationBlockers(current.ruleSet.discipline as Discipline, config);
    if (blockers.length > 0) {
      throw new ConflictException(`Validation impossible : ${blockers.join(' ; ')}`);
    }
    const checksum = createHash('sha256').update(canonicalJson(config)).digest('hex');
    await this.prisma.db.$transaction(async (tx) => {
      await tx.ruleVersion.update({
        where: { id },
        data: { status: 'VALIDATED', checksum, validatedById: auth.user.id, validatedAt: new Date() },
      });
      await this.audit.log(
        { action: 'rules.version_validate', actorUserId: auth.user.id, entityType: 'rule_version', entityId: id, metadata: { checksum } },
        meta,
        tx,
      );
    });
    return this.getVersion(id);
  }

  async retireVersion(auth: AuthContext, id: string, meta: RequestMeta): Promise<RuleVersionDto> {
    const current = await this.findVersion(id);
    if (current.status !== 'VALIDATED') throw new ConflictException('Seule une version validée peut être retirée');
    await this.prisma.db.$transaction(async (tx) => {
      await tx.ruleVersion.update({ where: { id }, data: { status: 'RETIRED' } });
      await this.audit.log(
        { action: 'rules.version_retire', actorUserId: auth.user.id, entityType: 'rule_version', entityId: id },
        meta,
        tx,
      );
    });
    return this.getVersion(id);
  }

  async deleteVersion(auth: AuthContext, id: string, meta: RequestMeta): Promise<void> {
    const current = await this.findVersion(id);
    if (current.status !== 'DRAFT') throw new ConflictException('Seule une version brouillon peut être supprimée');
    await this.prisma.db.$transaction(async (tx) => {
      await tx.ruleVersion.delete({ where: { id } });
      await this.audit.log(
        { action: 'rules.version_delete', actorUserId: auth.user.id, entityType: 'rule_version', entityId: id, metadata: { version: current.version } },
        meta,
        tx,
      );
    });
  }

  private async assertVersionFree(ruleSetId: string, version: string): Promise<void> {
    const exists = await this.prisma.db.ruleVersion.findUnique({ where: { ruleSetId_version: { ruleSetId, version } } });
    if (exists) throw new ConflictException(`La version ${version} existe déjà pour ce règlement`);
  }

  private async findVersion(id: string): Promise<VersionRow> {
    const row = await this.prisma.db.ruleVersion.findUnique({ where: { id }, include: VERSION_INCLUDE });
    if (!row) throw new NotFoundException('Version de règlement introuvable');
    return row;
  }

  private toSummary(row: { id: string; version: string; status: RuleVersionSummaryDto['status']; sourceTitle: string; validatedAt: Date | null; config: unknown }): RuleVersionSummaryDto {
    const pending = ruleVersionConfigSchema.safeParse(row.config);
    return {
      id: row.id,
      version: row.version,
      status: row.status,
      sourceTitle: row.sourceTitle,
      validatedAt: row.validatedAt?.toISOString() ?? null,
      pendingCount: pending.success ? pending.data.pendingValidation.length : 0,
    };
  }

  private toDto(row: VersionRow): RuleVersionDto {
    const parsed = ruleVersionConfigSchema.safeParse(row.config);
    const discipline = row.ruleSet.discipline as Discipline;
    return {
      ...this.toSummary(row),
      ruleSetId: row.ruleSetId,
      ruleSetName: row.ruleSet.name,
      discipline,
      sourceEdition: row.sourceEdition,
      sourceReference: row.sourceReference,
      effectiveFrom: toDateOnly(row.effectiveFrom),
      notes: row.notes,
      config: row.config,
      checksum: row.checksum,
      createdByName: row.createdBy?.displayName ?? null,
      createdAt: row.createdAt.toISOString(),
      validatedByName: row.validatedBy?.displayName ?? null,
      validationBlockers:
        row.status !== 'DRAFT'
          ? []
          : parsed.success
            ? validationBlockers(discipline, parsed.data)
            : ['Configuration illisible'],
      usedByCompetitions: row._count.taoluCompetitions + row._count.sandaCompetitions,
    };
  }
}
