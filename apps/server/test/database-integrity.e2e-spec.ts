import { createPrismaClient, type PrismaClient } from '@wcp/database';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createCompetition } from './helpers.js';

/**
 * Règles d'intégrité garanties par PostgreSQL lui-même (migrations SQL),
 * indépendamment du code applicatif.
 */
describe("Règles d'intégrité de la base", () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = createPrismaClient({ url: inject('databaseUrl') });
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('rend une version de règlement validée immuable', async () => {
    const ruleSet = await prisma.ruleSet.create({
      data: { code: `TEST_${Date.now()}`, name: 'Règlement de test', discipline: 'SANDA', scope: 'COMPETITION' },
    });
    const version = await prisma.ruleVersion.create({
      data: {
        ruleSetId: ruleSet.id,
        version: '1.0',
        config: { roundsCount: 'à valider' },
        sourceTitle: 'Texte fourni par l’organisateur',
      },
    });
    // Brouillon : modifiable.
    await prisma.ruleVersion.update({ where: { id: version.id }, data: { config: { roundsCount: 'v2' } } });
    await prisma.ruleVersion.update({
      where: { id: version.id },
      data: { status: 'VALIDATED', validatedAt: new Date() },
    });
    await expect(
      prisma.ruleVersion.update({ where: { id: version.id }, data: { config: { roundsCount: 'modifié' } } }),
    ).rejects.toThrow();
    await expect(prisma.ruleVersion.delete({ where: { id: version.id } })).rejects.toThrow();
    // Seule transition permise : retrait.
    const retired = await prisma.ruleVersion.update({ where: { id: version.id }, data: { status: 'RETIRED' } });
    expect(retired.status).toBe('RETIRED');
    await expect(
      prisma.ruleVersion.update({ where: { id: version.id }, data: { status: 'DRAFT' } }),
    ).rejects.toThrow();
  });

  it("refuse une attribution de rôle sur une aire d'une autre compétition", async () => {
    const a = await createCompetition(prisma, 'Intégrité A');
    const b = await createCompetition(prisma, 'Intégrité B');
    const user = await prisma.user.create({
      data: { username: `integ${Date.now()}`, displayName: 'Test', passwordHash: 'x' },
    });
    const role = await prisma.role.findUniqueOrThrow({ where: { code: 'ARENA_MANAGER' } });
    await expect(
      prisma.userRole.create({
        data: { userId: user.id, roleId: role.id, competitionId: a.id, arenaId: b.arenas[0]!.id },
      }),
    ).rejects.toThrow();
    // Une aire sans compétition est refusée (CHECK).
    await expect(
      prisma.userRole.create({ data: { userId: user.id, roleId: role.id, arenaId: a.arenas[0]!.id } }),
    ).rejects.toThrow();
  });

  it('empêche deux attributions globales identiques (NULLS NOT DISTINCT)', async () => {
    const user = await prisma.user.create({
      data: { username: `nulls${Date.now()}`, displayName: 'Test', passwordHash: 'x' },
    });
    const role = await prisma.role.findUniqueOrThrow({ where: { code: 'VIEWER' } });
    await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } });
    await expect(prisma.userRole.create({ data: { userId: user.id, roleId: role.id } })).rejects.toThrow();
  });

  it('refuse des dates de compétition incohérentes et des poids négatifs', async () => {
    await expect(
      prisma.competition.create({
        data: {
          name: 'Dates invalides',
          organizerName: 'Test',
          country: 'FRA',
          city: 'Paris',
          startDate: new Date('2027-03-07'),
          endDate: new Date('2027-03-06'),
        },
      }),
    ).rejects.toThrow();

    const comp = await createCompetition(prisma, 'Poids');
    await expect(
      prisma.weightCategory.create({
        data: { competitionId: comp.id, code: 'X', name: 'X', sex: 'MALE', minWeightKg: 60, maxWeightKg: 56 },
      }),
    ).rejects.toThrow();
  });

  it('interdit la suppression d’un combat validé', async () => {
    const comp = await createCompetition(prisma, 'Combat validé');
    const category = await prisma.category.create({
      data: { competitionId: comp.id, discipline: 'SANDA', code: 'TEST', name: 'Test', sex: 'MALE' },
    });
    const match = await prisma.match.create({
      data: {
        competitionId: comp.id,
        categoryId: category.id,
        number: 1,
        roundsCount: 3,
        roundDurationSec: 120,
        restDurationSec: 60,
        status: 'VALIDATED',
      },
    });
    await expect(prisma.match.delete({ where: { id: match.id } })).rejects.toThrow();
    // Un combat non validé peut être supprimé.
    const draft = await prisma.match.create({
      data: {
        competitionId: comp.id,
        categoryId: category.id,
        number: 2,
        roundsCount: 3,
        roundDurationSec: 120,
        restDurationSec: 60,
      },
    });
    await prisma.match.delete({ where: { id: draft.id } });
  });
});
