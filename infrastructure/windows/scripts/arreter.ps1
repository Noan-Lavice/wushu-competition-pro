# Wushu Competition Pro : arrête le serveur puis la base de données.
# Raccourci « Arrêter le serveur ». Les tablettes et écrans perdent alors la connexion :
# les saisies hors connexion restent en attente sur les tablettes jusqu'au prochain démarrage.

param([switch]$Silencieux)

. (Join-Path $PSScriptRoot 'commun.ps1')

try {
  if (-not $Silencieux) {
    Add-Type -AssemblyName System.Windows.Forms
    $answer = [System.Windows.Forms.MessageBox]::Show(
      "Arrêter le serveur Wushu Competition Pro ?`r`n`r`nLes tablettes, téléphones et écrans ne pourront plus le joindre jusqu'au prochain démarrage.",
      'Wushu Competition Pro', [System.Windows.Forms.MessageBoxButtons]::YesNo, [System.Windows.Forms.MessageBoxIcon]::Question)
    if ($answer -ne [System.Windows.Forms.DialogResult]::Yes) { exit 0 }
  }
  Stop-WcpServer
  Stop-WcpPostgres
  Show-WcpMessage 'Serveur arrêté.' -Quiet:$Silencieux
  exit 0
} catch {
  Show-WcpMessage ("L'arrêt n'a pas abouti :`r`n" + $_.Exception.Message + "`r`n`r`nJournaux : $script:LogDir") -IsError -Quiet:$Silencieux
  exit 1
}
