'use client';

import { apiClient } from '../../_lib/api-client';

/**
 * The panel's reads, asked once and shared.
 *
 * Every section of the panel reads its rows when it mounts, and a section unmounts when he moves to another one,
 * so before this file moving between sections asked the API the same questions again: «المنشآت» alone is read by
 * five sections. On the free instance one question costs most of a second, and several of them queue behind each
 * other on one small CPU, which is what made the panel feel broken rather than slow.
 *
 * Three rules, and nothing else:
 *  - a read that answered `ok` is kept for FRESH_MS and handed to the next section that asks for the same path;
 *  - a read that is still in flight is joined, not repeated, so prefetching a section and then mounting it is one
 *    request, not two;
 *  - any write drops everything, and a read that was already on its way when the write happened is not kept
 *    afterwards, so a section never shows rows from before the change he just saved. A failed read is never kept:
 *    an expired session must not stay expired.
 */
export type PanelResult = { ok: boolean; status: number; data: unknown };
export type PanelCall = (path: string, method?: string, body?: unknown) => Promise<PanelResult>;

const raw = apiClient('/platform-admin');

/**
 * How long an answer stays good. Long enough to cover moving between sections, short enough that a change made on
 * another device still shows up on its own. A write clears it sooner than that.
 */
export const FRESH_MS = 15_000;

/** Enough for every section's reads with a filter or two; past it the cache starts again rather than grow. */
const KEPT_LIMIT = 60;

const kept = new Map<string, { at: number; result: PanelResult }>();
const running = new Map<string, Promise<PanelResult>>();
/** Bumped by every write, so an answer already on its way cannot be kept as if it came after that write. */
let generation = 0;

/** Drop everything kept, and refuse answers already on their way. */
export function forgetReads() {
  generation += 1;
  kept.clear();
  running.clear();
}

/**
 * `/health` is the session check, not a row: it carries the CSRF token the next write needs and the name the account
 * section shows, so it is always asked and never kept.
 */
const isRead = (method: string, path: string) => method === 'GET' && path !== '/health';

export const api: PanelCall = async (path, method = 'GET', body) => {
  if (method !== 'GET') {
    // A write changes what the next read should say, so nothing kept survives it. The login and logout are writes
    // for the same reason: they change who is asking.
    const result = await raw(path, method, body);
    forgetReads();
    return result;
  }
  if (!isRead(method, path)) return raw(path, method, body);
  const hit = kept.get(path);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.result;
  const already = running.get(path);
  if (already) return already;
  const started = generation;
  const promise = raw(path, method, body).then((result) => {
    running.delete(path);
    if (result.ok && started === generation) {
      if (kept.size >= KEPT_LIMIT) kept.clear();
      kept.set(path, { at: Date.now(), result });
    }
    return result;
  }, (error: unknown) => {
    running.delete(path);
    throw error;
  });
  running.set(path, promise);
  return promise;
};

/**
 * Start a section's reads before its component mounts, so opening the panel is one wait (the slowest read) instead
 * of two (the session check, then the read).
 */
export function prefetchReads(paths: string[]) {
  for (const path of paths) void api(path).catch(() => undefined);
}
