/**
 * A sixty-second memory for the reads that are almost static.
 *
 * Every public page asks the API for the owner's switches, the ad in its space, the village list, the specialities and
 * the contact details. Those change when he saves a form in the panel, not between two visits, yet each one was a
 * separate round trip on every page view, and the pages asked for them one after another: the search page spent most
 * of its server time waiting for answers that had not changed since the last visitor.
 *
 * What is held here is the promise, not the value, so two requests that arrive together share one call instead of
 * making two. A failed read is never kept: its entry is dropped the moment it rejects, and the next visitor asks again
 * rather than reading the failure for a minute.
 *
 * Nothing about a booking, a slot or a place's live availability goes through here. Those are read fresh every time.
 */
type Entry = { at: number; value: Promise<unknown> };

/** Long enough to take the cost off every visitor, short enough that a switch he flips shows up while he is looking. */
export const NEAR_STATIC_TTL_MS = 60_000;

/** A ceiling on the keys, so a caller that does not keep them fixed cannot grow this without limit. */
const MAX_ENTRIES = 64;

const store = new Map<string, Entry>();

export function memoRead<T>(key: string, load: () => Promise<T>, ttlMs: number = NEAR_STATIC_TTL_MS): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && now - hit.at < ttlMs) return hit.value as Promise<T>;
  if (store.size >= MAX_ENTRIES) store.clear();
  const value = load();
  store.set(key, { at: now, value });
  // A rejected read must not be remembered: the next visitor asks again instead of reading the failure for a minute.
  void value.catch(() => {
    if (store.get(key)?.value === value) store.delete(key);
  });
  return value;
}

/** Only for tests: forget everything, so one test's read cannot answer the next one. */
export function clearMemo(): void {
  store.clear();
}
