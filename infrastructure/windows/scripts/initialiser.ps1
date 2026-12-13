# Wushu Competition Pro : préparation de l'installation (lancé par l'installateur, en administrateur).
#  - crée la configuration (mots de passe tirés au hasard, propres à ce PC) ;
#  - crée la base PostgreSQL locale (port 54329, accessible depuis ce PC seulement) ;
#  - crée ou met à jour le schéma et le compte « admin » ;
#  - ajoute la règle du pare-feu Windows pour les tablettes et téléphones.
# Relancé lors d'une mise à jour : rien n'est effacé, la base est seulement mise à jour.

param(
  [switch]$ParefeuPublic,
  [string]$FichierMotDePasse = '',
  [switch]$Silencieux
)

. (Join-Path $PSScriptRoot 'commun.ps1')

$PgPort = 54329
$FirewallName = 'WushuCompetitionPro-Entrant'
$FirewallDisplayName = 'Wushu Competition Pro'
$SuperuserFile = Join-Path $script:ConfigDir 'postgres-superutilisateur.txt'
$AdminPasswordFile = Join-Path $script:ConfigDir 'premier-mot-de-passe-admin.txt'
$InstallLog = Join-Path $script:LogDir 'installation.log'

# Mot de passe aléatoire (générateur cryptographique), lettres et chiffres seulement.
function New-WcpSecret([int]$Length, [string]$Alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789') {
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $bytes = New-Object byte[] 1
  $builder = New-Object System.Text.StringBuilder
  while ($builder.Length -lt $Length) {
    $rng.GetBytes($bytes)
    # Rejet des valeurs hors multiple de la taille de l'alphabet : tirage uniforme.
    if ($bytes[0] -lt (256 - (256 % $Alphabet.Length))) { [void]$builder.Append($Alphabet[$bytes[0] % $Alphabet.Length]) }
  }
  $rng.Dispose()
  return $builder.ToString()
}

# Fichier lisible par les seuls administrateurs et le système.
function Write-WcpProtectedFile([string]$Path, [string]$Content) {
  Set-Content -LiteralPath $Path -Value $Content -Encoding UTF8
  $acl = New-Object System.Security.AccessControl.FileSecurity
  $acl.SetAccessRuleProtection($true, $false)
  foreach ($sid in @('S-1-5-32-544', 'S-1-5-18')) {
    $identity = New-Object System.Security.Principal.SecurityIdentifier($sid)
    $rule = New-Object System.Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', 'Allow')
    $acl.AddAccessRule($rule)
  }
  Set-Acl -LiteralPath $Path -AclObject $acl
}

function New-WcpConfig {
  $appPassword = New-WcpSecret 32
  $lines = @(
    '# Wushu Competition Pro : configuration du serveur (créée par l''installateur).',
    '# Modifiable avec le Bloc-notes, serveur arrêté. Voir le guide « Installation sous Windows ».',
    'NODE_ENV=production',
    "DATABASE_URL=postgresql://wcp:$appPassword@localhost:$PgPort/wushu_competition?schema=public",
    '# Écoute sur toutes les cartes réseau (Wi-Fi, Ethernet) : 0.0.0.0',
    'SERVER_HOST=0.0.0.0',
    'SERVER_PORT=4000',
    '# HTTPS avec un certificat créé sur ce PC (procédure de confiance : page /certificat).',
    'HTTPS_ENABLED=true',
    'HTTPS_PORT=4443',
    "DATA_DIR=$script:DataDir",
    'MIGRATE_ON_START=true',
    'SESSION_IDLE_TIMEOUT_MINUTES=480',
    'SESSION_ABSOLUTE_TIMEOUT_MINUTES=1440',
    'LOGIN_MAX_FAILED_ATTEMPTS=5',
    'LOGIN_LOCK_WINDOW_MINUTES=15',
    'LOGIN_RATE_LIMIT_PER_MINUTE=30'
  )
  Set-Content -LiteralPath $script:ConfigFile -Value $lines -Encoding UTF8
  Write-WcpLog "Configuration créée : $script:ConfigFile"
}

