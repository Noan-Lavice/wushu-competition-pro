# Wushu Competition Pro : état du serveur et adresses à saisir sur les tablettes et téléphones.

param([switch]$Silencieux)

. (Join-Path $PSScriptRoot 'commun.ps1')

$config = Read-WcpConfig
$port = Get-WcpSetting $config 'SERVER_PORT' '4000'
$httpsEnabled = (Get-WcpSetting $config 'HTTPS_ENABLED' 'false') -match '^(true|1)$'
$httpsPort = Get-WcpSetting $config 'HTTPS_PORT' '4443'
$running = Test-WcpServerHealth ([int]$port)
$database = Test-WcpPostgres

$lines = New-Object System.Collections.Generic.List[string]
$lines.Add(('Serveur : {0}' -f $(if ($running) { 'démarré' } else { 'arrêté' })))
$lines.Add(('Base de données : {0}' -f $(if ($database) { 'démarrée' } else { 'arrêtée' })))
$lines.Add('')
$lines.Add('Adresses pour les tablettes, téléphones et écrans (même Wi-Fi) :')
$addresses = @(Get-WcpLanAddresses)
if ($addresses.Count -eq 0) { $lines.Add('  aucune carte réseau connectée') }
foreach ($address in $addresses) {
  $lines.Add("  http://${address}:$port")
  if ($httpsEnabled) { $lines.Add("  https://${address}:$httpsPort") }
}
$lines.Add('')
try {
  $rule = @(Get-NetFirewallRule -Name 'WushuCompetitionPro-Entrant' -ErrorAction SilentlyContinue)
  if ($rule.Count -gt 0) {
    $lines.Add(('Pare-feu Windows : règle présente (réseaux {0}).' -f $rule[0].Profile))
  } else {
    $lines.Add('Pare-feu Windows : règle ABSENTE. Relancez l''installation.')
  }
  foreach ($netProfile in @(Get-NetConnectionProfile -ErrorAction SilentlyContinue)) {
    $lines.Add(('Réseau « {0} » : {1}' -f $netProfile.Name, $netProfile.NetworkCategory))
  }
} catch {
  $lines.Add('Pare-feu : état non disponible.')
}
$lines.Add('')
$lines.Add("Données : $script:DataDir")
$text = $lines -join "`r`n"
Write-Output $text

if (-not $Silencieux) {
  Add-Type -AssemblyName System.Windows.Forms
  if ($running) {
    $answer = [System.Windows.Forms.MessageBox]::Show($text + "`r`n`r`nOuvrir l'interface dans le navigateur ?", 'Wushu Competition Pro : état',
      [System.Windows.Forms.MessageBoxButtons]::YesNo, [System.Windows.Forms.MessageBoxIcon]::Information)
    if ($answer -eq [System.Windows.Forms.DialogResult]::Yes) { Start-Process "http://localhost:$port/systeme" }
  } else {
    [void][System.Windows.Forms.MessageBox]::Show($text, 'Wushu Competition Pro : état',
      [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Information)
  }
}
