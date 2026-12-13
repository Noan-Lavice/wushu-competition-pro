# Wushu Competition Pro : démarre la base de données puis le serveur, et ouvre l'interface.
# Raccourci « Démarrer Wushu Competition Pro » (menu Démarrer, Bureau, ouverture de session).

param(
  [switch]$Silencieux,
  [switch]$SansNavigateur
)

. (Join-Path $PSScriptRoot 'commun.ps1')

# Un seul démarrage à la fois (double-clic répété sur le raccourci).
$mutex = New-Object System.Threading.Mutex($false, 'Local\WushuCompetitionProLanceur')
if (-not $mutex.WaitOne(0)) {
  Write-WcpLog 'Démarrage déjà en cours : ce lancement est ignoré.'
  exit 0
}
try {
  Initialize-WcpDirectories
  if (-not (Test-Path -LiteralPath $script:ConfigFile)) {
    throw "Configuration introuvable ($script:ConfigFile). Relancez l'installation."
  }
  $config = Read-WcpConfig
  Start-WcpPostgres
  Start-WcpServer $config
  $port = Get-WcpSetting $config 'SERVER_PORT' '4000'
  if (-not $SansNavigateur) { Start-Process "http://localhost:$port/" }
  exit 0
} catch {
  Show-WcpMessage ("Le serveur n'a pas pu démarrer :`r`n" + $_.Exception.Message + "`r`n`r`nJournaux : $script:LogDir") -IsError -Quiet:$Silencieux
  exit 1
} finally {
  $mutex.ReleaseMutex()
}
