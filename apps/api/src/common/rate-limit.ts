import Redis from 'ioredis';
import { Pool } from 'pg';
import { sqlTable } from './db-schema';

export interface RateResult {
  count: number;
  resetInMs: number;
}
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
    if (!b || b.resetAt <= now) {
      b = { count: 1, resetAt: now + windowMs };
      this.buckets.set(key, b);
    } else b.count += 1;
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
  constructor(
    url: string,
    private readonly warn: (msg: string) => void = console.warn,
  ) {
    this.redis = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 2000, lazyConnect: false });
    this.redis.on('error', (e) => {
      if (Date.now() - this.lastWarn > 30_000) {
        this.lastWarn = Date.now();
        this.warn(`redis rate-limit store error: ${e.message}; using in-process counters`);
      }
    });
  }
  async hit(key: string, windowMs: number): Promise<RateResult> {
    try {
      const [count, ttl] = (await this.redis.eval(LUA, 1, `mtb:rl:${key}`, String(windowMs))) as [number, number];
      return { count, resetInMs: ttl };
    } catch {
      return this.fallback.hit(key, windowMs);
    }
  }
  async peek(key: string): Promise<number> {
    try {
      return Number(await this.redis.get(`mtb:rl:${key}`)) || 0;
    } catch {
      return this.fallback.peek(key);
    }
  }
  async close() {
    this.redis.disconnect();
  }
}

/*
 * Shared counters on the database the platform already runs on.
 *
 * The free hosting tier has no Redis, so without this every instance (and every restart) kept its own counters: a
 * caller spread over two instances got twice the allowance, and idling the service long enough to spin it down reset
 * every bucket. The counters are one row per key in PostgreSQL (Neon's free tier, same region as the API), written
 * with a single upsert that increments and returns the new count atomically, so two processes incrementing at the same
 * moment cannot both read the same value.
 *
 * Cost of the honest answer: one round trip to the database per rate-limited request. That is a few milliseconds in
 * the same region, and only for the endpoints in main.ts's policy table, not for every request. If the database is
 * unreachable the store falls back to per-process counters and says so in the log, so a database problem can weaken a
 * limit but can never remove it. This is documented in docs/OPERATIONS.md.
 */
const COUNTERS = sqlTable('rate_limit_counters');
const TABLE_DDL = `CREATE TABLE IF NOT EXISTS ${COUNTERS} (
  key varchar(200) PRIMARY KEY,
  count integer NOT NULL DEFAULT 0,
  reset_at timestamptz(3) NOT NULL
)`;
const INDEX_DDL = `CREATE INDEX IF NOT EXISTS rate_limit_counters_reset_at_idx ON ${COUNTERS} (reset_at)`;

// One statement: the row is created on first sight, and after its window passes it starts again from 1.
const HIT_SQL = `INSERT INTO ${COUNTERS} AS c (key, count, reset_at)
VALUES ($1, 1, now() + ($2::bigint * interval '1 millisecond'))
ON CONFLICT (key) DO UPDATE SET
  count = CASE WHEN c.reset_at <= now() THEN 1 ELSE c.count + 1 END,
  reset_at = CASE WHEN c.reset_at <= now() THEN now() + ($2::bigint * interval '1 millisecond') ELSE c.reset_at END
RETURNING c.count AS count,
  GREATEST(1, CEIL(EXTRACT(EPOCH FROM (c.reset_at - now())) * 1000))::int AS reset_in_ms`;
const PEEK_SQL = `SELECT count FROM ${COUNTERS} WHERE key = $1 AND reset_at > now()`;
const PRUNE_SQL = `DELETE FROM ${COUNTERS} WHERE reset_at < now() - interval '10 minutes'`;

export class PostgresRateStore implements RateStore {
  private readonly pool: Pool;
  private readonly fallback = new MemoryRateStore();
  private ready?: Promise<void>;
  private lastWarn = 0;
  private readonly pruneTimer: NodeJS.Timeout;
  constructor(
    connectionString: string,
    private readonly warn: (msg: string) => void = console.warn,
  ) {
    this.pool = new Pool({
      connectionString,
      max: 2,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
      options: '-c timezone=UTC',
    });
    this.pool.on('error', (e) => this.warnOnce(`rate-limit store connection error: ${e.message}; using in-process counters`));
    // Expired rows are useless; a slow sweep keeps the table to the size of the live windows.
    this.pruneTimer = setInterval(() => {
      void this.prune();
    }, 10 * 60_000);
    this.pruneTimer.unref?.();
  }

  private warnOnce(message: string) {
    if (Date.now() - this.lastWarn < 30_000) return;
    this.lastWarn = Date.now();
    this.warn(message);
  }

  /**
   * The table is operational data, not domain data: it is created here so a deployment does not depend on migrations.
   * Two instances starting together would otherwise race each other's CREATE TABLE IF NOT EXISTS (PostgreSQL reports a
   * duplicate key on its own catalog), so the statement takes a transaction-scoped advisory lock first.
   */
  private async ensure(): Promise<void> {
    if (!this.ready) {
      this.ready = (async () => {
        const client = await this.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SELECT pg_advisory_xact_lock(918273645)');
          await client.query(TABLE_DDL);
          await client.query(INDEX_DDL);
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw error;
        } finally {
          client.release();
        }
      })().catch((error: Error) => {
        this.ready = undefined; // the next request tries again
        throw error;
      });
    }
    return this.ready;
  }

  async hit(key: string, windowMs: number): Promise<RateResult> {
    try {
      await this.ensure();
      const { rows } = await this.pool.query<{ count: number; reset_in_ms: number }>(HIT_SQL, [
        key,
        String(Math.max(1, Math.round(windowMs))),
      ]);
      const row = rows[0];
      if (!row) throw new Error('rate-limit upsert returned no row');
      return { count: Number(row.count), resetInMs: Number(row.reset_in_ms) };
    } catch (error) {
      this.warnOnce(`rate-limit store error: ${(error as Error).message}; using in-process counters`);
      return this.fallback.hit(key, windowMs);
    }
  }

  async peek(key: string): Promise<number> {
    try {
      await this.ensure();
      const { rows } = await this.pool.query<{ count: number }>(PEEK_SQL, [key]);
      return rows[0] ? Number(rows[0].count) : 0;
    } catch {
      return this.fallback.peek(key);
    }
  }

  private async prune(): Promise<void> {
    try {
      await this.ensure();
      await this.pool.query(PRUNE_SQL);
    } catch {
      /* the sweep is best effort; rows also expire by comparison */
    }
  }

  async close() {
    clearInterval(this.pruneTimer);
    await this.pool.end().catch(() => undefined);
  }
}

/**
 * The store every limit counts into: Redis when REDIS_URL is set, otherwise the platform database, otherwise memory.
 * RATE_LIMIT_STORE=memory forces per-process counters (a local run without a database).
 */
export function createRateStore(warn: (m: string) => void = console.warn): RateStore {
  if (process.env.REDIS_URL) return new RedisRateStore(process.env.REDIS_URL, warn);
  const database = process.env.DATABASE_URL;
  if (database && process.env.RATE_LIMIT_STORE !== 'memory') return new PostgresRateStore(database, warn);
  return new MemoryRateStore();
}

let shared: RateStore | undefined;

/** One store per process, so the request middleware and the booking guard count into the same buckets. */
export function getRateStore(warn?: (m: string) => void): RateStore {
  if (!shared) shared = createRateStore(warn);
  return shared;
}
