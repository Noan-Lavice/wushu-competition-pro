# Rapport de fin de phase 7 — Installation et exploitation

Date : 13 décembre 2026 · Branche : `phase-7-installation` · Version : 0.7.0

> **En résumé** : Wushu Competition Pro s'installe sous Windows avec un seul
> fichier (`WushuCompetitionPro-0.7.0-installation.exe`, 61 Mo) qui contient
> le serveur, l'interface, Node.js et une base PostgreSQL 16 privée. Le
> serveur se démarre et s'arrête par des raccourcis, sans aucune commande.
> Les sauvegardes sont automatiques (toutes les 30 minutes) ou manuelles,
> vérifiées par une **restauration d'essai**, et la **restauration réelle a
> été testée**. HTTPS est disponible avec une autorité de certification propre
> à chaque installation, et une procédure pour chaque type d'appareil. Le
> guide d'utilisation complet (18 sujets) est installé avec le programme.
> L'installateur a été **essayé de bout en bout sur une vraie machine
> Windows** (Windows Server 2025 de GitHub) : installation, démarrage,
> connexion, sauvegarde, restauration, HTTPS, arrêt, désinstallation et
> réinstallation, **21 étapes sur 21 réussies**. **Aucun essai sur un vrai PC
> d'organisateur** (Windows 10 / 11, assistant à l'écran) ni sur de vrais
> appareils.

## 1. Ce qui a été développé

**Installateur Windows (Inno Setup)**

* Un fichier `.exe` : serveur, interface web, application d'affichage,
  **Node.js** et **PostgreSQL 16** (binaires officiels EnterpriseDB) embarqués,
  bibliothèques Visual C++ comprises. Windows 10 (1809) ou 11, 64 bits.
* À l'installation : base PostgreSQL privée créée (port 54329, accessible
  seulement depuis le PC lui-même, mots de passe tirés au hasard), schéma de
  la base appliqué, compte `admin` créé avec un **mot de passe aléatoire
  affiché sur la dernière page** (copie dans un fichier lisible par un
  administrateur seulement), **règle du pare-feu Windows** (ports 4000 et
  4443, réseaux Privé et Domaine ; Public en option).
* Raccourcis (menu Démarrer, Bureau en option) : **Démarrer**, **Arrêter**,
  **État du serveur et adresses**, **Guide d'utilisation**, **Dossier des
  sauvegardes**, **Journaux**, **Désinstaller**. Option « démarrer à chaque
  ouverture de session ».
* **Mise à jour** : relancer un installateur plus récent arrête le serveur,
  remplace le programme, garde les données et met la base à jour.
* **Désinstallation** : programme et règle du pare-feu retirés, **données
  conservées** (base, sauvegardes, certificats) dans
  `C:\ProgramData\Wushu Competition Pro`.
* Pas de service Windows (choix expliqué au point 7) : le serveur tourne
  dans la session ouverte et s'arrête à la fermeture de session.
* Construction automatique sur GitHub Actions (`.github/workflows/windows.yml`) :
  paquet, installateur, puis **essai complet sur une machine Windows** et
  publication en pré-version.

**Sauvegardes et restauration (page Sauvegardes)**

* **Sauvegarde complète** de la base (format PostgreSQL), **manuelle** ou
  **automatique** (toutes les 30 minutes, 48 gardées, réglable), chaque
  fichier accompagné d'un manifeste avec son empreinte SHA-256.
* **Dossier au choix** (disque interne ou externe, clé USB, dossier réseau
  `\\serveur\partage`), testé avant d'être accepté, espace libre affiché, et
  **copie supplémentaire** facultative vers un second dossier.
* **Vérification** : empreinte, lecture complète et **restauration d'essai**
  dans une base temporaire, avec le nombre de compétitions, athlètes,
  combats… retrouvés. Un fichier modifié est signalé « abîmé ».
