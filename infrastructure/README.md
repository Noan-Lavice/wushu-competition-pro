# Infrastructure

| Dossier | Contenu | État |
|---|---|---|
| `docker/compose.yaml` | PostgreSQL 16 pour le **développement** (facultatif) | Fichier validé (`docker compose config`), pas exécuté ici |
| `scripts/demarrer-serveur.cmd` / `.ps1` | Démarrage sur le PC organisateur : vérifications, migrations, serveur | Écrit, **pas encore testé sous Windows** |
| `installer/` | Installateur Windows (PostgreSQL, service, pare-feu, raccourcis) | Phase 7 |

Le PC organisateur n'a pas besoin de Docker : PostgreSQL s'installe
directement sous Windows (voir `docs/installation/installation-windows.md`).
