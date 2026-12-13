# Wushu Competition Pro : fonctions communes aux scripts Windows.
# Compatible Windows PowerShell 5.1 (Windows 10 et 11), sans module externe.

Set-StrictMode -Version 2
$ErrorActionPreference = 'Stop'

# Dossiers du programme (en lecture seule) et des données (base, journaux, sauvegardes).
$script:InstallDir = Split-Path -Parent $PSScriptRoot
$script:DataDir = if ($env:WCP_DATA_DIR) { $env:WCP_DATA_DIR } else { Join-Path $env:ProgramData 'Wushu Competition Pro' }
$script:ConfigDir = Join-Path $script:DataDir 'config'
$script:ConfigFile = Join-Path $script:ConfigDir 'wcp.env'
$script:PgData = Join-Path $script:DataDir 'postgresql'
$script:LogDir = Join-Path $script:DataDir 'journaux'
$script:RunDir = Join-Path $script:DataDir 'run'
$script:NodeExe = Join-Path $script:InstallDir 'node\node.exe'
$script:PgBin = Join-Path $script:InstallDir 'pgsql\bin'
$script:AppDir = Join-Path $script:InstallDir 'app'
$script:ServerMain = Join-Path $script:AppDir 'dist\main.js'
$script:ServerPidFile = Join-Path $script:RunDir 'serveur.pid'
$script:LauncherLog = Join-Path $script:LogDir 'lanceur.log'

function Initialize-WcpDirectories {
  foreach ($dir in @($script:DataDir, $script:ConfigDir, $script:LogDir, $script:RunDir)) {
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  }
}

function Write-WcpLog([string]$Message) {
  $line = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  try {
    Initialize-WcpDirectories
    Add-Content -LiteralPath $script:LauncherLog -Value $line -Encoding UTF8
  } catch {
    # Journal indisponible : on continue.
  }
  Write-Host $line
}

function Show-WcpMessage([string]$Text, [string]$Title = 'Wushu Competition Pro', [switch]$IsError, [switch]$Quiet) {
  Write-WcpLog $Text
  if ($Quiet) { return }
  try {
    Add-Type -AssemblyName System.Windows.Forms
    $icon = if ($IsError) { [System.Windows.Forms.MessageBoxIcon]::Error } else { [System.Windows.Forms.MessageBoxIcon]::Information }
    [void][System.Windows.Forms.MessageBox]::Show($Text, $Title, [System.Windows.Forms.MessageBoxButtons]::OK, $icon)
  } catch {
    # Pas d'interface (session sans bureau) : le message est déjà dans le journal.
  }
}

# Lecture du fichier de configuration (lignes CLE=valeur, # pour les commentaires).
function Read-WcpConfig {
  $config = @{}
  if (-not (Test-Path -LiteralPath $script:ConfigFile)) { return $config }
  foreach ($line in Get-Content -LiteralPath $script:ConfigFile -Encoding UTF8) {
    $trimmed = $line.Trim()
    if ($trimmed -eq '' -or $trimmed.StartsWith('#')) { continue }
    $index = $trimmed.IndexOf('=')
    if ($index -lt 1) { continue }
    $key = $trimmed.Substring(0, $index).Trim()
    $value = $trimmed.Substring($index + 1).Trim()
    if ($value.Length -ge 2 -and $value.StartsWith('"') -and $value.EndsWith('"')) { $value = $value.Substring(1, $value.Length - 2) }
    $config[$key] = $value
  }
  return $config
}

function Get-WcpSetting($Config, [string]$Key, [string]$Default) {
  if ($Config.ContainsKey($Key) -and $Config[$Key] -ne '') { return $Config[$Key] }
  return $Default
}

# Argument de ligne de commande Windows correctement entre guillemets (chemins avec espaces).
function ConvertTo-WcpArgument([string]$Value) {
  if ($Value -eq '') { return '""' }
  if ($Value -notmatch '[\s"]') { return $Value }
  $escaped = [regex]::Replace($Value, '(\\*)"', '$1$1\"')
  $escaped = [regex]::Replace($escaped, '(\\+)$', '$1$1')
  return '"' + $escaped + '"'
}

