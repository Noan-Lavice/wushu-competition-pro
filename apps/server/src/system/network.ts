import { networkInterfaces } from 'node:os';
import type { NetworkAddressDto } from '@wcp/types';

/**
 * Adresses IP de l'ordinateur serveur. Les adresses IPv4 non internes sont
 * celles que les tablettes et smartphones doivent utiliser sur le Wi-Fi local.
 */
export function listNetworkAddresses(port: number): NetworkAddressDto[] {
  const result: NetworkAddressDto[] = [];
  for (const [interfaceName, addresses] of Object.entries(networkInterfaces())) {
    for (const info of addresses ?? []) {
      if (info.family !== 'IPv4' && info.family !== 'IPv6') continue;
      // Les adresses IPv6 de lien local (fe80::) ne sont pas utilisables simplement.
      if (info.family === 'IPv6' && info.address.toLowerCase().startsWith('fe80')) continue;
      const host = info.family === 'IPv6' ? `[${info.address}]` : info.address;
      result.push({
        interfaceName,
        address: info.address,
        family: info.family,
        internal: info.internal,
        url: `http://${host}:${port}`,
      });
    }
  }
  // IPv4 externes d'abord : ce sont les adresses à afficher aux utilisateurs.
  return result.sort((a, b) => Number(a.internal) - Number(b.internal) || (a.family === 'IPv4' ? -1 : 1));
}

/**
 * Adresses à donner aux appareils du réseau local (QR code d'appairage, lien
 * d'un écran public) : IPv4 d'abord, 4 au plus. Si le serveur n'écoute que sur
 * une adresse précise (configuration), c'est elle qui vient en premier.
 */
export function serverUrls(config: { port: number; host?: string | null }): string[] {
  const addresses = listNetworkAddresses(config.port);
  const external = addresses.filter((a) => !a.internal);
  const ordered = [...external.filter((a) => a.family === 'IPv4'), ...external.filter((a) => a.family === 'IPv6')];
  const urls = ordered.map((a) => a.url);
  if (config.host && !['0.0.0.0', '::', ''].includes(config.host)) {
    const bound = `http://${config.host.includes(':') ? `[${config.host}]` : config.host}:${config.port}`;
    return [bound, ...urls.filter((u) => u !== bound)].slice(0, 4);
  }
  return urls.slice(0, 4);
}
