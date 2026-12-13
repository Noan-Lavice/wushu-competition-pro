# Wushu Competition Pro : essai complet de l'installateur sur un Windows réel
# (runner GitHub Actions). Installe, démarre, se connecte, sauvegarde, restaure,
# vérifie le HTTPS, arrête, redémarre, désinstalle puis réinstalle sur les données gardées.
# Écrit un rapport Markdown et copie les journaux dans le dossier de sortie.

param(
  [Parameter(Mandatory = $true)][string]$Installateur,
  [Parameter(Mandatory = $true)][string]$Sortie
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-StrictMode -Version 2

$AppDir = Join-Path $env:ProgramFiles 'Wushu Competition Pro'
$DataDir = Join-Path $env:ProgramData 'Wushu Competition Pro'
$Http = 'http://localhost:4000'
$Https = 'https://localhost:4443'
$Csrf = @{ 'x-wcp-request' = '1' }
$NewPassword = 'EssaiWindows2026'
$Results = New-Object System.Collections.Generic.List[object]
$script:Failures = 0
New-Item -ItemType Directory -Force -Path $Sortie | Out-Null

function Add-Result([string]$Step, [bool]$Ok, [string]$Detail) {
  $Results.Add([pscustomobject]@{ Step = $Step; Ok = $Ok; Detail = $Detail })
  if (-not $Ok) { $script:Failures++ }
  $mark = if ($Ok) { 'OK    ' } else { 'ÉCHEC ' }
  Write-Host "$mark $Step : $Detail"
}

function Invoke-Step([string]$Step, [scriptblock]$Block) {
  try {
    $detail = & $Block
    Add-Result $Step $true ([string]($detail -join ' '))
  } catch {
    Add-Result $Step $false $_.Exception.Message
  }
}

function Assert([bool]$Condition, [string]$Message) { if (-not $Condition) { throw $Message } }

function Start-Native([string]$File, [string]$Arguments, [int]$TimeoutSeconds = 600) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $File
  $psi.Arguments = $Arguments
  $psi.UseShellExecute = $false
  $process = [System.Diagnostics.Process]::Start($psi)
  if (-not $process.WaitForExit($TimeoutSeconds * 1000)) { $process.Kill(); throw "Délai dépassé : $File" }
  return $process.ExitCode
}

function Invoke-Script([string]$Name, [string]$Extra = '') {
  $path = Join-Path $AppDir "scripts\$Name"
  return Start-Native (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') "-NoProfile -ExecutionPolicy Bypass -File `"$path`" $Extra" 300
}

function Invoke-Api([string]$Method, [string]$Path, $Body = $null, $Session = $null, [string]$Base = $Http) {
  $params = @{ Uri = "$Base$Path"; Method = $Method; Headers = $Csrf; UseBasicParsing = $true; TimeoutSec = 600 }
  if ($Session) { $params.WebSession = $Session }
  if ($null -ne $Body) {
    $params.ContentType = 'application/json; charset=utf-8'
    $params.Body = [System.Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Depth 10 -Compress))
  }
  return Invoke-RestMethod @params
}

function Get-StatusCode([scriptblock]$Block) {
  try { & $Block | Out-Null; return 200 } catch {
    $response = $_.Exception.PSObject.Properties['Response']
    if ($response -and $response.Value) { return [int]$response.Value.StatusCode }
    return -1
  }
}

function Connect-Admin([string]$Password) {
  $session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
  $me = Invoke-Api 'POST' '/api/auth/login' @{ username = 'admin'; password = $Password; client = 'web' } $session
  return @{ Session = $session; Me = $me }
}

function Wait-Health([bool]$Up, [int]$Seconds = 60) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    $code = Get-StatusCode { Invoke-WebRequest "$Http/api/system/health" -UseBasicParsing -TimeoutSec 3 }
    if ($Up -and $code -eq 200) { return $true }
    if (-not $Up -and $code -ne 200) { return $true }
    Start-Sleep -Seconds 1
  }
  return $false
}

function Install([string]$LogName) {
  $log = Join-Path $Sortie $LogName
  $code = Start-Native $Installateur "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /TASKS=`"desktopicon`" /LOG=`"$log`"" 900
  Assert ($code -eq 0) "code de sortie $code"
  return "code 0"
}

$started = Get-Date

