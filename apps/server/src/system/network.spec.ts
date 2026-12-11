import { describe, expect, it } from 'vitest';
import { listNetworkAddresses } from './network.js';

describe('listNetworkAddresses', () => {
  it("liste au moins l'interface de bouclage avec une URL utilisable", () => {
    const addresses = listNetworkAddresses(4000);
    const loopback = addresses.find((a) => a.address === '127.0.0.1');
    expect(loopback?.internal).toBe(true);
    expect(loopback?.url).toBe('http://127.0.0.1:4000');
    expect(addresses.every((a) => !a.address.toLowerCase().startsWith('fe80'))).toBe(true);
  });
});
