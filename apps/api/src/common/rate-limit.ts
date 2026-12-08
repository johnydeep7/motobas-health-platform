import Redis from 'ioredis';

export interface RateResult { count: number; resetInMs: number; }
export interface RateStore {
  hit(key: string, windowMs: number): Promise<RateResult>;
  /** The current count without counting this call: used where only finished work should fill the bucket. */
  peek(key: string): Promise<number>;
  close?(): Promise<void>;
}

export class MemoryRateStore implements RateStore {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();
  async hit(key: string, windowMs: number): Promise<RateResult> {
    const now = Date.now();
    let b = this.buckets.get(key);
    if (!b || b.resetAt <= now) { b = { count: 1, resetAt: now + windowMs }; this.buckets.set(key, b); } else b.count += 1;
    if (this.buckets.size > 10000) for (const [k, v] of this.buckets) if (v.resetAt <= now) this.buckets.delete(k);
    return { count: b.count, resetInMs: b.resetAt - now };
  }

  async peek(key: string): Promise<number> {
    const b = this.buckets.get(key);
    return b && b.resetAt > Date.now() ? b.count : 0;
  }
}

// Atomic fixed-window counter: INCR, set expiry on first hit, return count and remaining TTL.
const LUA = `local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local t = redis.call('PTTL', KEYS[1])
if t < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); t = tonumber(ARGV[1]) end
return {c, t}`;

/** Shared across API instances. If Redis is unreachable it degrades to a per-process counter (and logs), never to "no limit". */
export class RedisRateStore implements RateStore {
  private readonly redis: Redis;
  private readonly fallback = new MemoryRateStore();
  private lastWarn = 0;
  constructor(url: string, private readonly warn: (msg: string) => void = console.warn) {
    this.redis = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 2000, lazyConnect: false });
    this.redis.on('error', (e) => { if (Date.now() - this.lastWarn > 30_000) { this.lastWarn = Date.now(); this.warn(`redis rate-limit store error: ${e.message}; using in-process counters`); } });
  }
  async hit(key: string, windowMs: number): Promise<RateResult> {
    try {
      const [count, ttl] = (await this.redis.eval(LUA, 1, `mtb:rl:${key}`, String(windowMs))) as [number, number];
      return { count, resetInMs: ttl };
    } catch { return this.fallback.hit(key, windowMs); }
  }
  async peek(key: string): Promise<number> {
    try { return Number(await this.redis.get(`mtb:rl:${key}`)) || 0; } catch { return this.fallback.peek(key); }
  }
  async close() { this.redis.disconnect(); }
}

export function createRateStore(warn?: (m: string) => void): RateStore {
  const url = process.env.REDIS_URL;
  return url ? new RedisRateStore(url, warn) : new MemoryRateStore();
}

let shared: RateStore | undefined;

/** One store per process, so the request middleware and the booking guard count into the same buckets. */
export function getRateStore(warn?: (m: string) => void): RateStore {
  if (!shared) shared = createRateStore(warn);
  return shared;
}