# 1. Installation
Invoke-Step 'Installation silencieuse' { Install 'installation-1.log' }
Invoke-Step 'Fichiers installés' {
  foreach ($f in @('node\node.exe', 'pgsql\bin\postgres.exe', 'pgsql\bin\pg_dump.exe', 'app\dist\main.js', 'app\web\index.html', 'app\ecran\index.html', 'scripts\demarrer.ps1', 'docs\index.html', 'unins000.exe')) {
    Assert (Test-Path -LiteralPath (Join-Path $AppDir $f)) "absent : $f"
  }
  "programme dans $AppDir"
}
Invoke-Step 'Données initialisées' {
  foreach ($f in @('config\wcp.env', 'postgresql\PG_VERSION', 'config\premier-mot-de-passe-admin.txt')) {
    Assert (Test-Path -LiteralPath (Join-Path $DataDir $f)) "absent : $f"
  }
  $acl = (Get-Acl -LiteralPath (Join-Path $DataDir 'config\premier-mot-de-passe-admin.txt')).Access | ForEach-Object { $_.IdentityReference.Value }
  Assert (-not ($acl -match 'Users|Utilisateurs')) "mot de passe lisible par les utilisateurs : $($acl -join ', ')"
  "base PostgreSQL $((Get-Content (Join-Path $DataDir 'postgresql\PG_VERSION')).Trim()), fichier du mot de passe réservé aux administrateurs"
}
Invoke-Step 'Règle du pare-feu' {
  $rule = Get-NetFirewallRule -Name 'WushuCompetitionPro-Entrant'
  $ports = ($rule | Get-NetFirewallPortFilter).LocalPort -join ','
  Assert ($rule.Enabled -eq 'True') 'règle désactivée'
  "profils $($rule.Profile), ports $ports"
}
Invoke-Step 'Raccourcis' {
  $menu = Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\Wushu Competition Pro'
  $links = @(Get-ChildItem -LiteralPath $menu -Filter '*.lnk' | Select-Object -ExpandProperty Name)
  Assert ($links.Count -ge 5) "raccourcis : $($links -join ', ')"
  Assert (Test-Path -LiteralPath (Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'Démarrer Wushu Competition Pro.lnk')) 'raccourci du Bureau absent'
  ($links -join ', ')
}

# 2. Démarrage
Invoke-Step 'Démarrage (script du raccourci)' {
  $t = Get-Date
  $code = Invoke-Script 'demarrer.ps1' '-Silencieux -SansNavigateur'
  Assert ($code -eq 0) "code $code (voir journaux)"
  Assert (Wait-Health $true 10) 'le serveur ne répond pas'
  "prêt en {0:N0} s" -f ((Get-Date) - $t).TotalSeconds
}
Invoke-Step 'Santé du serveur' {
  $health = Invoke-Api 'GET' '/api/system/health'
  Assert ($health.database -eq 'up') "base : $($health.database)"
  "version $($health.version), base $($health.database)"
}

# 3. Premier accès
$initialPassword = ((Get-Content -LiteralPath (Join-Path $DataDir 'config\premier-mot-de-passe-admin.txt') -Encoding UTF8 | Where-Object { $_ -like 'Mot de passe : *' }) -replace '^Mot de passe : ', '').Trim()
$admin = $null
Invoke-Step 'Connexion admin (mot de passe de l''installateur)' {
  $script:admin = Connect-Admin $initialPassword
  Assert ($script:admin.Me.user.mustChangePassword -eq $true) 'changement de mot de passe non demandé'
  'changement de mot de passe demandé'
}
Invoke-Step 'Changement du mot de passe' {
  Invoke-Api 'POST' '/api/auth/change-password' @{ currentPassword = $initialPassword; newPassword = $NewPassword } $script:admin.Session | Out-Null
  $script:admin = Connect-Admin $NewPassword
  'nouveau mot de passe accepté'
}

