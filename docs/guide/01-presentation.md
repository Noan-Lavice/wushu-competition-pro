# Présentation

Wushu Competition Pro gère une compétition de Wushu (Taolu et Sanda) de bout
en bout : règlements, inscriptions, pesées, tableaux, arbitrage, notation,
chronométrage, résultats et affichage public.

Tout fonctionne **sur le réseau local de la salle, sans Internet** : un
ordinateur Windows sert de serveur, les autres appareils (ordinateurs,
tablettes, téléphones, téléviseurs) s'y connectent par le Wi-Fi ou par câble.
Les données restent sur cet ordinateur.

## Les éléments

| Élément | Rôle | Où |
|---|---|---|
| **Serveur** | Base de données, chronomètres officiels, validations, résultats | Ordinateur Windows de l'organisation (« PC serveur ») |
| **Interface web** | Gestion, table de marque, pupitres, résultats | Navigateur de n'importe quel appareil du réseau |
| **Application mobile** | Saisies des juges et arbitres, y compris pendant une coupure du Wi-Fi | Tablettes et téléphones Android, iPhone et iPad |
| **Écrans publics** | Combat ou passage en cours, résultats, podiums | Navigateur d'un téléviseur ou d'un ordinateur relié à un écran |

Le serveur est **la seule autorité** : le chronomètre officiel tourne sur le
serveur, et un résultat n'est officiel qu'une fois validé sur le serveur. Les
tablettes et les écrans affichent ce que le serveur leur transmet.

## Les règlements ne sont pas fournis

Le logiciel ne contient **aucune règle officielle préremplie** (IWUF,
fédération). Catégories, durées, points, pénalités, notes et départages sont
saisis par l'organisation à partir du texte officiel, puis **validés** : une
version validée n'est plus modifiable. Ce qui n'est pas confirmé est noté dans
les **points à valider** de la version.

## Le guide

1. Présentation (cette page)
2. [Installation sous Windows](02-installation-windows.md)
3. [Base de données](03-base-de-donnees.md)
4. [Démarrer et arrêter le serveur](04-demarrer-et-arreter.md)
5. [Réseau Wi-Fi de la salle](05-reseau-wifi.md)
6. [Tablettes et téléphones Android](06-android.md)
7. [iPhone et iPad](07-iphone-ipad.md)
8. [Créer une compétition](08-creer-une-competition.md)
9. [Inscrire les athlètes](09-inscrire-les-athletes.md)
10. [Importer depuis Excel](10-import-excel.md)
11. [Pesées](11-pesees.md)
12. [Sanda : combats](12-sanda.md)
13. [Taolu : passages, notes et classements](13-taolu.md)
14. [Aires de compétition](14-aires.md)
15. [Écrans publics](15-ecrans-publics.md)
16. [Sauvegarde et restauration](16-sauvegarde-restauration.md)
17. [Problèmes de réseau](17-problemes-reseau.md)
18. [Utilisateurs et droits](18-utilisateurs-et-droits.md)

## Ce qui n'a pas encore été essayé

Le logiciel est testé automatiquement (tests unitaires, d'intégration et de
bout en bout, installateur essayé sur un Windows de test). Il n'a **pas
encore été utilisé lors d'une vraie compétition**, ni avec de vraies
tablettes, de vrais téléphones ou de vrais téléviseurs. Faites une
**répétition complète sur place**, avec le Wi-Fi réel et tous les appareils,
avant le jour de la compétition.
