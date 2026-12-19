import { RateLimit, Stores } from "koa2-ratelimit";

/**
 * Inferno-only (19 December, the overnight hunt's performance report: "every rate-limited request scans ALL live limiter
 * keys"): koa2-ratelimit's MemoryStore walks every key of every limiter (one shared object) on each request to delete
 * expired ones, so a limited request cost grew with (players online) x (limiters they touch): about 1 ms each at 12,000
 * keys. This store keeps the same counters in a Map, resets a key when it is next counted after its window, and drops
 * stale keys once a minute: O(1) a request. Made the default for every limiter before any is made (imported first by
 * each file that makes limiters).
 */
type Hit = { counter: number; end: number };

class LazyMemoryStore extends Stores.Memory {
  private hits = new Map<string, Hit>();

  constructor() {
    super();
    setInterval(() => this.sweep(), 60_000).unref?.();
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async incr(key: string, options: any, weight: number): Promise<{ counter: number; dateEnd: number }> {
    const now = Date.now();
    let hit = this.hits.get(key);
    if (!hit || hit.end <= now) {
      hit = { counter: 0, end: now + Number(options.interval) };
      this.hits.set(key, hit);
    }
    hit.counter += weight;
    return { counter: hit.counter, dateEnd: hit.end };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async decrement(key: string, _options: any, weight: number): Promise<void> {
    const hit = this.hits.get(key);
    if (hit) hit.counter -= weight;
  }

  async saveAbuse(): Promise<void> {}

  private sweep(): void {
    const now = Date.now();
    for (const [k, h] of this.hits) if (h.end <= now) this.hits.delete(k);
  }
}

RateLimit.defaultOptions({ store: new LazyMemoryStore() as unknown as InstanceType<typeof Stores.Memory> });

export const lazyRateStoreReady = true;
