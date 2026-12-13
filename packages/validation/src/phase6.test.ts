import { describe, expect, it } from 'vitest';
import { applySchedulesSchema, arenaPlannedStartSchema, createDisplaySchema, displayConfigSchema, planningSettingsSchema, updateDisplaySchema } from './phase6.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('phase 6 : planning', () => {
  it('exige les trois estimations, sans valeur par défaut', () => {
    expect(planningSettingsSchema.safeParse({}).success).toBe(false);
    expect(planningSettingsSchema.safeParse({ sandaChangeoverSec: 90, taoluPerformanceSec: 240 }).success).toBe(false);
    expect(planningSettingsSchema.parse({ sandaChangeoverSec: '90', taoluPerformanceSec: 240, delayThresholdMin: 15 })).toEqual({
      sandaChangeoverSec: 90,
      taoluPerformanceSec: 240,
      delayThresholdMin: 15,
    });
  });

  it('borne les valeurs', () => {
    expect(planningSettingsSchema.safeParse({ sandaChangeoverSec: -1, taoluPerformanceSec: 240, delayThresholdMin: 15 }).success).toBe(false);
    expect(planningSettingsSchema.safeParse({ sandaChangeoverSec: 0, taoluPerformanceSec: 10, delayThresholdMin: 15 }).success).toBe(false);
    expect(planningSettingsSchema.safeParse({ sandaChangeoverSec: 0, taoluPerformanceSec: 60, delayThresholdMin: 0 }).success).toBe(false);
  });

  it('accepte une heure de début avec fuseau, ou null', () => {
    expect(arenaPlannedStartSchema.safeParse({ plannedStartAt: '2026-12-13T09:00:00+01:00' }).success).toBe(true);
    expect(arenaPlannedStartSchema.safeParse({ plannedStartAt: null }).success).toBe(true);
    expect(arenaPlannedStartSchema.safeParse({ plannedStartAt: '9h' }).success).toBe(false);
    expect(applySchedulesSchema.safeParse({ mode: 'NOW' }).success).toBe(false);
    expect(applySchedulesSchema.safeParse({ mode: 'CURRENT_PROGRESS', arenaIds: [id(1)] }).success).toBe(true);
  });
});

describe('phase 6 : écrans publics', () => {
  it('un écran Sanda ou Taolu est rattaché à une aire, l’écran général à aucune', () => {
    expect(createDisplaySchema.safeParse({ name: 'Aire 1', mode: 'SANDA' }).success).toBe(false);
    expect(createDisplaySchema.safeParse({ name: 'Aire 1', mode: 'SANDA', arenaId: id(1) }).success).toBe(true);
    expect(createDisplaySchema.safeParse({ name: 'Hall', mode: 'GENERAL', arenaId: id(1) }).success).toBe(false);
    expect(createDisplaySchema.safeParse({ name: 'Hall', mode: 'GENERAL' }).success).toBe(true);
    expect(createDisplaySchema.safeParse({ name: '  ', mode: 'GENERAL' }).success).toBe(false);
  });

  it('valide les réglages d’affichage', () => {
    expect(displayConfigSchema.partial().safeParse({ generalPages: [] }).success).toBe(false);
    expect(displayConfigSchema.partial().safeParse({ generalPages: ['ARENAS', 'ARENAS'] }).success).toBe(false);
    expect(displayConfigSchema.partial().safeParse({ rotateSeconds: 2 }).success).toBe(false);
    expect(displayConfigSchema.partial().safeParse({ showLiveSheets: true, theme: 'LIGHT' }).success).toBe(true);
    expect(updateDisplaySchema.safeParse({ isActive: false }).success).toBe(true);
  });
});
