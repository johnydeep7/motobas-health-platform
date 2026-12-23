/**
 * A short-lived, in-process cache for the public directory reads.
 *
 * Why it exists: every public read costs a rate-limit upsert plus its own query, and on the free stack those are the
 * only database round trips a visitor causes. A listing changes when a clinic edits its services, when a facility is
 * approved, or when a slot is taken, so the answer is allowed to be a few seconds old but never a minute old: the TTL
 * is 30 seconds by default, which is also the s-maxage the controller publishes, so a CDN in front and this cache
 * agree on how stale an answer can be.
 *
 * What it must never hold: anything patient-specific or authenticated. Only the endpoints in the directory controller
 * that answer the same thing for every visitor use it, and they take no session, no cookie and no identity.
 *
 * One load per key at a time: a key that expires while several requests are in flight gets a single query and the
 * callers share the answer, so a cold key cannot stampede the database.
 *
 * Size is the point on a 512 MB container. A listing answer can be ~139 KB, so a full map was tens of megabytes of
 * heap held by the site for answers nobody would ask again, and the memory was never handed back between bursts. The
 * map is therefore small (MAX_ENTRIES) and swept on every store, not only when it is full: an expired entry is dead
 * weight the moment it expires, and with a hundred entries the sweep is a hundred comparisons.
 *
 * Free-text searches are never stored at all (see `cacheable` on get): a search is one key per phrase anyone types,
 * so it is the one kind of key that grows without a ceiling, and the second visitor never asks the first one's words.
 *
 * Off unless the process is production (or PUBLIC_CACHE=on), so the integration tests and a local run see live data.
 */
/**
 * No shared cache in front of these reads. The copy the process keeps is dropped the moment a write lands
 * (invalidatePublicCache), but a CDN copy could not be dropped from here: with s-maxage a change the owner made in the
 * panel could sit at the edge for half a minute, and he would be looking at the old site wondering whether his save
 * worked. The process cache is the only cache, and every write clears it.
 */
export const PUBLIC_READ_CACHE_CONTROL = 'no-store';

export const DEFAULT_PUBLIC_CACHE_TTL_MS = 30_000;
const MAX_ENTRIES = 100;

export interface PublicCacheStats {
  hits: number;
  misses: number;
  entries: number;
}

export class PublicCache {
  private readonly entries = new Map<string, { value: unknown; expiresAt: number }>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private hits = 0;
  private misses = 0;

  constructor(
    private readonly ttlMs: number,
    private readonly enabled = true,
  ) {}

  stats(): PublicCacheStats {
    return { hits: this.hits, misses: this.misses, entries: this.entries.size };
  }

  /** Drop every entry now: a write has landed, so the next read must ask the database rather than the copy. */
  clear() {
    this.entries.clear();
  }

  /**
   * `cacheable: false` answers from the database every time and stores nothing: for a read whose key is free text the
   * visitor typed, which would otherwise add one entry per phrase to a map that is meant to stay small.
   */
  async get<T>(key: string, load: () => Promise<T>, options: { cacheable?: boolean } = {}): Promise<T> {
    if (!this.enabled || this.ttlMs <= 0 || options.cacheable === false) return load();
    const now = Date.now();
    const hit = this.entries.get(key);
    if (hit && hit.expiresAt > now) {
      this.hits += 1;
      return hit.value as T;
    }
    const running = this.inFlight.get(key) as Promise<T> | undefined;
    if (running) return running;
    this.misses += 1;
    const promise = load()
      .then((value) => {
        this.store(key, value);
        return value;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });
    this.inFlight.set(key, promise);
    return promise;
  }

  private store(key: string, value: unknown) {
    const now = Date.now();
    // Sweep on every store rather than only when the map is full: an entry that expired is memory held for an answer
    // nobody can be given, and on this container that memory is not given back between bursts.
    for (const [k, entry] of this.entries) if (entry.expiresAt <= now) this.entries.delete(k);
    // Still full: drop the oldest key (Map keeps insertion order) rather than growing past the ceiling.
    if (this.entries.size >= MAX_ENTRIES) this.entries.delete(this.entries.keys().next().value as string);
    this.entries.set(key, { value, expiresAt: now + this.ttlMs });
  }
}

export function createPublicCache(env: NodeJS.ProcessEnv = process.env): PublicCache {
  const raw = Number(env.PUBLIC_CACHE_TTL_MS ?? DEFAULT_PUBLIC_CACHE_TTL_MS);
  const ttlMs = Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_PUBLIC_CACHE_TTL_MS;
  const enabled = env.PUBLIC_CACHE === 'on' || (env.PUBLIC_CACHE !== 'off' && env.NODE_ENV === 'production');
  return new PublicCache(ttlMs, enabled);
}

let shared: PublicCache | undefined;

/** One cache per process, so every public read shares the same entries and the same TTL. */
export function getPublicCache(): PublicCache {
  if (!shared) shared = createPublicCache();
  return shared;
}

/**
 * A directory write has landed (a place added, edited, verified, hidden or deleted): forget what the public reads
 * answered, so the next visitor and the next sitemap request see the change instead of a copy from up to a TTL ago.
 * The TTL stays as the backstop for a write this process never saw; it is not the invalidation.
 */
export function invalidatePublicCache(): void {
  getPublicCache().clear();
}

/** Test helper: forget the process-wide cache so the next call builds a fresh one. */
export function resetPublicCacheForTests() {
  shared = undefined;
}
