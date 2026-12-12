# Jeux de données de référence Taolu

Chaque fichier `.json` de ce dossier décrit des règles de notation, les notes
saisies par les juges pour quelques passages, et les résultats attendus (notes
des groupes, note finale, classement). Le test
`src/taolu-fixtures.test.ts` recalcule tout avec le moteur et vérifie que le
résultat est identique, au millième près.

## État actuel

Les fichiers présents sont des **jeux de test construits à la main** pour
vérifier les mécanismes du moteur (`"officiel": false`). **Aucun n'a été validé
par une fédération ou un corps arbitral.**

## Ajouter un jeu de référence validé

Le cahier des charges demande de tester les formules avec des jeux de données
de référence validés. Pour en ajouter un :

1. Partir d'une feuille de résultats réelle (compétition passée) ou d'un
   exemple chiffré du règlement officiel.
2. Copier un fichier existant, renseigner `titre`, `source` (texte, édition,
   page ou compétition) et `"officiel": true`.
3. Saisir les règles (`regles`, même format que la partie Taolu d'une version
   de règlement), les notes de chaque juge et les résultats attendus tels
   qu'ils figurent sur la feuille officielle.
4. Lancer `pnpm --filter @wcp/rules-engine test`. Une différence signale soit
   une erreur de saisie, soit un réglage du règlement à corriger, soit un
   mécanisme que le moteur ne sait pas encore reproduire : dans ce cas, le
   signaler avant toute utilisation en compétition.

## Format

```json
{
  "titre": "…",
  "source": "…",
  "officiel": false,
  "regles": { "panels": […], "headJudge": {…}, "headDeductionTypes": […], "final": {…}, "ranking": {…} },
  "passages": [
    {
      "athlete": "Nom ou numéro",
      "notes": [
        { "groupe": "A", "siege": 1, "deductions": ["D1", "D1"] },
        { "groupe": "B", "siege": 1, "note": "2.51" },
        { "groupe": "C", "siege": 1, "composantes": { "DIF": "1.2", "CON": "0.3" } }
      ],
      "deductionsJugeArbitre": ["T1"],
      "attendu": { "groupes": { "A": "4.70", "B": "2.51", "C": "1.50" }, "finale": "8.61" }
    }
  ],
  "decisions": [],
  "classementAttendu": [{ "athlete": "Nom ou numéro", "rang": 1 }]
}
```
