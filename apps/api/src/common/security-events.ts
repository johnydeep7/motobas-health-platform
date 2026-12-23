import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { sqlTable } from './db-schema';

/**
 * A durable record of the security events the platform already reacts to: failed logins, a locked account and the
 * requests the rate limiter refused.
 *
 * Nothing is added to the request path except a map lookup. The counts are buffered in memory for a few seconds,
 * folded per (kind, route, address, minute) and written in one statement, so a caller that hammers the API cannot
 * turn its own attack into a write flood against the free-tier database.
 *
 * The table is operational data, created here on first use for the same reason rate_limit_counters is: a host that
 * does not run migrations during a deploy still records what happens to it. The migration in prisma/migrations
 * creates the identical table, so applying it later is a no-op.
 */
export type SecurityEventKind = 'LOGIN_FAILED' | 'ADMIN_LOGIN_FAILED' | 'LOGIN_LOCKED' | 'ADMIN_TOTP_FAILED' | 'RATE_LIMITED';

export const SECURITY_EVENT_KINDS: SecurityEventKind[] = [
  'LOGIN_FAILED',
  'ADMIN_LOGIN_FAILED',
  'LOGIN_LOCKED',
  'ADMIN_TOTP_FAILED',
  'RATE_LIMITED',
];

export interface SecurityThresholds {
  /** How far back a count looks. */
  windowMinutes: number;
  /** How many events of a kind inside that window mean "something is going on". */
  alertOn: Partial<Record<SecurityEventKind, number>>;
}

const FALLBACK_THRESHOLDS: SecurityThresholds = {
  windowMinutes: 15,
  // A person mistyping a password a few times is normal; twenty failures across the platform in a quarter of an hour
  // is not. The administrator's own login is held to a much lower bar because that one account opens every clinic.
  alertOn: { LOGIN_FAILED: 20, ADMIN_LOGIN_FAILED: 5, LOGIN_LOCKED: 3, RATE_LIMITED: 150 },
};

const THRESHOLD_FILE = 'security-watch.json';

/**
 * The thresholds live in one file, ops/security-watch.json, because two very different readers need the same
 * numbers: this API (the panel and the digest) and the GitHub Actions security watch, which reads the table straight
 * from the database and has no way to import TypeScript. One file, two readers, no chance of the two disagreeing
 * about what "a spike" means.
 */
export function loadSecurityThresholds(): SecurityThresholds {
  const candidates = [
    path.join(process.cwd(), 'ops', THRESHOLD_FILE),
    path.join(process.cwd(), '..', '..', 'ops', THRESHOLD_FILE),
    path.join(__dirname, '..', '..', '..', '..', 'ops', THRESHOLD_FILE),
    path.join(__dirname, '..', '..', '..', 'ops', THRESHOLD_FILE),
  ];
  for (const candidate of candidates) {
    try {
      if (!existsSync(candidate)) continue;
      const parsed = JSON.parse(readFileSync(candidate, 'utf8')) as Partial<SecurityThresholds>;
      const windowMinutes = Number(parsed.windowMinutes);
      const alertOn = parsed.alertOn ?? {};
      if (!Number.isFinite(windowMinutes) || windowMinutes <= 0) continue;
      return { windowMinutes, alertOn: { ...FALLBACK_THRESHOLDS.alertOn, ...alertOn } };
    } catch {
      /* a broken file must not stop the API from starting */
    }
  }
  return FALLBACK_THRESHOLDS;
}

const EVENTS = sqlTable('security_events');
const TABLE_DDL = `CREATE TABLE IF NOT EXISTS ${EVENTS} (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind varchar(40) NOT NULL,
  route varchar(120) NOT NULL,
  ip_hash varchar(64) NOT NULL DEFAULT '',
  count integer NOT NULL DEFAULT 1,
  bucket_start timestamptz(3) NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT security_events_unique UNIQUE (kind, route, ip_hash, bucket_start)
)`;
const INDEX_DDL = [
  `CREATE INDEX IF NOT EXISTS security_events_bucket_idx ON ${EVENTS} (bucket_start)`,
  `CREATE INDEX IF NOT EXISTS security_events_kind_bucket_idx ON ${EVENTS} (kind, bucket_start)`,
];
const MINUTE_MS = 60_000;
/** A flush every ten seconds keeps a minute's worth of a slow attack to one row per route and address. */
const DEFAULT_FLUSH_MS = 10_000;
/** Beyond this many distinct buckets in one flush the rest are folded together, so the write stays one statement. */
const MAX_BUCKETS = 300;

interface Bucket {
  kind: SecurityEventKind;
  route: string;
  ipHash: string;
  bucketStart: number;
  count: number;
}