function Initialize-WcpCluster([string]$SuperPassword) {
  if (Test-Path -LiteralPath (Join-Path $script:PgData 'PG_VERSION')) { Write-WcpLog 'Base PostgreSQL déjà créée.'; return }
  if ((Test-Path -LiteralPath $script:PgData) -and @(Get-ChildItem -LiteralPath $script:PgData -Force).Count -gt 0) {
    throw "Le dossier $script:PgData n'est pas vide mais ne contient pas de base PostgreSQL : il n'est pas modifié. Déplacez-le puis relancez l'installation."
  }
  $pwFile = Join-Path $env:TEMP ('wcp-' + [guid]::NewGuid().ToString('N') + '.txt')
  try {
    [System.IO.File]::WriteAllText($pwFile, $SuperPassword, (New-Object System.Text.UTF8Encoding($false)))
    $initdb = Join-Path $script:PgBin 'initdb.exe'
    $common = @('-D', $script:PgData, '-U', 'postgres', "--pwfile=$pwFile", '-E', 'UTF8', '--auth=scram-sha-256')
    Write-WcpLog 'Création de la base PostgreSQL (tri alphabétique français)…'
    $code = Invoke-WcpTool $initdb ($common + @('--locale-provider=icu', '--icu-locale=fr-FR')) $InstallLog 300
    if ($code -ne 0) {
      Write-WcpLog "initdb avec ICU a échoué (code $code) : nouvel essai avec la langue par défaut de Windows."
      $code = Invoke-WcpTool $initdb $common $InstallLog 300
    }
    if ($code -ne 0) {
      Write-WcpLog "initdb a échoué (code $code) : nouvel essai sans réglage de langue (tri binaire)."
      $code = Invoke-WcpTool $initdb ($common + @('--no-locale')) $InstallLog 300
    }
    if ($code -ne 0) { throw "La base PostgreSQL n'a pas pu être créée (code $code). Voir $InstallLog" }
  } finally {
    Remove-Item -LiteralPath $pwFile -ErrorAction SilentlyContinue
  }
  $settings = @(
    '',
    '# Wushu Competition Pro : base réservée au serveur de ce PC.',
    "listen_addresses = 'localhost'",
    "port = $PgPort",
    'max_connections = 60'
  )
  Add-Content -LiteralPath (Join-Path $script:PgData 'postgresql.conf') -Value $settings -Encoding ASCII
  Write-WcpLog 'Base PostgreSQL créée.'
}

