import { execFile } from 'node:child_process';
import type { FirewallStatusDto } from '@wcp/types';

/** Identifiant (Name) de la règle créée par l'installateur Windows. */
export const FIREWALL_RULE_ID = 'WushuCompetitionPro-Entrant';
const CACHE_MS = 60_000;

let cache: { at: number; value: FirewallStatusDto } | null = null;

/**
 * Une seule commande PowerShell : état de la règle et catégorie des réseaux
 * connectés. Sortie forcée en UTF-8 (noms de réseaux accentués) ; les valeurs
 * d'énumération (Enabled, Profile, NetworkCategory) ne sont pas traduites.
 */
const SCRIPT = [
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  `$r = Get-NetFirewallRule -Name '${FIREWALL_RULE_ID}' -ErrorAction SilentlyContinue`,
  "if ($r) { 'REGLE|' + $r.Enabled + '|' + $r.Profile } else { 'REGLE|absente' }",
  "Get-NetConnectionProfile -ErrorAction SilentlyContinue | ForEach-Object { 'RESEAU|' + $_.NetworkCategory + '|' + $_.Name }",
].join('; ');

function run(file: string, args: string[]): Promise<{ code: number; stdout: string }> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 15_000, encoding: 'utf8' }, (error, stdout) => {
      const code = error ? (error as { code?: unknown }).code : 0;
      resolve({ code: typeof code === 'number' ? code : error ? 1 : 0, stdout: stdout ?? '' });
    });
  });
}

const ALL_PROFILES = ['Domain', 'Private', 'Public'];

/** Analyse la sortie de SCRIPT (fonction pure, testée). */
export function parseFirewallOutput(stdout: string): FirewallStatusDto {
  let ruleFound: boolean | null = null;
  let ruleEnabled = false;
  let ruleProfiles: string[] = [];
  const networkProfiles: { name: string; category: string }[] = [];
  for (const raw of stdout.split(/\r?\n/)) {
    const line = raw.replace(/^﻿/, '').trim();
    if (line.startsWith('REGLE|')) {
      const [, enabled, profiles] = line.split('|');
      if (enabled === 'absente') {
        ruleFound = false;
      } else {
        ruleFound = true;
        ruleEnabled = enabled === 'True';
        ruleProfiles = (profiles ?? '')
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean)
          .flatMap((p) => (p === 'Any' ? ALL_PROFILES : [p]));
      }
    } else if (line.startsWith('RESEAU|')) {
      const [, category, ...name] = line.split('|');
      networkProfiles.push({ name: name.join('|'), category: category ?? '' });
    }
  }
  if (ruleFound === null) {
    return { checked: false, ruleFound: null, ruleEnabled: null, ruleProfiles: [], networkProfiles, message: 'État du pare-feu illisible.' };
  }

  let message: string | null = null;
  // « DomainAuthenticated » (réseau d'entreprise) correspond au profil « Domain ».
  const profileOf = (category: string) => (category === 'DomainAuthenticated' ? 'Domain' : category);
  const blocked = networkProfiles.filter((p) => !ruleProfiles.includes(profileOf(p.category)));
  if (!ruleFound) {
    message = "Règle du pare-feu absente : les tablettes et téléphones ne pourront pas joindre le serveur. Relancez l'installation.";
  } else if (!ruleEnabled) {
    message = 'Règle du pare-feu désactivée : réactivez « Wushu Competition Pro » dans le Pare-feu Windows.';
  } else if (blocked.length > 0) {
    message =
      `Réseau ${blocked.map((p) => `« ${p.name} »`).join(', ')} classé ${blocked.map((p) => p.category).join(', ')} : ` +
      'la règle du pare-feu ne le couvre pas. Dans les paramètres Windows, classez ce réseau en « Privé ».';
  }
  return { checked: true, ruleFound, ruleEnabled, ruleProfiles, networkProfiles, message };
}

/**
 * Diagnostic du pare-feu Windows : règle de l'installateur présente et active,
 * réseaux qu'elle couvre, catégorie des réseaux connectés (un Wi-Fi classé
 * « Public » bloque souvent les appareils). Sans objet hors de Windows.
 */
export async function firewallStatus(platform: NodeJS.Platform = process.platform): Promise<FirewallStatusDto> {
  if (platform !== 'win32') {
    return {
      checked: false,
      ruleFound: null,
      ruleEnabled: null,
      ruleProfiles: [],
      networkProfiles: [],
      message: 'Vérification disponible sous Windows uniquement.',
    };
  }
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const result = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT]);
  const value = parseFirewallOutput(result.stdout);
  cache = { at: Date.now(), value };
  return value;
}
