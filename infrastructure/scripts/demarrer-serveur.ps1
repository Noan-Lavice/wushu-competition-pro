# Démarre le serveur Wushu Competition Pro sur le PC organisateur (Windows).
# 1. vérifie la configuration ;
# 2. applique les migrations en attente (sans effet si la base est à jour) ;
# 3. démarre le serveur.
#
# Phase 1 : script NON ENCORE TESTÉ sur un poste Windows. Signalez tout problème.
# Enregistré en UTF-8 avec BOM pour que Windows PowerShell 5.1 lise les accents.

$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
Set-Location $root

if (-not (Test-Path '.env')) {
  Write-Host "Fichier .env introuvable dans $root." -ForegroundColor Red
  Write-Host 'Copiez .env.example en .env puis renseignez DATABASE_URL (voir docs\installation).'
  exit 1
}
if (-not (Test-Path 'apps\server\dist\main.js') -or -not (Test-Path 'apps\web\out')) {
  Write-Host "Logiciel non compilé : lancez « pnpm build » une première fois." -ForegroundColor Red
  exit 1
}

Write-Host 'Application des migrations de la base de données...'
pnpm db:migrate
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Échec des migrations : vérifiez que le service PostgreSQL est démarré et que DATABASE_URL est correct.' -ForegroundColor Red
  exit 1
}

Write-Host 'Démarrage du serveur (Ctrl+C pour arrêter)...'
pnpm start
