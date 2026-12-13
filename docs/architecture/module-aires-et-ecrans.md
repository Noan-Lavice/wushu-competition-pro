# Aires et écrans publics — conception (phase 6)

Deux besoins, une même règle : **le serveur central reste l'autorité**. Le
suivi des aires et les écrans publics ne font que **lire** l'état officiel
(chronomètre, événements validés, notes, classements) ; ils n'écrivent rien
dans le déroulé d'un combat ou d'un passage.

## 1. Suivi de toutes les aires

Page web **Aires** (`/aires`), permission `arenas.read` pour consulter,
`arenas.manage` pour modifier. Une seule requête
(`GET /competitions/:id/arenas-overview`) donne, pour chaque aire :

* son état (active, en pause, fermée) et son heure de début prévue ;
* son programme Sanda et / ou Taolu : élément en cours (avec chronomètre pour
  un combat), 3 suivants, avancement « X / Y terminés », motifs qui empêchent
  de lancer le combat ou le passage suivant (repris des pupitres des phases 3 et 4) ;
* fin estimée et retard ;
* jury par fonction, appareils autorisés, écrans connectés, alertes
  (aire en pause, aucun appareil, heure de début manquante, deux disciplines
  sur la même aire) ;
* les officiels placés sur **plusieurs aires** (signalés, pas interdits).

La page se met à jour par le temps réel (`arenas:changed`, `arena:changed`,
`matches:changed`, `performances:changed`) et l'horloge du serveur.

### Horaires prévus et retards

```
durées estimées (organisation)          programme de l'aire (ordre officiel)
  temps entre deux combats                combats : rounds × durée + repos (règlement)
  durée d'un passage Taolu                passages : durée estimée
  seuil d'alerte                                  │
            │                                     ▼
            └──────────────▶  baselineSchedule (heure de début prévue)
                              → scheduledAt de chaque combat / passage
                              projectProgramme (maintenant, élément en cours)
                              → début estimé, fin estimée, retard
```

* Les **durées sont des estimations de l'organisation**, pas des règles :
  aucune valeur par défaut, rien n'est calculé tant qu'elles ne sont pas
  saisies (`competition_settings`, clé `planning`).
* « Calculer les horaires prévus » fixe le plan d'origine depuis l'heure de
  début de chaque aire ; « Recaler sur l'avancement » décale seulement les
  éléments pas encore commencés.
* Retard d'une aire = écart entre le début estimé du prochain élément et son
  horaire prévu ; alerte au-delà du seuil.
* Une aire qui accueille Sanda **et** Taolu a deux programmes estimés
  séparément (l'ordre réel entre disciplines n'est pas connu du serveur).

## 2. Écrans publics

```
Interface web (Écrans publics)        Serveur                         Téléviseur (navigateur)
  « Nouvel écran » ───────────▶  public_display_settings
                                 (empreinte SHA-256 du jeton,
                                  contenu, aire, réglages)
  lien + QR code ◀── montré une seule fois
                                                       ouvre /ecran/?t=<jeton>
                                                       jeton gardé sur l'appareil,
                                                       retiré de l'adresse
                                 ◀── GET /api/display/view (x-wcp-display)
                                 vue publique filtrée ──▶ affichage
                                 ◀── Socket.IO (auth.displayToken)
                                 salles : display, compétition, aire
                                 événements (identifiants seulement) ──▶ relecture de la vue
```

### Ce qu'un écran peut voir

* Un écran n'a **ni compte ni session** : son jeton ne donne accès qu'à sa
  propre vue publique (`GET /api/display/view`) et à ses salles temps réel.
  Il ne peut rejoindre aucune autre salle ni appeler aucune autre route.
* La vue est construite par le serveur **avec le minimum** : noms des
  athlètes et dossard, club / pays selon les réglages, jamais de nom de juge (les
  feuilles et notes sont repérées par le numéro de siège), jamais
  d'information personnelle (date de naissance, poids, contact…).
* Résultats : à partir de la **validation** (réglage par défaut) ou de la
  **publication** (`publishedOnly`). Podiums et médailles : classements
  **publiés** uniquement.
* Prudence par défaut : points des juges pendant un combat et notes Taolu
  avant validation **masqués** tant que l'organisation ne les active pas
  (points à valider).

### Chronomètre

Le téléviseur reçoit l'état brut du chronomètre officiel (phase, début du
segment en heure serveur, temps écoulé) et mesure l'écart entre son horloge
et celle du serveur (`time:sync`, toutes les 60 s). Il calcule le temps restant
localement, 4 à 5 fois par seconde, sans jamais décider de la fin d'un round :
seul le serveur arrête le chronomètre.

### Vie d'un lien

| Action (interface) | Effet sur le téléviseur | Réponse du serveur |
|---|---|---|
| Désactiver | coupé tout de suite, affiche « Écran en pause », **garde son lien** et réessaie toutes les 10 s | `403`, `DISPLAY_INACTIVE` |
| Réactiver | reprend seul (au plus 10 s) | `200` |
| Nouveau lien | coupé, **oublie** l'ancien lien | `401`, `DISPLAY_UNAUTHORIZED` |
| Supprimer | coupé, oublie le lien | `401` |
| Changer d'aire / de réglages | se met à jour sans rechargement | `display:changed` (et changement de salle) |

### Charge

Chaque événement ne porte que des identifiants ; les écrans relisent leur vue
(regroupement 150 ms sur une aire, 1 s pour l'écran général, relecture de
sécurité toutes les 30 s). Côté serveur, les lectures simultanées d'un même
écran sont regroupées (une seule construction à la fois, jamais de vue plus
ancienne que la demande). Mesure en test d'intégration : 40 téléviseurs
prévenus en même temps relisent leur vue en ~150 ms (médiane), ~200–230 ms au
plus, sur la machine de développement. Non mesuré sur le matériel et le
Wi-Fi d'une vraie salle.

## 3. Application d'affichage

`apps/public-display` : application Next.js exportée en fichiers statiques
(`/ecran`), servie par le serveur local comme l'interface web (même origine,
même port). Trois écrans : **Sanda** (coins rouge / bleu, chronomètre, rounds,
pénalités, feuilles si autorisées, résultat validé, combats suivants),
**Taolu** (athlète, notes par groupe et par siège, déductions, note finale avec
les décimales du règlement, classement de la catégorie, passages suivants) et
**général** (pages tournantes : aires, derniers résultats, podiums, médailles).
Thème sombre ou clair, bouton plein écran, indicateur de connexion et bandeau
« hors ligne » si le serveur ne répond plus (le dernier affichage reste).

Tailles de texte en `vw` : prévu pour un téléviseur 16:9 (testé en 1920 × 1080
dans un navigateur, jamais sur un vrai téléviseur).
