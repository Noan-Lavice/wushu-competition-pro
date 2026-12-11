import { describe, expect, it } from 'vitest';
import { athleteSchema } from './athletes.js';
import { categorySchema, createCompetitionSchema, dateOnlySchema } from './competitions.js';
import { applyImportMapping, importRowSchema, mapImportHeaders, parseFlexibleDate, parseSex } from './imports.js';

const competition = {
  name: 'Open régional',
  organizerName: 'Ligue',
  country: 'fra',
  city: 'Lyon',
  startDate: '2027-03-06',
  endDate: '2027-03-07',
  ageReferenceDate: '2027-03-06',
  disciplines: ['TAOLU'],
};

describe('compétitions', () => {
  it('accepte une compétition valide et normalise le pays', () => {
    const parsed = createCompetitionSchema.parse(competition);
    expect(parsed.country).toBe('FRA');
  });

  it('refuse une fin avant le début et une date inexistante', () => {
    expect(createCompetitionSchema.safeParse({ ...competition, endDate: '2027-03-05' }).success).toBe(false);
    expect(dateOnlySchema.safeParse('2027-02-30').success).toBe(false);
    expect(dateOnlySchema.safeParse('06/03/2027').success).toBe(false);
  });

  it('exige une catégorie de poids pour le Sanda et une épreuve pour le Taolu', () => {
    const sanda = categorySchema.safeParse({ discipline: 'SANDA', code: 'S1', name: 'Sanda', sex: 'MALE' });
    expect(sanda.success).toBe(false);
    const taolu = categorySchema.safeParse({ discipline: 'TAOLU', code: 'T1', name: 'Taolu', sex: 'MIXED' });
    expect(taolu.error?.issues[0]?.path).toEqual(['taoluEvent']);
  });

  it('refuse une date de naissance future', () => {
    const result = athleteSchema.safeParse({ firstName: 'A', lastName: 'B', birthDate: '2999-01-01', sex: 'MALE' });
    expect(result.success).toBe(false);
  });
});

describe('import des inscriptions', () => {
  it('reconnaît les en-têtes français avec ou sans accents', () => {
    const { mapping, missing, ignored } = mapImportHeaders(['NOM', 'Prénom', 'Date de naissance', 'Sexe', 'Club', 'N° licence', 'Catégorie', 'Remarque']);
    expect(mapping).toMatchObject({ lastName: 'NOM', firstName: 'Prénom', birthDate: 'Date de naissance', licenseNumber: 'N° licence', categoryCode: 'Catégorie' });
    expect(missing).toEqual([]);
    expect(ignored).toEqual(['Remarque']);
  });

  it('signale les colonnes obligatoires absentes', () => {
    expect(mapImportHeaders(['Nom', 'Prénom']).missing).toEqual(['birthDate', 'sex', 'categoryCode']);
  });

  it('lit les dates françaises et ISO, refuse les dates impossibles', () => {
    expect(parseFlexibleDate('05/03/2012')).toBe('2012-03-05');
    expect(parseFlexibleDate('5.3.2012')).toBe('2012-03-05');
    expect(parseFlexibleDate('2012-03-05')).toBe('2012-03-05');
    expect(parseFlexibleDate('31/02/2012')).toBeNull();
    expect(parseFlexibleDate('2012')).toBeNull();
  });

  it('lit le sexe sous plusieurs formes', () => {
    expect(parseSex('H')).toBe('MALE');
    expect(parseSex('Féminin')).toBe('FEMALE');
    expect(parseSex('x')).toBeNull();
  });

  it('valide une ligne et explique chaque erreur', () => {
    const { mapping } = mapImportHeaders(['Nom', 'Prénom', 'Date de naissance', 'Sexe', 'Catégorie', 'Poids']);
    const ok = importRowSchema.safeParse(
      applyImportMapping({ Nom: ' Li ', Prénom: 'Wei', 'Date de naissance': '01/09/2011', Sexe: 'F', Catégorie: 'TJ-F', Poids: '48,5' }, mapping),
    );
    expect(ok.success && ok.data).toMatchObject({ lastName: 'Li', birthDate: '2011-09-01', sex: 'FEMALE', declaredWeightKg: '48.5' });

    const bad = importRowSchema.safeParse(applyImportMapping({ Nom: '', Prénom: 'X', 'Date de naissance': '2011', Sexe: '?', Catégorie: '' }, mapping));
    expect(bad.success).toBe(false);
    const messages = bad.error!.issues.map((i) => i.message);
    expect(messages).toEqual(
      expect.arrayContaining(['Nom manquant', 'Catégorie manquante', 'Date de naissance illisible : « 2011 » (attendu JJ/MM/AAAA)', 'Sexe illisible : « ? » (attendu M ou F)']),
    );
  });
});
