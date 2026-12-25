import { HttpException, HttpStatus } from '@nestjs/common';

export type LoginThrottleOptions = {
  /**
   * Wrong passwords from one address for one account before that pair is refused. Kept at the same number the
   * per-address login rate limit already allows (8 per 15 minutes), so the two never disagree about an address that
   * is doing something ordinary, and this tier still holds when the shared counter store is unavailable.
   */
  pairLimit?: number;
  pairWindowMs?: number;
  /** Failures for the account as a whole before every attempt is slowed down. */
  identifierDelayAt?: number;
  identifierWindowMs?: number;
  /** The longest wait a slow login adds, so a login request still answers. */
  maxDelayMs?: number;
  maxEntries?: number;
};

const DEFAULTS: Required<LoginThrottleOptions> = {
  pairLimit: 8,
  pairWindowMs: 5 * 60_000,
  identifierDelayAt: 10,
  identifierWindowMs: 15 * 60_000,
  maxDelayMs: 2_000,
  maxEntries: 10_000,
};

type Entry = { count: number; resetAt: number };

/**
 * Brute-force protection for the login form, in two tiers, because one tier cannot be both a guard and fair.
 *
 * The pair tier is the guard. A handful of wrong passwords from one address for one account refuses *that pair*
 * for a short window, so guessing stays slow without touching anyone else.
 *
 * The identifier tier is only a delay, never a refusal. After many failures across many addresses a login waits
 * up to a couple of seconds before it is checked. That is the whole difference from keying a hard lock on the
 * identifier alone: a stranger can make a clinic's login slower, but cannot make it impossible, which is what
 * ten wrong passwords every quarter of an hour used to do (the attacker only had to keep going to keep the owner
 * out, and the owner's correct password was refused as well).
 *
 * Keys live in this process only, so on a multi-instance deployment each instance counts what it saw. That is the
 * same trade-off the rest of the limiter makes, and the pair tier is what stops a real attempt.
 */
export class LoginThrottle {
  private readonly options: Required<LoginThrottleOptions>;
  private readonly pairs = new Map<string, Entry>();
  private readonly identifiers = new Map<string, Entry>();

  constructor(options: LoginThrottleOptions = {}) {
    this.options = { ...DEFAULTS, ...options };
  }

  /**
   * The wait this attempt owes before the password is checked, in milliseconds.
   * Throws 429 when this address has already spent its attempts for this account.
   */
  gate(identifier: string, address: string): number {
    const now = Date.now();
    const pair = this.read(this.pairs, `${identifier}\u0000${address}`, now, this.options.pairWindowMs);
    if (pair && pair.count >= this.options.pairLimit) {
      throw new HttpException(
        { code: 'AUTH_TOO_MANY_FAILED_ATTEMPTS_FROM_THIS', message: 'Too many failed attempts from this address; retry in a few minutes' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const account = this.read(this.identifiers, identifier, now, this.options.identifierWindowMs);
    if (!account || account.count < this.options.identifierDelayAt) return 0;
    const steps = account.count - this.options.identifierDelayAt;
    return Math.min(this.options.maxDelayMs, 250 * 2 ** Math.min(steps, 4));
  }

  noteFailure(identifier: string, address: string): void {
    this.bump(this.pairs, `${identifier}\u0000${address}`, this.options.pairWindowMs);
    this.bump(this.identifiers, identifier, this.options.identifierWindowMs);
  }

  /** A correct password clears the pair and the account, so an honest typo never lingers. */
  noteSuccess(identifier: string, address: string): void {
    this.pairs.delete(`${identifier}\u0000${address}`);
    this.identifiers.delete(identifier);
  }

  /** Test seam: forget everything. */
  clear(): void {
    this.pairs.clear();
    this.identifiers.clear();
  }

  private read(map: Map<string, Entry>, key: string, now: number, windowMs: number): Entry | undefined {
    const entry = map.get(key);
    if (!entry) return undefined;
    if (entry.resetAt <= now) {
      map.delete(key);
      return undefined;
    }
    // A window that has almost run out starts again rather than letting a caller time a burst to the boundary.
    if (entry.resetAt - now < windowMs / 2) entry.resetAt = now + windowMs;
    return entry;
  }

  private bump(map: Map<string, Entry>, key: string, windowMs: number): void {
    if (map.size > this.options.maxEntries) map.clear();
    const now = Date.now();
    const entry = map.get(key);
    if (!entry || entry.resetAt <= now) map.set(key, { count: 1, resetAt: now + windowMs });
    else entry.count += 1;
  }
}