function Invoke-WcpInstallationCli([string]$SuperPassword, [string]$DatabaseUrl, [string]$AdminPassword) {
  $output = Join-Path $env:TEMP ('wcp-' + [guid]::NewGuid().ToString('N') + '.log')
  $saved = @{}
  $variables = @{
    'WCP_PG_SUPERUSER_URL' = "postgresql://postgres:$SuperPassword@localhost:$PgPort/postgres"
    'DATABASE_URL' = $DatabaseUrl
    'ADMIN_INITIAL_PASSWORD' = $AdminPassword
    'NO_COLOR' = '1'
  }
  foreach ($name in $variables.Keys) {
    $saved[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
    [Environment]::SetEnvironmentVariable($name, $variables[$name], 'Process')
  }
  try {
    $code = Invoke-WcpTool $script:NodeExe @((Join-Path $script:AppDir 'dist\cli\installation.js'), 'initialiser') $output 600
    $text = if (Test-Path -LiteralPath $output) { Get-Content -LiteralPath $output -Raw -Encoding UTF8 } else { '' }
    if ($null -eq $text) { $text = '' }
    Add-Content -LiteralPath $InstallLog -Value $text -Encoding UTF8
    if ($code -ne 0) { throw "La préparation de la base a échoué (code $code). Voir $InstallLog" }
    return ($text -match 'ADMIN_CREE=oui')
  } finally {
    foreach ($name in $saved.Keys) { [Environment]::SetEnvironmentVariable($name, $saved[$name], 'Process') }
    Remove-Item -LiteralPath $output -ErrorAction SilentlyContinue
  }
}

function Set-WcpFirewall($Config, [switch]$Public) {
  $ports = @((Get-WcpSetting $Config 'SERVER_PORT' '4000'), (Get-WcpSetting $Config 'HTTPS_PORT' '4443'))
  $profiles = if ($Public) { @('Domain', 'Private', 'Public') } else { @('Domain', 'Private') }
  Get-NetFirewallRule -Name $FirewallName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  New-NetFirewallRule -Name $FirewallName -DisplayName $FirewallDisplayName -Group $FirewallDisplayName `
    -Description 'Accès des tablettes, téléphones et écrans au serveur Wushu Competition Pro (réseau local).' `
    -Direction Inbound -Action Allow -Protocol TCP -LocalPort $ports -Program $script:NodeExe -Profile $profiles | Out-Null
  Write-WcpLog ("Pare-feu : ports {0} ouverts pour les réseaux {1}." -f ($ports -join ', '), ($profiles -join ', '))
}

try {
  Initialize-WcpDirectories
  Write-WcpLog "Initialisation de l'installation ($script:InstallDir)."
  if (-not (Test-Path -LiteralPath $script:NodeExe)) { throw "Node.js introuvable : $script:NodeExe" }
  if (-not (Test-Path -LiteralPath (Join-Path $script:PgBin 'pg_ctl.exe'))) { throw "PostgreSQL introuvable : $script:PgBin" }

  # Un serveur encore lancé (mise à jour) est arrêté avant de toucher aux fichiers.
  Stop-WcpServer

  if (-not (Test-Path -LiteralPath $script:ConfigFile)) { New-WcpConfig }
  $config = Read-WcpConfig
  $databaseUrl = Get-WcpSetting $config 'DATABASE_URL' ''
  if ($databaseUrl -eq '') { throw "DATABASE_URL absent de $script:ConfigFile" }

  if (Test-Path -LiteralPath $SuperuserFile) {
    $superPassword = (Get-Content -LiteralPath $SuperuserFile -Encoding UTF8 | Select-Object -First 1).Trim()
  } elseif (Test-Path -LiteralPath (Join-Path $script:PgData 'PG_VERSION')) {
    throw "Base existante mais mot de passe du superutilisateur introuvable ($SuperuserFile)."
  } else {
    $superPassword = New-WcpSecret 32
    Write-WcpProtectedFile $SuperuserFile $superPassword
  }

  Initialize-WcpCluster $superPassword
  Start-WcpPostgres
  try {
    $adminPassword = 'Wcp-' + (New-WcpSecret 4) + '-' + (New-WcpSecret 4) + '-' + (New-WcpSecret 4)
    $adminCreated = Invoke-WcpInstallationCli $superPassword $databaseUrl $adminPassword
  } finally {
    Stop-WcpPostgres
  }

  if ($adminCreated) {
    $text = @(
      'Wushu Competition Pro : premier mot de passe du compte « admin ».',
      "Identifiant : admin",
      "Mot de passe : $adminPassword",
      'Un nouveau mot de passe est demandé à la première connexion ; ce fichier ne sert plus ensuite.'
    ) -join "`r`n"
    Write-WcpProtectedFile $AdminPasswordFile $text
    if ($FichierMotDePasse -ne '') { [System.IO.File]::WriteAllText($FichierMotDePasse, $adminPassword, (New-Object System.Text.UTF8Encoding($false))) }
    Write-WcpLog "Compte « admin » créé (mot de passe dans $AdminPasswordFile, lisible par un administrateur)."
  } else {
    Write-WcpLog 'Compte « admin » déjà présent : mot de passe inchangé.'
  }

  Set-WcpFirewall $config -Public:$ParefeuPublic
  Write-WcpLog 'Initialisation terminée.'
  exit 0
} catch {
  Show-WcpMessage ("L'installation n'a pas pu être terminée :`r`n" + $_.Exception.Message) -IsError -Quiet:$Silencieux
  exit 1
}
