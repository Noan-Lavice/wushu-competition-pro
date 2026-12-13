import { execFile } from 'node:child_process';
import type { FirewallStatusDto } from '@wcp/types';

/** Nom de la règle créée par l'installateur Windows. */
export const FIREWALL_RULE_NAME = 'Wushu Competition Pro';
const CACHE_MS = 60_000;

let cache: { at: number; value: FirewallStatusDto } | null = null;

function run(file: string, args: string[]): Promise<{ code: number; stdout: string }> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 10_000, encoding: 'utf8' }, (error, stdout) => {
      const code = error ? (error as { code?: unknown }).code : 0;
      resolve({ code: typeof code === 'number' ? code : error ? 1 : 0, stdout: stdout ?? '' });
    });
  });
}

/**
 * Diagnostic du pare-feu Windows : règle de l'installateur présente, et
 * catégorie des réseaux (un Wi-Fi classé « Public » bloque souvent les
 * appareils). Sans objet hors de Windows.
 */
export async function firewallStatus(platform: NodeJS.Platform = process.platform): Promise<FirewallStatusDto> {
  if (platform !== 'win32') {
    return { checked: false, ruleFound: null, networkProfiles: [], message: 'Vérification disponible sous Windows uniquement.' };
  }
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const rule = await run('netsh', ['advfirewall', 'firewall', 'show', 'rule', `name=${FIREWALL_RULE_NAME}`]);
  const profiles = await run('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    'Get-NetConnectionProfile | ForEach-Object { "$($_.Name)|$($_.NetworkCategory)" }',
  ]);
  const networkProfiles = profiles.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, category] = line.split('|');
      return { name: name ?? '', category: category ?? '' };
    });
  const ruleFound = rule.code === 0;
  const publicNetworks = networkProfiles.filter((p) => p.category === 'Public');
  let message: string | null = null;
  if (!ruleFound) message = 'Règle du pare-feu absente : les appareils ne pourront pas joindre le serveur. Réinstallez ou ajoutez la règle.';
  else if (publicNetworks.length > 0)
    message = `Réseau « ${publicNetworks.map((p) => p.name).join(', ')} » classé Public : passez-le en Privé dans les paramètres Windows (la règle du pare-feu vaut pour les réseaux privés).`;
  const value: FirewallStatusDto = { checked: true, ruleFound, networkProfiles, message };
  cache = { at: Date.now(), value };
  return value;
}
