import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wcp/database';
import {
  type DrawParticipant,
  drawSingleElimination,
  eliminationMatches,
  type MatchTemplate,
  poolStandings,
  roundRobinMatches,
  shuffle,
  createRandom,
} from '@wcp/rules-engine';
import { REALTIME_EVENTS } from '@wcp/shared';
import type { BracketConfigDto, BracketDto, PodiumEntryDto, SandaCategoryOverviewDto } from '@wcp/types';
import type { GenerateBracketInput, SwapBracketEntriesInput } from '@wcp/validation';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import { assertCompetitionEditable } from '../common/competition-access.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { athleteName } from '../registrations/registrations.service.js';
import {
  allocateMatchNumbers,
  competitionSandaRules,
  MATCH_INCLUDE,
  type MatchRow,
  matchSummary,
  NOT_STARTED,
  RESULT_FINAL,
  timingForCategory,
} from './sanda-common.js';

const ENTRY_INCLUDE = {
  registration: { select: { id: true, bibNumber: true, athlete: { select: { firstName: true, lastName: true } }, club: { select: { name: true } } } },
} as const;

/** Statuts de compétition où l'on peut tirer au sort : inscriptions closes ou compétition en cours. */
const DRAW_STATUSES = ['REGISTRATION_CLOSED', 'IN_PROGRESS'];

type Tx = Prisma.TransactionClient;

interface Participant {
  registrationId: string;
  clubId: string | null;
}

