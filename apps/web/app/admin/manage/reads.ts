'use client';

import { apiClient } from '../../_lib/api-client';
import { revalidateSiteSettings } from '../../_actions/revalidate-site';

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

/**
 * Keep an answer under the path it answers. A write bumps the generation, so an answer that was already on its way
 * when it happened is dropped rather than kept as if it came after.
 */
function keep(path: string, result: PanelResult, started: number) {
  if (started !== generation) return;
  if (kept.size >= KEPT_LIMIT) kept.clear();
  kept.set(path, { at: Date.now(), result });
}

/** A dead session must not look like an empty panel: the first 401 sends the panel back to the login screen. */
let lost: () => void = () => undefined;

/** Registered by the panel, which knows what to show when the session behind it has expired. */
export function onSessionLost(handler: () => void) {
  lost = handler;
}

export const api: PanelCall = async (path, method = 'GET', body) => {
  if (method !== 'GET') {
    // A write changes what the next read should say, so nothing kept survives it. The login and logout are writes
    // for the same reason: they change who is asking.
    const result = await raw(path, method, body);
    forgetReads();
    // The same rule for the public site: a write here is the owner changing something a visitor sees, so the pages drop
    // their copy at once instead of a minute later. Best effort - a failed revalidation must never fail his save.
    if (result.ok) await revalidateSiteSettings().catch(() => undefined);
    return result;
  }
  if (!isRead(method, path)) {
    const result = await raw(path, method, body);
    if (result.status === 401) lost();
    return result;
  }
  const hit = kept.get(path);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.result;
  const already = running.get(path);
  if (already) return already;
  const started = generation;
  const promise = raw(path, method, body).then(
    (result) => {
      running.delete(path);
      if (result.ok) keep(path, result, started);
      else if (result.status === 401) lost();
      return result;
    },
    (error: unknown) => {
      running.delete(path);
      throw error;
    },
  );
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

/** Which block of the opening answer belongs under which path, per page. */
const OPENING_BLOCKS = {
  manage: {
    organizations: '/manage/organizations',
    places: '/manage/places',
    medicalServices: '/manage/medical-services',
    doctors: '/manage/doctors',
  },
  review: { dashboard: '/dashboard', queues: '/review-queues', branches: '/branches' },
} as const;

/** The shape of `GET /platform-admin/opening`, which the API composes out of the answers its other endpoints give. */
export type PanelOpening = {
  health?: { authenticated?: boolean; admin?: { id: string; email: string; displayName: string }; csrfToken?: string | null };
  alerts?: { security?: unknown; inbox?: unknown };
  manage?: Record<string, unknown>;
  review?: Record<string, unknown>;
};

/**
 * The panel's opening state: one request carrying the session, the two banners, and the rows the page opens on.
 *
 * On the free instance seven requests cost most of a second more than one that carries the same answers, so this is
 * the whole of the opening. Each block is put into the cache under the path the section would have asked for, which
 * is what lets the section mount unchanged and find its rows already there. Anything the answer does not carry is
 * still read by the section that needs it, exactly as before, and a failed opening keeps nothing so the pages can
 * fall back to the session check and the per-section reads.
 */
export async function openPanel(view: 'manage' | 'review') {
  const started = generation;
  const result = await raw(`/opening?view=${view}`);
  if (!result.ok) return { ok: false, status: result.status, data: null };
  const body = result.data as PanelOpening;
  for (const [block, path] of Object.entries(OPENING_BLOCKS[view])) {
    const value = body[view]?.[block];
    if (value !== undefined) keep(path, { ok: true, status: 200, data: value }, started);
  }
  if (body.alerts?.security !== undefined) keep('/security/status', { ok: true, status: 200, data: body.alerts.security }, started);
  if (body.alerts?.inbox !== undefined) keep('/manage/inbox/unread', { ok: true, status: 200, data: body.alerts.inbox }, started);
  return { ok: true, status: result.status, data: body };
}
