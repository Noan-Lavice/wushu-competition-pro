/**
 * Limiteur de débit en mémoire à fenêtre glissante simple.
 * Suffisant pour un serveur local unique (pas de cluster).
 */
export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Enregistre une tentative ; renvoie false si la limite est dépassée. */
  hit(key: string, now = Date.now()): boolean {
    const from = now - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((t) => t > from);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 10_000) this.prune(now);
    return true;
  }

  /** Indique si une tentative serait acceptée, sans l'enregistrer. */
  peek(key: string, now = Date.now()): boolean {
    const from = now - this.windowMs;
    return (this.hits.get(key) ?? []).filter((t) => t > from).length < this.limit;
  }

  private prune(now: number): void {
    const from = now - this.windowMs;
    for (const [key, times] of this.hits) {
      if (!times.some((t) => t > from)) this.hits.delete(key);
    }
  }
}