@Injectable()
export class BracketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  /** Catégories Sanda de la compétition, avec leurs effectifs et leur tableau. */
  async overview(competitionId: string): Promise<SandaCategoryOverviewDto[]> {
    await this.competition(competitionId);
    const categories = await this.prisma.db.category.findMany({
      where: { competitionId, discipline: 'SANDA' },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      select: {
        id: true,
        code: true,
        name: true,
        registrations: { where: { status: 'VALIDATED' }, select: { weighInStatus: true } },
        brackets: { select: { id: true, format: true, status: true, matches: { select: { status: true } } } },
      },
    });
    return categories.map((c) => {
      const bracket = c.brackets[0];
      return {
        categoryId: c.id,
        code: c.code,
        name: c.name,
        validatedCount: c.registrations.length,
        weighedCount: c.registrations.filter((r) => r.weighInStatus === 'PASSED').length,
        bracket: bracket
          ? {
              id: bracket.id,
              format: bracket.format,
              status: bracket.status,
              matches: bracket.matches.length,
              finished: bracket.matches.filter((m) => RESULT_FINAL.includes(m.status)).length,
            }
          : null,
      };
    });
  }

  async get(competitionId: string, bracketId: string): Promise<BracketDto> {
    const bracket = await this.prisma.db.bracket.findFirst({
      where: { id: bracketId, competitionId },
      include: {
        category: { select: { code: true, name: true } },
        drawnBy: { select: { displayName: true } },
        entries: { include: ENTRY_INCLUDE, orderBy: { position: 'asc' } },
        matches: { include: MATCH_INCLUDE, orderBy: [{ bracketRound: 'asc' }, { isThirdPlace: 'asc' }, { bracketPosition: 'asc' }] },
      },
    });
    if (!bracket) throw new NotFoundException('Tableau introuvable');
    const config = (bracket.config ?? {}) as unknown as BracketConfigDto;
    const names = new Map(
      bracket.entries
        .filter((e) => e.registration)
        .map((e) => [e.registration!.id, { athleteName: athleteName(e.registration!.athlete), clubName: e.registration!.club?.name ?? null }]),
    );

    let standings: BracketDto['standings'] = null;
    let podium: PodiumEntryDto[] = [];
    if (bracket.format === 'ROUND_ROBIN') {
      const ids = bracket.entries.filter((e) => e.registrationId).map((e) => e.registrationId!);
      const results = bracket.matches
        .filter((m) => RESULT_FINAL.includes(m.status) && m.redRegistrationId && m.blueRegistrationId)
        .map((m) => ({ redId: m.redRegistrationId!, blueId: m.blueRegistrationId!, winner: m.winnerCorner }));
      standings = poolStandings(ids, results).map((s) => ({
        registrationId: s.participantId,
        athleteName: names.get(s.participantId)?.athleteName ?? '—',
        clubName: names.get(s.participantId)?.clubName ?? null,
        played: s.played,
        wins: s.wins,
        losses: s.losses,
        rank: s.rank,
        unresolvedTie: s.unresolvedTie,
      }));
      if (bracket.matches.length > 0 && bracket.matches.every((m) => RESULT_FINAL.includes(m.status))) {
        podium = standings.filter((s) => s.rank <= 3).map((s) => ({ rank: s.rank, registrationId: s.registrationId, athleteName: s.athleteName, clubName: s.clubName }));
      }
    } else {
      podium = eliminationPodium(bracket.matches, config.thirdPlace, names);
    }

    return {
      id: bracket.id,
      competitionId: bracket.competitionId,
      categoryId: bracket.categoryId,
      categoryCode: bracket.category.code,
      categoryName: bracket.category.name,
      format: bracket.format,
      status: bracket.status,
      drawSeed: bracket.drawSeed,
      drawnAt: bracket.drawnAt?.toISOString() ?? null,
      drawnByName: bracket.drawnBy?.displayName ?? null,
      version: bracket.version,
      config: {
        thirdPlace: config.thirdPlace ?? 'NONE',
        separateClubs: config.separateClubs ?? false,
        requireWeighIn: config.requireWeighIn ?? true,
        warnings: config.warnings ?? [],
      },
      entries: bracket.entries.map((e) => ({
        id: e.id,
        registrationId: e.registrationId,
        athleteName: e.registration ? athleteName(e.registration.athlete) : null,
        clubName: e.registration?.club?.name ?? null,
        bibNumber: e.registration?.bibNumber ?? null,
        seed: e.seed,
        position: e.position,
        isBye: e.isBye,
        withdrawnAt: e.withdrawnAt?.toISOString() ?? null,
      })),
      matches: bracket.matches.map(matchSummary),
      standings,
      podium,
      editable: isEditable(bracket.matches),
    };
  }

  /** Crée le tableau d'une catégorie, ou refait le tirage tant qu'aucun combat n'a commencé. */
  async generate(auth: AuthContext, competitionId: string, input: GenerateBracketInput, meta: RequestMeta): Promise<BracketDto> {
    const competition = await this.competition(competitionId);
    assertCompetitionEditable(competition);
    if (!DRAW_STATUSES.includes(competition.status)) {
      throw new ConflictException('Le tirage se fait une fois les inscriptions clôturées (ou pendant la compétition).');
    }
    const { ruleVersionId, rules } = await competitionSandaRules(this.prisma, competitionId);
    const category = await this.prisma.db.category.findFirst({
      where: { id: input.categoryId, competitionId },
      select: { id: true, code: true, discipline: true, ageCategory: { select: { code: true } } },
    });
    if (!category) throw new NotFoundException('Catégorie introuvable');
    if (category.discipline !== 'SANDA') throw new BadRequestException('Les tableaux de combats concernent les catégories Sanda.');

    const registrations = await this.prisma.db.registration.findMany({
      where: {
        competitionId,
        categoryId: category.id,
        status: 'VALIDATED',
        ...(input.requireWeighIn ? { weighInStatus: 'PASSED' } : {}),
      },
      select: { id: true, clubId: true },
      orderBy: { id: 'asc' },
    });
    if (registrations.length < 2) {
      throw new ConflictException(
        input.requireWeighIn
          ? 'Il faut au moins deux athlètes validés et pesés conformes dans la catégorie.'
          : 'Il faut au moins deux athlètes validés dans la catégorie.',
      );
    }
    const participants: Participant[] = registrations.map((r) => ({ registrationId: r.id, clubId: r.clubId }));
    const known = new Set(participants.map((p) => p.registrationId));
    for (const s of input.seeds) {
      if (!known.has(s.registrationId)) throw new BadRequestException('Une tête de série ne fait pas partie des participants retenus.');
    }
    if (input.format === 'ROUND_ROBIN' && input.seeds.length > 0) {
      throw new BadRequestException('Les têtes de série ne s’appliquent pas à une poule.');
    }

    const existing = await this.prisma.db.bracket.findFirst({
      where: { categoryId: category.id },
      include: { matches: { select: { status: true, startedAt: true, number: true } } },
    });
    if (existing && !isEditable(existing.matches)) {
      throw new ConflictException('Des combats de ce tableau ont commencé : le tirage ne peut plus être refait.');
    }

    const drawSeed = input.drawSeed ?? randomBytes(16).toString('hex');
    const seedOf = new Map(input.seeds.map((s) => [s.registrationId, s.seed]));
    const timing = timingForCategory(rules, category.ageCategory?.code);
    const thirdPlace = rules.bracket.thirdPlace;

    let positions: (string | null)[];
    let templates: MatchTemplate[] | null = null;
    let pool: ReturnType<typeof roundRobinMatches> | null = null;
    let warnings: string[] = [];
    try {
      if (input.format === 'SINGLE_ELIMINATION') {
        const draw = drawSingleElimination(
          participants.map<DrawParticipant>((p) => ({ id: p.registrationId, clubId: p.clubId, seed: seedOf.get(p.registrationId) ?? null })),
          drawSeed,
          { separateClubs: input.separateClubs },
        );
        positions = draw.slots;
        warnings = draw.warnings;
        templates = eliminationMatches(draw.slots, thirdPlace);
      } else {
        positions = shuffle(
          participants.map((p) => p.registrationId),
          createRandom(drawSeed),
        );
        pool = roundRobinMatches(positions as string[]);
      }
    } catch (error) {
      if (error instanceof RangeError) throw new BadRequestException(error.message);
      throw error;
    }

    const config: BracketConfigDto = { thirdPlace, separateClubs: input.separateClubs, requireWeighIn: input.requireWeighIn, warnings };

    const bracketId = await this.prisma.db.$transaction(async (tx) => {
      let id: string;
      let version = 1;
      const reuse = existing?.matches.map((m) => m.number) ?? [];
      if (existing) {
        await tx.match.updateMany({ where: { bracketId: existing.id }, data: { nextMatchId: null, loserNextMatchId: null } });
        await tx.match.deleteMany({ where: { bracketId: existing.id } });
        await tx.bracketEntry.deleteMany({ where: { bracketId: existing.id } });
        version = existing.version + 1;
        await tx.bracket.update({
          where: { id: existing.id },
          data: {
            format: input.format,
            status: 'DRAWN',
            drawSeed,
            drawnAt: new Date(),
            drawnById: auth.user.id,
            version,
            config: config as unknown as Prisma.InputJsonValue,
            lockedAt: null,
          },
        });
        id = existing.id;
      } else {
        const created = await tx.bracket.create({
          data: {
            competitionId,
            categoryId: category.id,
            format: input.format,
            status: 'DRAWN',
            drawSeed,
            drawnAt: new Date(),
            drawnById: auth.user.id,
            config: config as unknown as Prisma.InputJsonValue,
          },
        });
        id = created.id;
      }

      await tx.bracketEntry.createMany({
        data: positions.map((registrationId, index) => ({
          bracketId: id,
          registrationId,
          position: index + 1,
          isBye: registrationId === null,
          seed: registrationId ? (seedOf.get(registrationId) ?? null) : null,
        })),
      });

      const base = { competitionId, categoryId: category.id, bracketId: id, ruleVersionId, ...durations(timing) };
      if (templates) {
        await createEliminationMatches(tx, base, templates, reuse);
      } else if (pool) {
        const numbers = await allocateMatchNumbers(tx, competitionId, pool.length, reuse);
        await tx.match.createMany({
          data: pool.map((m, index) => ({
            ...base,
            number: numbers[index]!,
            roundLabel: `Poule — tour ${m.round}`,
            bracketRound: m.round,
            bracketPosition: m.position,
            redRegistrationId: m.redId,
            blueRegistrationId: m.blueId,
            status: 'READY' as const,
          })),
        });
      }

      await this.audit.log(
        {
          action: existing ? 'bracket.redraw' : 'bracket.draw',
          actorUserId: auth.user.id,
          entityType: 'bracket',
          entityId: id,
          competitionId,
          after: {
            categoryCode: category.code,
            format: input.format,
            drawSeed,
            version,
            participants: participants.length,
            seeds: input.seeds,
            separateClubs: input.separateClubs,
            requireWeighIn: input.requireWeighIn,
          },
        },
        meta,
        tx,
      );
      return id;
    });
    this.notify(competitionId);
    return this.get(competitionId, bracketId);
  }

  /** Échange deux positions d'un tableau à élimination directe (aucun combat commencé). */
  async swap(auth: AuthContext, competitionId: string, bracketId: string, input: SwapBracketEntriesInput, meta: RequestMeta): Promise<BracketDto> {
    assertCompetitionEditable(await this.competition(competitionId));
    const bracket = await this.prisma.db.bracket.findFirst({
      where: { id: bracketId, competitionId },
      include: {
        entries: { orderBy: { position: 'asc' } },
        matches: { select: { status: true, startedAt: true, number: true } },
        category: { select: { ageCategory: { select: { code: true } } } },
      },
    });
    if (!bracket) throw new NotFoundException('Tableau introuvable');
    if (bracket.format !== 'SINGLE_ELIMINATION') throw new BadRequestException('Les positions ne s’échangent que dans un tableau à élimination directe.');
    if (!isEditable(bracket.matches)) throw new ConflictException('Des combats de ce tableau ont commencé : les positions ne peuvent plus changer.');
    const a = bracket.entries.find((e) => e.position === input.positionA);
    const b = bracket.entries.find((e) => e.position === input.positionB);
    if (!a || !b) throw new BadRequestException('Position inexistante dans ce tableau.');
    if (a.seed !== null || b.seed !== null) throw new ConflictException('Une tête de série garde sa position : refaites le tirage pour la changer.');

    const { ruleVersionId, rules } = await competitionSandaRules(this.prisma, competitionId);
    const slots = bracket.entries.map((e) => e.registrationId);
    [slots[a.position - 1], slots[b.position - 1]] = [slots[b.position - 1]!, slots[a.position - 1]!];
    const templates = eliminationMatches(slots, rules.bracket.thirdPlace);
    const timing = timingForCategory(rules, bracket.category.ageCategory?.code);

    await this.prisma.db.$transaction(async (tx) => {
      await tx.bracketEntry.update({ where: { id: a.id }, data: { position: b.position } });
      await tx.bracketEntry.update({ where: { id: b.id }, data: { position: a.position } });
      await tx.match.updateMany({ where: { bracketId }, data: { nextMatchId: null, loserNextMatchId: null } });
      await tx.match.deleteMany({ where: { bracketId } });
      await createEliminationMatches(
        tx,
        { competitionId, categoryId: bracket.categoryId, bracketId, ruleVersionId, ...durations(timing) },
        templates,
        bracket.matches.map((m) => m.number),
      );
      await tx.bracket.update({ where: { id: bracketId }, data: { version: { increment: 1 } } });
      await this.audit.log(
        {
          action: 'bracket.swap',
          actorUserId: auth.user.id,
          entityType: 'bracket',
          entityId: bracketId,
          competitionId,
          before: { [input.positionA]: a.registrationId, [input.positionB]: b.registrationId },
          after: { [input.positionA]: b.registrationId, [input.positionB]: a.registrationId },
        },
        meta,
        tx,
      );
    });
    this.notify(competitionId);
    return this.get(competitionId, bracketId);
  }

  async remove(auth: AuthContext, competitionId: string, bracketId: string, meta: RequestMeta): Promise<void> {
    assertCompetitionEditable(await this.competition(competitionId));
    const bracket = await this.prisma.db.bracket.findFirst({
      where: { id: bracketId, competitionId },
      include: { matches: { select: { status: true, startedAt: true } }, category: { select: { code: true } } },
    });
    if (!bracket) throw new NotFoundException('Tableau introuvable');
    if (!isEditable(bracket.matches)) throw new ConflictException('Des combats de ce tableau ont commencé : il ne peut plus être supprimé.');
    await this.prisma.db.$transaction(async (tx) => {
      await tx.match.updateMany({ where: { bracketId }, data: { nextMatchId: null, loserNextMatchId: null } });
      await tx.match.deleteMany({ where: { bracketId } });
      await tx.bracketEntry.deleteMany({ where: { bracketId } });
      await tx.bracket.delete({ where: { id: bracketId } });
      await this.audit.log(
        { action: 'bracket.delete', actorUserId: auth.user.id, entityType: 'bracket', entityId: bracketId, competitionId, before: { categoryCode: bracket.category.code, drawSeed: bracket.drawSeed } },
        meta,
        tx,
      );
    });
    this.notify(competitionId);
  }

  private notify(competitionId: string): void {
    this.realtime.emitToRoom(`competition:${competitionId}`, REALTIME_EVENTS.MATCHES_CHANGED, { competitionId });
  }

  private async competition(id: string) {
    const competition = await this.prisma.db.competition.findUnique({ where: { id }, select: { id: true, status: true, name: true } });
    if (!competition) throw new NotFoundException('Compétition introuvable');
    return competition;
  }
}