# 4. Données, sauvegarde, restauration
$competition = @{ name = 'Essai Windows avant sauvegarde'; organizerName = 'Essai'; country = 'FRA'; city = 'Paris'; startDate = '2027-03-06'; endDate = '2027-03-07'; ageReferenceDate = '2027-03-06'; disciplines = @('TAOLU') }
$backup = $null
Invoke-Step 'Création d''une compétition' {
  $c = Invoke-Api 'POST' '/api/competitions' $competition $script:admin.Session
  "id $($c.id)"
}
Invoke-Step 'Sauvegarde manuelle' {
  $script:backup = Invoke-Api 'POST' '/api/backups' $null $script:admin.Session
  Assert ($script:backup.status -eq 'SUCCEEDED') "statut $($script:backup.status)"
  Assert (Test-Path -LiteralPath (Join-Path $script:backup.directory $script:backup.fileName)) 'fichier absent'
  "$($script:backup.fileName) ($($script:backup.sizeBytes) octets) dans $($script:backup.directory)"
}
Invoke-Step 'Vérification avec restauration d''essai' {
  $v = Invoke-Api 'POST' "/api/backups/$($script:backup.id)/verify" @{ trialRestore = $true } $script:admin.Session
  Assert ($v.checksumOk -eq $true) 'somme de contrôle incorrecte'
  Assert ($v.trialRestore.ok -eq $true) "restauration d'essai : $($v.trialRestore.error)"
  "{0} objets, essai en {1} ms, {2} compétition(s)" -f $v.entries, $v.trialRestore.durationMs, $v.trialRestore.counts.competitions
}
Invoke-Step 'Restauration réelle' {
  $competition.name = 'Essai Windows après sauvegarde'
  Invoke-Api 'POST' '/api/competitions' $competition $script:admin.Session | Out-Null
  $r = Invoke-Api 'POST' "/api/backups/$($script:backup.id)/restore" @{ confirmation = 'RESTAURER' } $script:admin.Session
  $code = Get-StatusCode { Invoke-Api 'GET' '/api/auth/me' $null $script:admin.Session }
  Assert ($code -eq 401) "session encore valide après restauration (code $code)"
  $script:admin = Connect-Admin $NewPassword
  $names = @((Invoke-Api 'GET' '/api/competitions' $null $script:admin.Session).items | ForEach-Object { $_.name })
  Assert ($names -contains 'Essai Windows avant sauvegarde') 'compétition sauvegardée absente'
  Assert (-not ($names -contains 'Essai Windows après sauvegarde')) 'compétition postérieure encore présente'
  "en $($r.durationMs) ms, sauvegarde de sécurité $($r.safetyBackupId)"
}

# 5. HTTPS
Invoke-Step 'HTTPS : autorité locale de confiance' {
  $cer = Join-Path $Sortie 'wushu-competition-pro-ac.cer'
  Invoke-WebRequest "$Http/api/system/certificat/wushu-competition-pro-ac.cer" -OutFile $cer -UseBasicParsing
  $imported = Import-Certificate -FilePath $cer -CertStoreLocation 'Cert:\LocalMachine\Root'
  "empreinte $($imported.Thumbprint)"
}
Invoke-Step 'HTTPS : localhost, nom du PC et adresse IP' {
  $hosts = @('localhost', $env:COMPUTERNAME)
  $ip = Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -ne '127.0.0.1' -and -not $_.IPAddress.StartsWith('169.254.') } | Select-Object -First 1 -ExpandProperty IPAddress
  if ($ip) { $hosts += $ip }
  foreach ($h in $hosts) {
    $r = Invoke-WebRequest "https://${h}:4443/api/system/health" -UseBasicParsing -TimeoutSec 10
    Assert ($r.StatusCode -eq 200) "$h : code $($r.StatusCode)"
  }
  "certificat accepté pour $($hosts -join ', ')"
}
Invoke-Step 'Capture de l''interface (Edge, HTTPS)' {
  $edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
  Assert ($null -ne $edge) 'Edge introuvable'
  foreach ($shot in @(@{ Url = "$Https/login/"; File = 'capture-connexion-https.png' }, @{ Url = "$Http/ecran/"; File = 'capture-ecran-public.png' })) {
    $file = Join-Path $Sortie $shot.File
    $profileDir = Join-Path $env:TEMP ('edge-' + [guid]::NewGuid().ToString('N'))
    Start-Native $edge "--headless=new --disable-gpu --no-first-run --user-data-dir=`"$profileDir`" --window-size=1280,800 --virtual-time-budget=8000 --screenshot=`"$file`" $($shot.Url)" 120 | Out-Null
    Assert ((Test-Path $file) -and ((Get-Item $file).Length -gt 5000)) "capture absente : $($shot.File)"
  }
  'capture-connexion-https.png, capture-ecran-public.png'
}

