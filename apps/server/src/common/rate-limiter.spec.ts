import { describe, expect, it } from 'vitest';
import { SlidingWindowRateLimiter } from './rate-limiter.js';

describe('SlidingWindowRateLimiter', () => {
  it('bloque au-delà de la limite puis libère après la fenêtre', () => {
    const limiter = new SlidingWindowRateLimiter(3, 1000);
    expect(limiter.hit('ip', 0)).toBe(true);
    expect(limiter.hit('ip', 100)).toBe(true);
    expect(limiter.hit('ip', 200)).toBe(true);
    expect(limiter.hit('ip', 300)).toBe(false);
    expect(limiter.hit('autre-ip', 300)).toBe(true);
    expect(limiter.hit('ip', 1101)).toBe(true);
  });
});
