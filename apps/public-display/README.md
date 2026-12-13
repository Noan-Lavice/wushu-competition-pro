# Écrans publics (phase 6)

Application des écrans de salle, **en lecture seule**, ouverte dans un
navigateur (téléviseur, ordinateur relié à un vidéoprojecteur) sur le réseau
local. Elle est servie par le serveur sous `/ecran` : aucune installation sur
l'écran.

- **Écran d'aire Sanda** : athlètes rouge et bleu (nom, club, pays si choisi,
  dossard), catégorie, numéro de combat, round, chronomètre officiel (heure du
  serveur), rounds gagnés, avertissements et comptages, points des juges
  (seulement si l'organisateur l'active), résultat après validation, combats suivants.
- **Écran d'aire Taolu** : athlète, club, catégorie, discipline, notes par
  groupe et par juge (sans nom de juge), déductions, note finale, classement
  de la catégorie, passages suivants. Les notes ne s'affichent qu'au moment
  choisi pour l'écran (par défaut : à la validation).
- **Écran général** : pages qui défilent (aires en cours et à suivre, derniers
  résultats, podiums publiés, médailles par club).

Chaque écran a un lien d'accès (`/ecran/?t=…`) créé depuis le menu
« Écrans publics » de l'interface. Le jeton est gardé sur l'appareil puis
retiré de l'adresse ; il ne donne accès qu'à la vue publique de cet écran.
Le serveur ne garde que son empreinte. Désactiver l'écran ou créer un nouveau
lien coupe immédiatement les écrans ouverts.

Mises à jour : le serveur prévient l'écran par Socket.IO (identifiants
seulement), l'écran relit alors sa vue (`GET /api/display/view`). Relecture de
sécurité toutes les 30 s. L'horloge est synchronisée sur celle du serveur.

Développement : `pnpm --filter @wcp/public-display dev` (port 3001, API relayée
vers le port 4000). Production : `pnpm build` crée `out/`, servi par le serveur.