* **Restauration réelle** : confirmation en tapant `RESTAURER`, sauvegarde
  de sécurité « Avant restauration » faite d'abord, serveur en maintenance
  pendant l'opération, retour à l'état précédent si elle échoue, base mise à
  jour si la sauvegarde vient d'une version plus ancienne, **toutes les
  sessions fermées** (appareils des officiels compris), écrans publics
  rechargés. Une sauvegarde d'une version **plus récente** est refusée.
* **Export d'une compétition** (fichier JSON, sans mots de passe ni jetons),
  **ajout d'un fichier** de sauvegarde venu d'un autre PC, **relecture du
  dossier**, téléchargement, suppression, historique.
* **Alertes** : dernier échec, aucune sauvegarde récente, dossier inutilisable,
  copie impossible ; tout est tracé dans le journal d'audit.

**HTTPS local**

* Une **autorité de certification propre à chaque installation** (créée au
  premier démarrage, valable 10 ans) signe le certificat du serveur (noms du
  PC et **toutes ses adresses IP**, refait seul si l'adresse change).
* L'application est servie en **HTTP (port 4000) et HTTPS (port 4443)** : le
  HTTP reste disponible pour les téléviseurs et appareils qui n'acceptent pas
  d'autorité ajoutée.
* Page publique **/certificat** : empreinte de l'autorité, téléchargement, et
  **procédure pas à pas** pour Android, iPhone / iPad, Windows, Mac et
  téléviseurs. QR code de cette page sur la page Serveur et réseau.

**Configuration réseau (page Serveur et réseau)**

* Pour chaque carte réseau : adresse à saisir, **QR code**, adresse HTTPS,
  boutons de copie.
* **Diagnostic du pare-feu Windows** : règle présente, active, réseaux
  couverts, catégorie de chaque réseau (Public / Privé) avec le message à
  suivre.
* Liste des causes fréquentes de connexion impossible.

**Documentation**

* **Guide d'utilisation en 18 sujets** (`docs/guide/`), installé en HTML et
  ouvert par le raccourci « Guide d'utilisation » : présentation,
  installation, base de données, démarrage / arrêt, Wi-Fi, Android,
  iPhone / iPad, création d'une compétition, inscriptions, import Excel,
  pesées, Sanda, Taolu, aires, écrans publics, sauvegarde / restauration,
  problèmes réseau, utilisateurs et droits.
* [API phase 7](../api/api-phase-7.md), architecture (section Exploitation),
  [infrastructure Windows](../../infrastructure/windows/README.md).

**Autres**

* Migrations appliquées par le serveur lui-même (sans l'outil Prisma,
  absent du paquet), compatibles avec l'historique existant.
* Application mobile : version lue dans `app.json` pour les constructions
  APK / iOS ; la branche `mobile-builds` est fusionnée dans cette phase.

## 2. Ce qui fonctionne réellement

**Dans le navigateur, contre le vrai serveur** (captures dans
`/mnt/project-files/phase7/`) :

1. Page **Sauvegardes** : sauvegarde manuelle, **vérification** (« Sauvegarde
   intacte », restauration d'essai en 0,5 s avec les comptages), puis
   **restauration réelle** : « Restauration terminée », session fermée,
   reconnexion, données revenues à l'état sauvegardé.
2. Page **Serveur et réseau** : adresse et QR code, état HTTPS, empreinte de
   l'autorité, noms et adresses couverts.
3. Page **Certificat** : empreinte, procédures par appareil, téléchargement.
4. Interface ouverte en **HTTPS** : connexion, cookie de session « Secure »,
   navigation.

**Par les tests d'intégration (serveur + PostgreSQL 16)** : restauration
d'essai, maintenance (503), restauration réelle avec sessions fermées et
réglages de l'installation gardés, retour arrière par la sauvegarde de
sécurité, fichier abîmé refusé, sauvegarde d'une version plus récente
refusée, **import d'une sauvegarde d'une version précédente puis mise à jour
de la base**, export JSON sans secrets, rotation des sauvegardes
automatiques, échec signalé, API et temps réel en HTTPS.

**Sur une machine Windows (GitHub Actions, Windows Server 2025)** :

Essai automatique de l'installateur construit (script
`infrastructure/windows/tester-installation.ps1`, 2 minutes, rapport et
captures dans la pré-version `windows-v0.7.0-essai.4` du dépôt et dans
`/mnt/project-files/phase7/`) :

1. **Installation** silencieuse : programme dans `C:\Program Files`, base
   PostgreSQL 16.16 créée, fichier du mot de passe réservé aux
   administrateurs, règle du pare-feu (Domaine et Privé, ports 4000 et 4443),
   7 raccourcis.
2. **Démarrage** par le script du raccourci : serveur prêt en 8 secondes.
3. **Connexion** `admin` avec le mot de passe généré, changement de mot de
   passe exigé puis accepté, création d'une compétition.
4. **Sauvegarde** dans `C:\ProgramData\Wushu Competition Pro\sauvegardes`,
   **vérification** par restauration d'essai, **restauration réelle** en
   2 secondes avec sauvegarde de sécurité : données revenues, sessions fermées.
5. **HTTPS** : autorité ajoutée aux certificats de confiance de Windows,
   certificat accepté pour `localhost`, le nom du PC et son adresse IP ;
   page de connexion ouverte en HTTPS dans Edge (capture).
6. **Arrêt** par le raccourci (serveur et base arrêtés), **redémarrage** avec
   les données conservées, script **État du serveur** (adresses, pare-feu).
7. **Désinstallation** : programme et règle retirés, base et sauvegardes
   conservées ; **réinstallation** : mot de passe et compétition retrouvés.

## 3. Tests effectués

| Suite | Commande | Résultat |
|---|---|---|
| Typage de tout le monorepo | `pnpm typecheck` | OK (21 tâches) |
| Tests unitaires | `pnpm test` | **259 réussis** (233 en phase 6) |
| Tests d'intégration (serveur + PostgreSQL 16) | `pnpm test:integration` | **124 réussis** (105 en phase 6) |
| Parcours navigateur (Playwright, Chrome) | `pnpm test:e2e` | **33 réussis** en une passe (29 + 4 phase 7) |
| Essai de l'installateur sous Windows | GitHub Actions | **21 étapes sur 21 réussies** (4e construction ; les 3 premières ont révélé des défauts, corrigés) |

Nouveaux tests :

* **Unitaires (26)** : migrateur (empreintes identiques à Prisma),
  validation des réglages de sauvegarde, noms et manifestes de fichiers,
  lecture du diagnostic pare-feu (règle absente, désactivée, réseau Public
  non couvert…), mise en forme des tailles et libellés.
* **Intégration (19)** : les 19 cas du point 2.
* **Navigateur (4)** : page Certificat, page Serveur et réseau, connexion en
  HTTPS, sauvegarde → vérification → restauration depuis l'interface.
* **Essai Windows** : script `infrastructure/windows/tester-installation.ps1`,
  rejoué à chaque construction.

Défauts trouvés et corrigés pendant la phase : paquet du serveur incomplet
avec un réglage de pnpm (bibliothèque `cookie` dans une mauvaise version :
le serveur ne démarrait pas), déploiement pnpm impossible entre deux lecteurs
sous Windows, **PostgreSQL qui gardait le journal de démarrage verrouillé**
(sous Windows, le serveur semblait arrêté alors qu'il tournait encore ; il
n'était donc jamais arrêté, ni à la désinstallation), script « État » en
erreur avec une seule carte réseau, nom de fichier trop long qui cachait le
bouton Supprimer de l'historique des sauvegardes.

## 4. Problèmes et limites

* **Jamais installé sur un vrai PC d'organisateur** ni sous Windows 10 ;
  l'essai automatique se fait sur Windows Server 2025 en mode silencieux
  (l'assistant graphique n'a pas été parcouru à l'écran).
* L'installateur **n'est pas signé** : SmartScreen affiche un avertissement
  (procédure dans le guide). Un certificat de signature de code est payant.
* **Pas de service Windows** : le serveur s'arrête à la fermeture de session
  et ne redémarre pas seul après une coupure de courant (option « démarrer à
  l'ouverture de session » à cocher).
* Le dossier des données est modifiable par les utilisateurs du PC, et le
  fichier de configuration (qui contient le mot de passe de la base) leur est
  lisible : prévu pour un PC dédié à la compétition.
* Une stratégie de groupe qui interdit les scripts PowerShell (PC
  d'entreprise ou d'école) empêcherait les raccourcis de fonctionner.
* **Application mobile en HTTP seulement** : HTTPS non essayé depuis
  l'application (réglage réseau Android à faire). Les navigateurs des
  tablettes peuvent utiliser HTTPS après installation de l'autorité.
* Passage à une future version majeure de PostgreSQL (17, 18…) non prévu :
  il demandera une sauvegarde puis une restauration.
* **Exports PDF et Excel des résultats non faits** (impression par le
  navigateur depuis la phase 4). **Durée de conservation des données
  (RGPD)** non gérée : à définir.
* Toujours vrai : aucun essai sur de vrais téléphones, tablettes ou
  téléviseurs, ni sur le Wi-Fi d'une salle ; pas d'ESLint.

## 5. Ce qui reste à faire

* **Répétition générale sur place** : installer sur le PC de l'organisateur,
  une tablette par aire, un téléphone, un téléviseur, le Wi-Fi de la salle,
  une coupure de courant et une restauration.
* Exports PDF / Excel si nécessaires ; durée de conservation RGPD.
* Signature de l'installateur et de l'application mobile (comptes à créer).
* Les 7 phases prévues sont livrées : la suite dépend de vos retours.

## 6. Points à valider

**Nouveaux (installation et exploitation)**

1. **Pas de service Windows** : le serveur tourne dans la session ouverte.
   Convient-il, ou faut-il qu'il démarre seul avec Windows, sans session ?
2. **PC dédié** : données modifiables par tous les utilisateurs du PC. Le PC
   serveur sera-t-il réservé à la compétition ?
3. **Pare-feu** : réseaux Privé et Domaine seulement par défaut (Public en
   option à l'installation). D'accord ?
4. **HTTP gardé à côté de HTTPS** (téléviseurs, appareils sans autorité
   installée). Faut-il au contraire imposer HTTPS là où c'est possible ?
5. **Sauvegardes automatiques** : toutes les 30 minutes, 48 gardées (24 h) ;
   seul l'administrateur y a accès. Ces valeurs vous conviennent-elles ?
   Faut-il donner l'accès au directeur de compétition ?
6. **Mot de passe initial** affiché à la fin de l'installation (et gardé dans
   un fichier réservé aux administrateurs) : convient-il ?
7. **Exports PDF / Excel** des résultats : nécessaires, et lesquels ?
8. **Durée de conservation des données personnelles** (RGPD) : combien de
   temps garder athlètes et résultats ?
9. **Signature** : souhaitez-vous acheter un certificat de signature de code
   (installateur) et un compte développeur Apple (application iPhone) ?
10. **PC de l'organisateur** : quelle version de Windows, et est-il géré par
    une entreprise ou une école (scripts PowerShell autorisés) ?

**Toujours ouverts** : les 37 points du [rapport de la phase 6](phase-6.md#7-points-à-valider-avant-la-phase-7)
(écrans publics, application mobile, règles Taolu et Sanda, règlements,
âge, pesée, dossards…), en particulier les **règles officielles** à saisir
dans **Règlements** : aucune valeur réglementaire n'est fournie par défaut.
