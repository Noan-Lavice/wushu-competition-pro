# Infrastructure

| Dossier | Contenu | État |
|---|---|---|
| `windows/` | **Installateur Windows** : construction du paquet (Node.js et PostgreSQL embarqués), installateur Inno Setup, scripts de démarrage / arrêt, essai automatique | Construit et essayé sur un runner Windows de GitHub Actions (workflow « Installateur Windows ») ; voir [windows/README.md](windows/README.md) |
| `docker/compose.yaml` | PostgreSQL 16 pour le **développement** (facultatif) | Fichier validé (`docker compose config`), pas exécuté ici |
| `scripts/demarrer-serveur.cmd` / `.ps1` | Démarrage d'une **installation manuelle** (code source, voir `docs/installation/installation-manuelle.md`) | Écrit, pas testé sous Windows |

Le PC de la compétition n'a besoin ni de Docker ni d'outils de
développement : l'installateur fournit tout.