# Lance un programme, attend sa fin, ajoute sa sortie à un journal et renvoie le code de sortie.
# Passe par cmd.exe et un fichier : aucun tuyau n'est hérité par les processus lancés en arrière-plan
# (pg_ctl start), sinon l'attente ne se terminerait jamais.
# Lancé par ShellExecute (fenêtre masquée) et non par CreateProcess avec héritage :
# le programme ne reçoit aucun handle de ce script. Sinon PostgreSQL, qui reste
# lancé, garderait ouverts le journal de cmd.exe ou les tubes de l'appelant.
# -Remplacer : le journal est réécrit au lieu d'être complété.
function Invoke-WcpTool([string]$FilePath, [string[]]$Arguments, [string]$LogFile, [int]$TimeoutSeconds = 300, [switch]$Remplacer) {
  $command = (@($FilePath) + $Arguments | ForEach-Object { ConvertTo-WcpArgument $_ }) -join ' '
  $redirect = if ($Remplacer) { ' > ' } else { ' >> ' }
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = Join-Path $env:SystemRoot 'System32\cmd.exe'
  $psi.Arguments = '/d /s /c "' + $command + $redirect + (ConvertTo-WcpArgument $LogFile) + ' 2>&1"'
  $psi.UseShellExecute = $true
  $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
  $process = [System.Diagnostics.Process]::Start($psi)
  if (-not $process.WaitForExit($TimeoutSeconds * 1000)) {
    try { $process.Kill() } catch { }
    throw "Délai dépassé : $FilePath"
  }
  return $process.ExitCode
}

function Test-WcpPostgres {
  if (-not (Test-Path -LiteralPath (Join-Path $script:PgData 'PG_VERSION'))) { return $false }
  $code = Invoke-WcpTool (Join-Path $script:PgBin 'pg_ctl.exe') @('status', '-D', $script:PgData) (Join-Path $script:LogDir 'pg_ctl.log') 30
  return ($code -eq 0)
}