function durations(timing: { roundsCount: number; roundDurationSec: number; restDurationSec: number }) {
  return { roundsCount: timing.roundsCount, roundDurationSec: timing.roundDurationSec, restDurationSec: timing.restDurationSec };
}

function isEditable(matches: { status: string; startedAt: Date | null }[]): boolean {
  return matches.every((m) => NOT_STARTED.includes(m.status) && m.startedAt === null);
}

interface MatchBase {
  competitionId: string;
  categoryId: string;
  bracketId: string;
  ruleVersionId: string;
  roundsCount: number;
  roundDurationSec: number;
  restDurationSec: number;
}

/** Crée les combats d'élimination directe puis relie chaque combat au suivant. */
async function createEliminationMatches(tx: Tx, base: MatchBase, templates: MatchTemplate[], reuse: number[]): Promise<void> {
  const numbers = await allocateMatchNumbers(tx, base.competitionId, templates.length, reuse);
  const ids = new Map<string, string>();
  for (const [index, t] of templates.entries()) {
    const red = t.red?.type === 'ENTRY' ? t.red.participantId : null;
    const blue = t.blue?.type === 'ENTRY' ? t.blue.participantId : null;
    const created = await tx.match.create({
      data: {
        ...base,
        number: numbers[index]!,
        roundLabel: t.label,
        bracketRound: t.round,
        bracketPosition: t.position,
        isThirdPlace: t.isThirdPlace,
        redRegistrationId: red,
        blueRegistrationId: blue,
        status: red && blue ? 'READY' : 'SCHEDULED',
      },
      select: { id: true },
    });
    ids.set(t.key, created.id);
  }
  for (const t of templates) {
    if (!t.next && !t.loserNext) continue;
    await tx.match.update({
      where: { id: ids.get(t.key)! },
      data: {
        nextMatchId: t.next ? ids.get(t.next.key)! : null,
        nextMatchCorner: t.next?.corner ?? null,
        loserNextMatchId: t.loserNext ? ids.get(t.loserNext.key)! : null,
        loserNextMatchCorner: t.loserNext?.corner ?? null,
      },
    });
  }
}

