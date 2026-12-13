# Wushu Competition Pro : appelé par le désinstalleur.
# Arrête le serveur et la base, retire la règle du pare-feu.
# Les données (base, sauvegardes, certificats, configuration) sont CONSERVÉES
# dans le dossier des données : supprimez-le vous-même pour tout effacer.

. (Join-Path $PSScriptRoot 'commun.ps1')

$failed = $false
try { Stop-WcpServer } catch { Write-WcpLog ("Arrêt du serveur : " + $_.Exception.Message); $failed = $true }
try { Stop-WcpPostgres } catch { Write-WcpLog ("Arrêt de PostgreSQL : " + $_.Exception.Message); $failed = $true }
try {
  Get-NetFirewallRule -Name 'WushuCompetitionPro-Entrant' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  Write-WcpLog 'Règle du pare-feu retirée.'
} catch {
  Write-WcpLog ("Pare-feu : " + $_.Exception.Message)
  $failed = $true
}
Write-WcpLog "Désinstallation : données conservées dans $script:DataDir"
if ($failed) { exit 1 }
exit 0
