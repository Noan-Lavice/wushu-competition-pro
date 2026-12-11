import { applyImportMapping, mapImportHeaders, updateRuleVersionSchema } from '@wcp/validation';
import { describe, expect, it } from 'vitest';
import { ageRange, formatDay, formatKg, weightRange } from './labels';
import { describeConfigPath } from './rule-paths';
import { cellToText, decodeCsv, parseCsvText, tableToRecords } from './spreadsheet';

describe('lecture des fichiers d’import', () => {
  it('convertit les cellules Excel en texte (dates en AAAA-MM-JJ)', () => {
    expect(cellToText(new Date(Date.UTC(2010, 4, 3)))).toBe('2010-05-03');
    expect(cellToText(60.5)).toBe('60.5');
    expect(cellToText(null)).toBe('');
    expect(cellToText('  Dupont ')).toBe('Dupont');
  });

  it('prend la première ligne non vide comme en-têtes et ignore les lignes vides', () => {
    const sheet = tableToRecords([
      [null, null],
      ['Nom', 'Prénom', 'Nom'],
      ['Dupont', 'Jean', 'X'],
      ['', '', ''],
      ['Martin', 'Léa', null],
    ]);
    expect(sheet.headers).toEqual(['Nom', 'Prénom', 'Nom (2)']);
    expect(sheet.records).toEqual([
      { Nom: 'Dupont', Prénom: 'Jean', 'Nom (2)': 'X' },
      { Nom: 'Martin', Prénom: 'Léa', 'Nom (2)': '' },
    ]);
  });

  it('lit un CSV Excel français (point-virgule, Windows-1252)', async () => {
    // « Prénom;Né » encodé en Windows-1252 (é = 0xE9) : invalide en UTF-8.
    const bytes = new Uint8Array([0x50, 0x72, 0xe9, 0x6e, 0x6f, 0x6d, 0x3b, 0x4e, 0xe9, 0x0a, 0x4c, 0xe9, 0x61, 0x3b, 0x31]);
    const text = decodeCsv(bytes.buffer);
    expect(text.startsWith('Prénom;Né')).toBe(true);
    const sheet = await parseCsvText(text);
    expect(sheet.records).toEqual([{ Prénom: 'Léa', Né: '1' }]);
  });

  it('retire la marque d’ordre UTF-8 et reconnaît les colonnes', async () => {
    const csv = '﻿Nom;Prénom;Date de naissance;Sexe;Catégorie;Commentaire\nDupont;Jean;03/05/2010;M;S_JUN_M_60;rien\n';
    const sheet = await parseCsvText(decodeCsv(new TextEncoder().encode(csv).buffer as ArrayBuffer));
    const { mapping, missing, ignored } = mapImportHeaders(sheet.headers);
    expect(missing).toEqual([]);
    expect(ignored).toEqual(['Commentaire']);
    expect(applyImportMapping(sheet.records[0]!, mapping)).toEqual({
      lastName: 'Dupont',
      firstName: 'Jean',
      birthDate: '03/05/2010',
      sex: 'M',
      categoryCode: 'S_JUN_M_60',
    });
  });
});

describe('libellés', () => {
  it('formate dates, poids et fourchettes', () => {
    expect(formatDay('2026-03-14')).toBe('14/03/2026');
    expect(formatKg('60.5')).toBe('60,5 kg');
    expect(weightRange('56', '60')).toBe('56 à 60 kg');
    expect(weightRange(null, '48')).toBe('jusqu’à 48 kg');
    expect(weightRange('90', null)).toBe('plus de 90 kg');
    expect(ageRange(15, 17)).toBe('15 à 17 ans');
    expect(ageRange(18, null)).toBe('18 ans et plus');
  });
});

describe('éditeur de version de règlement', () => {
  it('localise les erreurs de configuration en français', () => {
    expect(describeConfigPath('config.ageCategories.2.code')).toBe("Catégorie d'âge n°3 — code");
    expect(describeConfigPath('config.weightCategories.0.maxWeightKg')).toBe('Catégorie de poids n°1 — poids maximum');
    expect(describeConfigPath('config.ageCalculationMode')).toBe("Calcul de l'âge");
  });

  it('refuse une configuration sans mode de calcul de l’âge (aucune valeur par défaut)', () => {
    const result = updateRuleVersionSchema.safeParse({ config: { ageCalculationMode: '' } });
    expect(result.success).toBe(false);
  });
});