type NameMap = Map<string, { athleteName: string; clubName: string | null }>;

/** Podium d'un tableau à élimination directe, à partir des combats validés. */
function eliminationPodium(matches: MatchRow[], thirdPlace: BracketConfigDto['thirdPlace'] | undefined, names: NameMap): PodiumEntryDto[] {
  const main = matches.filter((m) => !m.isThirdPlace);
  if (main.length === 0) return [];
  const finalRound = Math.max(...main.map((m) => m.bracketRound ?? 0));
  const final = main.find((m) => m.bracketRound === finalRound);
  if (!final || !RESULT_FINAL.includes(final.status) || !final.winnerCorner) return [];
  const entry = (rank: number, registrationId: string | null): PodiumEntryDto[] => {
    if (!registrationId) return [];
    const n = names.get(registrationId);
    return [{ rank, registrationId, athleteName: n?.athleteName ?? '—', clubName: n?.clubName ?? null }];
  };
  const winnerOf = (m: MatchRow) => (m.winnerCorner === 'RED' ? m.redRegistrationId : m.blueRegistrationId);
  const loserOf = (m: MatchRow) => (m.winnerCorner === 'RED' ? m.blueRegistrationId : m.redRegistrationId);
  const podium = [...entry(1, winnerOf(final)), ...entry(2, loserOf(final))];
  if (thirdPlace === 'MATCH') {
    const third = matches.find((m) => m.isThirdPlace);
    if (third && RESULT_FINAL.includes(third.status) && third.winnerCorner) podium.push(...entry(3, winnerOf(third)));
  } else if (thirdPlace === 'SHARED') {
    for (const semi of main.filter((m) => m.bracketRound === finalRound - 1)) {
      if (RESULT_FINAL.includes(semi.status) && semi.winnerCorner) podium.push(...entry(3, loserOf(semi)));
    }
  }
  return podium;
}
