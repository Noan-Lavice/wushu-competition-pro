# Application mobile des officiels (phase 5)

Application Expo / React Native pour les juges, arbitres et secrétaires de
table : appairage au serveur local par QR code, saisies Sanda et Taolu,
chronomètre, validation, file d'attente hors connexion.

Conception : [docs/architecture/module-mobile.md](../../docs/architecture/module-mobile.md).
Guide d'utilisation : [docs/user-guides/utiliser-l-application-mobile.md](../../docs/user-guides/utiliser-l-application-mobile.md).

> **État** : le code est écrit et vérifié (types, tests, paquets Android et
> iOS compilés par Metro / Hermes, projets natifs générés). **Aucun fichier
> installable (APK, IPA) n'a encore été produit et l'application n'a été
> essayée sur aucun vrai téléphone ou tablette.**

Appareils visés : Android 7.0 ou plus récent (API 24), iOS 16.4 ou plus
récent ; téléphones et tablettes.

## Organisation

| Dossier | Contenu |
|---|---|
| `app/` | écrans (expo-router : un fichier = un écran) |
| `src/state/` | état de l'appareil (appairage, session, file, temps réel), requêtes, droits |
| `src/lib/` | client REST, base SQLite, stockage sécurisé, formats d'affichage |
| `src/components/` | composants d'interface, barre de synchronisation, chronomètre |

La file d'attente et l'envoi des saisies sont dans `packages/sync`
(`@wcp/sync`), partagé avec les tests du serveur.

## Commandes

```bash
pnpm --filter @wcp/mobile typecheck      # types
pnpm --filter @wcp/mobile test           # tests unitaires
pnpm --filter @wcp/mobile start          # serveur de développement Expo
pnpm --filter @wcp/mobile export:android # paquet JavaScript Android (sans APK)
pnpm --filter @wcp/mobile export:ios     # paquet JavaScript iOS (sans IPA)
pnpm --filter @wcp/mobile build:web      # version navigateur, pour les tests e2e uniquement
```

Les dossiers `android/` et `ios/` sont **générés** par `expo prebuild` à
partir de `app.json` ; ils ne sont pas versionnés.

## Construire l'APK Android (installation hors ligne)

Prérequis sur le poste de construction : Node.js 22, pnpm 10, **JDK 17 ou
plus récent**, **kit Android (Android SDK)** avec la plateforme 37
(Android Studio l'installe). Internet est nécessaire pendant la construction
(Gradle télécharge ses dépendances), pas pendant la compétition.

```bash
pnpm install
pnpm build                                   # paquets @wcp/* partagés
cd apps/mobile
npx expo prebuild --platform android --clean
cd android
./gradlew assembleRelease                    # gradlew.bat sous Windows
```

Fichier produit : `android/app/build/outputs/apk/release/app-release.apk`.
Installation : copier l'APK sur le téléphone et autoriser « sources
inconnues », ou `adb install app-release.apk`.

**Signature** : le projet généré signe la version « release » avec la clé de
débogage d'Expo. C'est suffisant pour des essais. Avant une diffusion réelle,
créer une clé propre à l'organisation et la déclarer dans
`android/app/build.gradle` (à conserver précieusement : une mise à jour doit
être signée avec la même clé).

Autre possibilité : le service de construction d'Expo (EAS Build, compte
Expo et Internet nécessaires), profil produisant un APK.

## Construire pour iPhone et iPad

Apple impose un **Mac avec Xcode** (ou le service EAS Build) et un **compte
développeur Apple** pour installer l'application sur des appareils :

```bash
cd apps/mobile
npx expo prebuild --platform ios --clean
npx expo run:ios --configuration Release --device
```

Diffusion à plusieurs officiels : TestFlight (Internet nécessaire à
l'installation), ou distribution « ad hoc » limitée aux appareils déclarés
dans le compte Apple. Choix à faire par l'organisation.

## Réseau local et sécurité

* Le serveur est en **HTTP** sur le réseau local (HTTPS en phase 7).
  Android : trafic en clair autorisé (`usesCleartextTraffic`). iOS :
  `NSAllowsLocalNetworking` et message d'autorisation « réseau local » ;
  iOS demande l'autorisation au premier accès au serveur. L'accès HTTP par
  adresse IP sur iOS récent est **à vérifier sur un vrai iPhone**.
* Secret d'appareil et jeton de session dans SecureStore (Keychain iOS,
  Keystore Android), jamais dans la base SQLite.
* Permissions demandées : caméra (lecture du QR code uniquement), état du
  réseau, vibration. Le micro est explicitement exclu.

## Version de test navigateur

`build:web` produit une version navigateur **réservée aux tests
automatiques** (`tests/e2e/specs/phase5.spec.ts`) : même code, base sql.js
et stockage du navigateur à la place de SQLite et SecureStore. Elle n'est
pas destinée aux officiels.