# 6. Arrêt et redémarrage
Invoke-Step 'Arrêt (script du raccourci)' {
  $code = Invoke-Script 'arreter.ps1' '-Silencieux'
  Assert ($code -eq 0) "code $code"
  Assert (Wait-Health $false 20) 'le serveur répond encore'
  $pgStatus = Start-Native (Join-Path $AppDir 'pgsql\bin\pg_ctl.exe') "status -D `"$(Join-Path $DataDir 'postgresql')`"" 30
  Assert ($pgStatus -ne 0) 'PostgreSQL encore démarré'
  $nodes = @(Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq (Join-Path $AppDir 'node\node.exe') })
  Assert ($nodes.Count -eq 0) 'node.exe encore lancé'
  'serveur et base arrêtés'
}
Invoke-Step 'Redémarrage et données conservées' {
  $code = Invoke-Script 'demarrer.ps1' '-Silencieux -SansNavigateur'
  Assert ($code -eq 0) "code $code"
  $script:admin = Connect-Admin $NewPassword
  $names = @((Invoke-Api 'GET' '/api/competitions' $null $script:admin.Session).items | ForEach-Object { $_.name })
  Assert ($names -contains 'Essai Windows avant sauvegarde') 'compétition absente après redémarrage'
  # Windows PowerShell 5.1 rend un tableau JSON comme un seul objet : il est déplié ici.
  $count = (Invoke-Api 'GET' '/api/backups' $null $script:admin.Session | ForEach-Object { $_ } | Measure-Object).Count
  Assert ($count -ge 2) "historique des sauvegardes incomplet ($count)"
  "$count sauvegarde(s) listée(s) (manuelle et avant restauration)"
}
Invoke-Step 'Script « État du serveur »' {
  $out = & (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') -NoProfile -ExecutionPolicy Bypass -File (Join-Path $AppDir 'scripts\etat.ps1') -Silencieux
  $text = ($out | Out-String)
  Set-Content -LiteralPath (Join-Path $Sortie 'etat-serveur.txt') -Value $text -Encoding UTF8
  Assert ($text -match 'Serveur : démarré') 'état incorrect'
  ($text -split "`r?`n" | Select-Object -First 2) -join ' / '
}

# 7. Désinstallation puis réinstallation sur les données gardées
Invoke-Step 'Désinstallation' {
  $code = Start-Native (Join-Path $AppDir 'unins000.exe') "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG=`"$(Join-Path $Sortie 'desinstallation.log')`"" 300
  Assert ($code -eq 0) "code $code"
  Start-Sleep -Seconds 3
  Assert (Wait-Health $false 20) 'le serveur répond encore'
  Assert (-not (Test-Path -LiteralPath (Join-Path $AppDir 'node\node.exe'))) 'programme encore présent'
  Assert ($null -eq (Get-NetFirewallRule -Name 'WushuCompetitionPro-Entrant' -ErrorAction SilentlyContinue)) 'règle du pare-feu encore présente'
  Assert (Test-Path -LiteralPath (Join-Path $DataDir 'postgresql\PG_VERSION')) 'données supprimées'
  $kept = @(Get-ChildItem -LiteralPath (Join-Path $DataDir 'sauvegardes') -Filter '*.dump').Count
  "programme retiré, données et $kept sauvegarde(s) conservées"
}
Invoke-Step 'Réinstallation sur les données conservées' {
  Install 'installation-2.log' | Out-Null
  $code = Invoke-Script 'demarrer.ps1' '-Silencieux -SansNavigateur'
  Assert ($code -eq 0) "code $code"
  $script:admin = Connect-Admin $NewPassword
  $names = @((Invoke-Api 'GET' '/api/competitions' $null $script:admin.Session).items | ForEach-Object { $_.name })
  Assert ($names -contains 'Essai Windows avant sauvegarde') 'compétition absente après réinstallation'
  'mot de passe et compétition retrouvés'
}
Invoke-Script 'arreter.ps1' '-Silencieux' | Out-Null

# Rapport et journaux
$logs = Join-Path $Sortie 'journaux'
New-Item -ItemType Directory -Force -Path $logs | Out-Null
Get-ChildItem -LiteralPath (Join-Path $DataDir 'journaux') -File -ErrorAction SilentlyContinue | Copy-Item -Destination $logs
$version = if (Test-Path (Join-Path $AppDir 'VERSION.txt')) { Get-Content (Join-Path $AppDir 'VERSION.txt') -Encoding UTF8 } else { @() }
$os = Get-CimInstance Win32_OperatingSystem
$lines = @(
  '# Essai de l''installateur Windows',
  '',
  "- Système : $($os.Caption) $($os.Version) ($($os.OSArchitecture)), runner GitHub Actions",
  ("- Durée : {0:N0} s" -f ((Get-Date) - $started).TotalSeconds),
  "- Résultat : $(if ($script:Failures -eq 0) { 'toutes les étapes réussies' } else { "$($script:Failures) étape(s) en échec" })",
  ''
) + ($version | ForEach-Object { "    $_" }) + @('', '| Étape | Résultat | Détail |', '| --- | --- | --- |') + ($Results | ForEach-Object {
  "| $($_.Step) | $(if ($_.Ok) { 'OK' } else { '**ÉCHEC**' }) | $($_.Detail -replace '\|', '/' -replace "`r?`n", ' ') |"
})
Set-Content -LiteralPath (Join-Path $Sortie 'rapport-essai.md') -Value $lines -Encoding UTF8
Write-Host ''
Write-Host ($lines -join "`n")
if ($script:Failures -gt 0) { exit 1 }