/** Addresses are stored as a salted hash: enough to tell one caller from another, not a log of who visited. */
export function hashIp(ip?: string): string {
  if (!ip) return '';
  return createHash('sha256')
    .update(`${process.env.SECURITY_EVENT_SALT ?? 'motobas-security'}:${ip}`)
    .digest('hex')
    .slice(0, 32);
}

export class SecurityEventLog {
  private readonly buckets = new Map<string, Bucket>();
  private pool?: Pool;
  private ready?: Promise<void>;
  private timer?: NodeJS.Timeout;
  private lastWarn = 0;
  private dropped = 0;
  private readonly flushMs: number;

  constructor(
    private readonly connectionString: string | undefined,
    private readonly warn: (m: string) => void = console.warn,
  ) {
    this.flushMs = Math.max(50, Number(process.env.SECURITY_EVENT_FLUSH_MS ?? DEFAULT_FLUSH_MS) || DEFAULT_FLUSH_MS);
    if (!connectionString) return;
    this.pool = new Pool({
      connectionString,
      max: 1,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
      options: '-c timezone=UTC',
    });
    this.pool.on('error', (e) => this.warnOnce(`security-event store connection error: ${e.message}`));
    this.timer = setInterval(() => {
      void this.flush();
    }, this.flushMs);
    this.timer.unref?.();
  }

  private warnOnce(message: string) {
    if (Date.now() - this.lastWarn < 60_000) return;
    this.lastWarn = Date.now();
    this.warn(message);
  }

  /** Never throws, never waits: a security log that can break a login is worse than no log. */
  record(kind: SecurityEventKind, route: string, ip?: string): void {
    if (!this.pool) return;
    const bucketStart = Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS;
    const ipHash = hashIp(ip);
    const key = `${kind}|${route}|${ipHash}|${bucketStart}`;
    const existing = this.buckets.get(key);
    if (existing) {
      existing.count += 1;
      return;
    }
    if (this.buckets.size >= MAX_BUCKETS) {
      this.dropped += 1;
      return;
    }
    this.buckets.set(key, { kind, route: route.slice(0, 120), ipHash, bucketStart, count: 1 });
  }

  private async ensure(): Promise<void> {
    if (!this.pool) return;
    if (!this.ready) {
      const pool = this.pool;
      this.ready = (async () => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          // A different advisory-lock key from the rate-limit table: two instances may create their own tables at once.
          await client.query('SELECT pg_advisory_xact_lock(918273646)');
          await client.query(TABLE_DDL);
          for (const ddl of INDEX_DDL) await client.query(ddl);
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw error;
        } finally {
          client.release();
        }
      })().catch((error: Error) => {
        this.ready = undefined; // the next flush tries again
        throw error;
      });
    }
    return this.ready;
  }

  /** Writes what is buffered. Called on a timer, and directly by tests and by the shutdown path. */
  async flush(): Promise<void> {
    if (!this.pool || this.buckets.size === 0) return;
    const rows = [...this.buckets.values()];
    this.buckets.clear();
    if (this.dropped > 0)
      this.warnOnce(
        `${this.dropped} security events were dropped without being recorded (more than ${MAX_BUCKETS} distinct buckets in one flush)`,
      );
    this.dropped = 0;
    const values: unknown[] = [];
    const tuples = rows.map((row, index) => {
      const base = index * 5;
      values.push(row.kind, row.route, row.ipHash, new Date(row.bucketStart).toISOString(), row.count);
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}::timestamptz, $${base + 5}::int)`;
    });
    const sql = `INSERT INTO ${EVENTS} (kind, route, ip_hash, bucket_start, count) VALUES ${tuples.join(', ')}
      ON CONFLICT (kind, route, ip_hash, bucket_start) DO UPDATE SET count = ${EVENTS}.count + EXCLUDED.count`;
    try {
      await this.ensure();
      await this.pool.query(sql, values);
    } catch (error) {
      this.warnOnce(`security events not recorded: ${(error as Error).message}`);
    }
  }

  async close(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.flush();
    await this.pool?.end().catch(() => undefined);
  }
}

let shared: SecurityEventLog | undefined;

/** One log per process, so the middleware and the login paths write into the same buffers. */
export function getSecurityEventLog(): SecurityEventLog {
  if (!shared) {
    const database = process.env.DATABASE_URL;
    shared = new SecurityEventLog(process.env.SECURITY_EVENTS === 'off' ? undefined : database, (m) => console.warn(m));
  }
  return shared;
}

/** Convenience for call sites that only want to say "this happened". */
export function recordSecurityEvent(kind: SecurityEventKind, route: string, ip?: string): void {
  try {
    getSecurityEventLog().record(kind, route, ip);
  } catch {
    /* never let logging break the request */
  }
}
