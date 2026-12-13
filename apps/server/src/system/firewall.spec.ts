import { describe, expect, it } from 'vitest';
import { firewallStatus, parseFirewallOutput } from './firewall.js';

describe('diagnostic du pare-feu Windows', () => {
  it('règle présente, réseau privé : aucun message', () => {
    const status = parseFirewallOutput('﻿REGLE|True|Domain, Private\r\nRESEAU|Private|Wi-Fi Compétition\r\n');
    expect(status).toMatchObject({ checked: true, ruleFound: true, ruleEnabled: true, ruleProfiles: ['Domain', 'Private'], message: null });
    expect(status.networkProfiles).toEqual([{ name: 'Wi-Fi Compétition', category: 'Private' }]);
  });

  it('réseau public non couvert : message pour le classer en privé', () => {
    const status = parseFirewallOutput('REGLE|True|Domain, Private\nRESEAU|Public|Salle|Gymnase\n');
    expect(status.networkProfiles[0]).toEqual({ name: 'Salle|Gymnase', category: 'Public' });
    expect(status.message).toContain('« Salle|Gymnase »');
    expect(status.message).toContain('Privé');
  });

  it('règle couvrant aussi le public (option de l’installateur) ou « Any »', () => {
    expect(parseFirewallOutput('REGLE|True|Domain, Private, Public\nRESEAU|Public|Salle').message).toBeNull();
    expect(parseFirewallOutput('REGLE|True|Any\nRESEAU|Public|Salle').ruleProfiles).toEqual(['Domain', 'Private', 'Public']);
    expect(parseFirewallOutput('REGLE|True|Domain, Private\nRESEAU|DomainAuthenticated|Club').message).toBeNull();
  });

  it('règle absente ou désactivée', () => {
    expect(parseFirewallOutput('REGLE|absente\nRESEAU|Private|Salle')).toMatchObject({ ruleFound: false });
    expect(parseFirewallOutput('REGLE|absente').message).toContain('absente');
    expect(parseFirewallOutput('REGLE|False|Private').message).toContain('désactivée');
  });

  it('sortie illisible ou système autre que Windows', async () => {
    expect(parseFirewallOutput('')).toMatchObject({ checked: false, ruleFound: null });
    expect(await firewallStatus('linux')).toMatchObject({ checked: false, ruleFound: null, ruleProfiles: [] });
  });
});
