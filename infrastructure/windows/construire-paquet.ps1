# Wushu Competition Pro : construit le paquet Windows puis l'installateur.
# À lancer sur un PC Windows 64 bits (ou un runner GitHub Actions Windows) après :
#   pnpm install --frozen-lockfile
#   pnpm build
# puis :
#   powershell -ExecutionPolicy Bypass -File infrastructure\windows\construire-paquet.ps1
#
# Télécharge Node.js (nodejs.org, somme SHA-256 vérifiée) et les binaires PostgreSQL 16
# (EnterpriseDB) ; nécessite Inno Setup 6 (ISCC.exe) pour l'installateur.

param(
  [string]$Sortie = '',
  [string]$NodeVersion = '',
  [string[]]$PostgresVersions = @('16.16-1', '16.15-1', '16.14-1'),
  [switch]$SansInstallateur
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..\..')
if ($Sortie -eq '') { $Sortie = Join-Path $RepoRoot 'dist\windows' }
$Paquet = Join-Path $Sortie 'paquet'
$Cache = Join-Path $Sortie 'telechargements'
$Version = (Get-Content (Join-Path $RepoRoot 'package.json') -Raw | ConvertFrom-Json).version

function Step([string]$Text) { Write-Host "==> $Text" }

function Get-File([string]$Url, [string]$Destination) {
  if (Test-Path -LiteralPath $Destination) { return $true }
  $partial = "$Destination.partiel"
  try {
    Invoke-WebRequest -Uri $Url -OutFile $partial -UseBasicParsing
    Move-Item -LiteralPath $partial -Destination $Destination -Force
    return $true
  } catch {
    Remove-Item -LiteralPath $partial -ErrorAction SilentlyContinue
    Write-Host "   indisponible : $Url ($($_.Exception.Message))"
    return $false
  }
}

function Invoke-Checked([string]$File, [string[]]$Arguments) {
  & $File @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$File a échoué (code $LASTEXITCODE)" }
}

New-Item -ItemType Directory -Force -Path $Sortie, $Cache | Out-Null
if (Test-Path -LiteralPath $Paquet) { Remove-Item -LiteralPath $Paquet -Recurse -Force }
New-Item -ItemType Directory -Force -Path $Paquet | Out-Null

foreach ($required in @('apps\server\dist\main.js', 'apps\web\out\index.html', 'apps\public-display\out\index.html')) {
  if (-not (Test-Path -LiteralPath (Join-Path $RepoRoot $required))) { throw "Fichier absent : $required (lancez « pnpm build »)" }
}

Step 'Serveur (node_modules à plat, paquets d''exécution seulement)'
$app = Join-Path $Paquet 'app'
Invoke-Checked 'node' @((Join-Path $PSScriptRoot 'preparer-serveur.mjs'), $app)
Copy-Item -Recurse -LiteralPath (Join-Path $RepoRoot 'apps\web\out') -Destination (Join-Path $app 'web')
Copy-Item -Recurse -LiteralPath (Join-Path $RepoRoot 'apps\public-display\out') -Destination (Join-Path $app 'ecran')

Step 'Node.js'
if ($NodeVersion -eq '') { $NodeVersion = (& node -v).Trim().TrimStart('v') }
$nodeName = "node-v$NodeVersion-win-x64"
$nodeZip = Join-Path $Cache "$nodeName.zip"
$sums = Join-Path $Cache "SHASUMS256-$NodeVersion.txt"
if (-not (Get-File "https://nodejs.org/dist/v$NodeVersion/$nodeName.zip" $nodeZip)) { throw "Node.js $NodeVersion introuvable" }
if (-not (Get-File "https://nodejs.org/dist/v$NodeVersion/SHASUMS256.txt" $sums)) { throw 'SHASUMS256.txt introuvable' }
$expected = (Select-String -LiteralPath $sums -Pattern ([regex]::Escape("$nodeName.zip") + '$') | Select-Object -First 1).Line.Split(' ')[0]
$actual = (Get-FileHash -LiteralPath $nodeZip -Algorithm SHA256).Hash.ToLowerInvariant()
if ($expected -ne $actual) { Remove-Item -LiteralPath $nodeZip; throw "Somme SHA-256 de Node.js incorrecte ($actual au lieu de $expected)" }
$nodeTmp = Join-Path $Cache 'node-extrait'
if (Test-Path -LiteralPath $nodeTmp) { Remove-Item -LiteralPath $nodeTmp -Recurse -Force }
New-Item -ItemType Directory -Force -Path $nodeTmp | Out-Null
Invoke-Checked 'tar.exe' @('-xf', $nodeZip, '-C', $nodeTmp, "$nodeName/node.exe", "$nodeName/LICENSE")
New-Item -ItemType Directory -Force -Path (Join-Path $Paquet 'node') | Out-Null
Copy-Item -LiteralPath (Join-Path $nodeTmp "$nodeName\node.exe"), (Join-Path $nodeTmp "$nodeName\LICENSE") -Destination (Join-Path $Paquet 'node')

Step 'PostgreSQL 16 (binaires EnterpriseDB)'
$pgVersion = $null
foreach ($candidate in $PostgresVersions) {
  $zip = Join-Path $Cache "postgresql-$candidate-windows-x64-binaries.zip"
  if (Get-File "https://get.enterprisedb.com/postgresql/postgresql-$candidate-windows-x64-binaries.zip" $zip) { $pgVersion = $candidate; $pgZip = $zip; break }
}
if (-not $pgVersion) { throw "Aucune version de PostgreSQL téléchargeable parmi : $($PostgresVersions -join ', ')" }
$pgTmp = Join-Path $Cache 'pgsql-extrait'
if (Test-Path -LiteralPath $pgTmp) { Remove-Item -LiteralPath $pgTmp -Recurse -Force }
New-Item -ItemType Directory -Force -Path $pgTmp | Out-Null
Invoke-Checked 'tar.exe' @('-xf', $pgZip, '-C', $pgTmp, '--exclude', 'pgsql/pgAdmin*', '--exclude', 'pgsql/doc', '--exclude', 'pgsql/include', '--exclude', 'pgsql/symbols', '--exclude', 'pgsql/StackBuilder')
$pgDest = Join-Path $Paquet 'pgsql'
New-Item -ItemType Directory -Force -Path $pgDest | Out-Null
foreach ($dir in @('bin', 'lib', 'share')) { Copy-Item -Recurse -LiteralPath (Join-Path $pgTmp "pgsql\$dir") -Destination (Join-Path $pgDest $dir) }
# Bibliothèques Visual C++ : copiées à côté des programmes si le zip ne les fournit pas
# (déploiement « app-local » autorisé par Microsoft), pour les PC sans le redistribuable.
$pgBin = Join-Path $pgDest 'bin'
foreach ($dll in @('vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll')) {
  if (-not (Test-Path -LiteralPath (Join-Path $pgBin $dll))) {
    $system = Join-Path $env:SystemRoot "System32\$dll"
    if (Test-Path -LiteralPath $system) { Copy-Item -LiteralPath $system -Destination $pgBin; Write-Host "   $dll ajoutée" }
  }
}
& (Join-Path $pgBin 'postgres.exe') --version

Step 'Scripts, icônes et guide'
Copy-Item -Recurse -LiteralPath (Join-Path $PSScriptRoot 'scripts') -Destination (Join-Path $Paquet 'scripts')
Copy-Item -Recurse -LiteralPath (Join-Path $PSScriptRoot 'ressources') -Destination (Join-Path $Paquet 'ressources')
$env:WCP_VERSION = $Version
Invoke-Checked 'node' @((Join-Path $PSScriptRoot 'docs-html.mjs'), (Join-Path $RepoRoot 'docs\guide'), (Join-Path $Paquet 'docs'))

$commit = ''
try { $commit = (& git -C $RepoRoot rev-parse --short HEAD).Trim() } catch { }
$infos = @(
  "Wushu Competition Pro $Version",
  "Commit : $commit",
  "Node.js : $NodeVersion",
  "PostgreSQL : $pgVersion (EnterpriseDB, SHA-256 $((Get-FileHash -LiteralPath $pgZip -Algorithm SHA256).Hash))",
  "Construit le : $((Get-Date).ToUniversalTime().ToString('yyyy-MM-dd HH:mm')) UTC"
)
Set-Content -LiteralPath (Join-Path $Paquet 'VERSION.txt') -Value $infos -Encoding UTF8
$infos | ForEach-Object { Write-Host "   $_" }
$size = (Get-ChildItem -LiteralPath $Paquet -Recurse -File | Measure-Object -Property Length -Sum).Sum
Write-Host ("   Paquet : {0:N0} Mo" -f ($size / 1MB))

if ($SansInstallateur) { return }

Step 'Installateur (Inno Setup)'
$iscc = (Get-Command 'ISCC.exe' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1)
if (-not $iscc) {
  foreach ($candidate in @("${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe", "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe")) {
    if (Test-Path -LiteralPath $candidate) { $iscc = $candidate; break }
  }
}
if (-not $iscc) { throw 'Inno Setup 6 (ISCC.exe) introuvable : installez-le (https://jrsoftware.org/isdl.php) ou lancez avec -SansInstallateur.' }
Invoke-Checked $iscc @("/DAppVersion=$Version", "/DSourceDir=$Paquet", "/DOutputDir=$Sortie", (Join-Path $PSScriptRoot 'installateur.iss'))
Get-ChildItem -LiteralPath $Sortie -Filter '*.exe' | ForEach-Object { Write-Host ("   {0} ({1:N0} Mo)" -f $_.Name, ($_.Length / 1MB)) }