# Processus postgres.exe lancés depuis ce dossier d'installation.
function Get-WcpPostgresProcesses {
  $bin = [System.IO.Path]::GetFullPath($script:PgBin).TrimEnd('\') + '\'
  return @(Get-Process -Name 'postgres' -ErrorAction SilentlyContinue | Where-Object {
    try { ($null -ne $_.Path) -and $_.Path.StartsWith($bin, [System.StringComparison]::OrdinalIgnoreCase) } catch { $false }
  })
}

function Start-WcpPostgres {
  if (Test-WcpPostgres) { Write-WcpLog 'PostgreSQL déjà démarré.'; return }
  Write-WcpLog 'Démarrage de PostgreSQL…'
  # Journal propre au démarrage : le serveur PostgreSQL lancé le garde ouvert
  # (il hérite de la redirection de pg_ctl), il ne doit donc pas être pg_ctl.log.
  $startLog = Join-Path $script:LogDir 'pg_ctl-demarrage.log'
  $code = Invoke-WcpTool (Join-Path $script:PgBin 'pg_ctl.exe') @('start', '-D', $script:PgData, '-l', (Join-Path $script:LogDir 'postgresql.log'), '-w', '-t', '120') $startLog 180 -Remplacer
  if ($code -ne 0) { throw "PostgreSQL n'a pas pu démarrer (code $code). Voir $startLog et $(Join-Path $script:LogDir 'postgresql.log')" }
  Write-WcpLog 'PostgreSQL démarré.'
}

function Stop-WcpPostgres {
  $running = Test-WcpPostgres
  if (-not $running -and @(Get-WcpPostgresProcesses).Count -eq 0) { Write-WcpLog 'PostgreSQL déjà arrêté.'; return }
  Write-WcpLog 'Arrêt de PostgreSQL…'
  $code = Invoke-WcpTool (Join-Path $script:PgBin 'pg_ctl.exe') @('stop', '-D', $script:PgData, '-m', 'fast', '-w', '-t', '60') (Join-Path $script:LogDir 'pg_ctl.log') 90
  $deadline = (Get-Date).AddSeconds(20)
  while (@(Get-WcpPostgresProcesses).Count -gt 0 -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
  $left = @(Get-WcpPostgresProcesses)
  if ($left.Count -gt 0) {
    # Dernier recours : la base se remet d'elle-même au prochain démarrage (journal des transactions).
    Write-WcpLog "PostgreSQL ne s'est pas arrêté (code $code) : $($left.Count) processus arrêtés de force."
    $left | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    if (@(Get-WcpPostgresProcesses).Count -gt 0) { throw "PostgreSQL ne s'est pas arrêté (code $code)." }
  } elseif ($code -ne 0) {
    Write-WcpLog "pg_ctl stop a répondu $code, mais plus aucun processus PostgreSQL n'est lancé."
  }
  Write-WcpLog 'PostgreSQL arrêté.'
}

# Processus node.exe de ce serveur (fichier PID, sinon recherche par chemin du programme).
function Get-WcpServerProcess {
  if (Test-Path -LiteralPath $script:ServerPidFile) {
    $id = (Get-Content -LiteralPath $script:ServerPidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($id) {
      $process = Get-Process -Id ([int]$id) -ErrorAction SilentlyContinue
      if ($process -and $process.ProcessName -eq 'node') { return $process }
    }
  }
  foreach ($process in @(Get-Process -Name 'node' -ErrorAction SilentlyContinue)) {
    try {
      if ($process.Path -and ([System.IO.Path]::GetFullPath($process.Path) -eq [System.IO.Path]::GetFullPath($script:NodeExe))) { return $process }
    } catch { }
  }
  return $null
}

function Test-WcpServerHealth([int]$Port) {
  try {
    $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/api/system/health" -UseBasicParsing -TimeoutSec 3
    return ($response.StatusCode -eq 200)
  } catch {
    return $false
  }
}

function Start-WcpServer($Config) {
  $port = [int](Get-WcpSetting $Config 'SERVER_PORT' '4000')
  if (Test-WcpServerHealth $port) { Write-WcpLog "Serveur déjà démarré (port $port)."; return }
  $existing = Get-WcpServerProcess
  if (-not $existing) {
    Write-WcpLog 'Démarrage du serveur…'
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $script:NodeExe
    $psi.Arguments = (@('--enable-source-maps', $script:ServerMain) | ForEach-Object { ConvertTo-WcpArgument $_ }) -join ' '
    $psi.WorkingDirectory = $script:AppDir
    # ShellExecute, fenêtre masquée : node n'hérite d'aucun handle du lanceur ;
    # ses variables passent donc par l'environnement de ce processus.
    $psi.UseShellExecute = $true
    $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    $variables = @{
      'WCP_ENV_FILE' = $script:ConfigFile
      'WCP_LOG_FILE' = (Join-Path $script:LogDir 'serveur.log')
      'PG_BIN_DIR' = $script:PgBin
      'WEB_DIST_DIR' = (Join-Path $script:AppDir 'web')
      'DISPLAY_DIST_DIR' = (Join-Path $script:AppDir 'ecran')
      'NODE_ENV' = 'production'
      'NO_COLOR' = '1'
    }
    foreach ($name in $variables.Keys) { [Environment]::SetEnvironmentVariable($name, $variables[$name], 'Process') }
    $process = [System.Diagnostics.Process]::Start($psi)
    Set-Content -LiteralPath $script:ServerPidFile -Value $process.Id -Encoding ASCII
  }
  # Première fois : mise à jour de la base et création des certificats (jusqu'à 2 minutes).
  $deadline = (Get-Date).AddSeconds(180)
  while ((Get-Date) -lt $deadline) {
    if (Test-WcpServerHealth $port) { Write-WcpLog "Serveur prêt (port $port)."; return }
    if (-not (Get-WcpServerProcess)) { throw "Le serveur s'est arrêté au démarrage. Voir $(Join-Path $script:LogDir 'serveur.log')" }
    Start-Sleep -Milliseconds 700
  }
  throw "Le serveur ne répond pas après 3 minutes. Voir $(Join-Path $script:LogDir 'serveur.log')"
}

function Stop-WcpServer {
  $process = Get-WcpServerProcess
  if (-not $process) { Write-WcpLog 'Serveur déjà arrêté.'; return }
  Write-WcpLog "Arrêt du serveur (processus $($process.Id))…"
  Stop-Process -Id $process.Id -Force
  $process.WaitForExit(15000) | Out-Null
  Remove-Item -LiteralPath $script:ServerPidFile -ErrorAction SilentlyContinue
  Write-WcpLog 'Serveur arrêté.'
}

# Adresses IPv4 du réseau local (Wi-Fi, Ethernet), hors adresses automatiques 169.254.
function Get-WcpLanAddresses {
  try {
    return @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
      Where-Object { $_.IPAddress -ne '127.0.0.1' -and -not $_.IPAddress.StartsWith('169.254.') } |
      Select-Object -ExpandProperty IPAddress)
  } catch {
    return @()
  }
}
