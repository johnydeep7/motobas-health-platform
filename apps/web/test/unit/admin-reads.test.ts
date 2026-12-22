import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../helpers/fetch';
import { FRESH_MS, api, forgetReads, openPanel, prefetchReads } from '../../app/admin/manage/reads';

// The site's own pages keep a copy of the settings for a minute; a write from the panel drops it. Mocked here so the
// test can see the call without a Next request store.
const { revalidated } = vi.hoisted(() => ({ revalidated: vi.fn(async () => undefined) }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: () => revalidated() }));

/**
 * The panel's shared reads. Each rule here is one the panel relies on: an answer that has not changed is not asked
 * for twice, two sections opening at the same moment ask once, and nothing a write made out of date is served
 * afterwards. The free instance is what makes this matter: one read is most of a second, and the panel's sections
 * queue behind each other on one small CPU.
 */

afterEach(() => { forgetReads(); vi.useRealTimers(); });

const reads = (calls: Array<{ url: string; init?: RequestInit }>) => calls.filter((c) => (c.init?.method ?? 'GET') === 'GET');

describe('the panel reads', () => {
  it('hands the same answer to the next section instead of asking again', async () => {
    const { calls } = mockFetch(() => ({ body: { rows: [1] } }));
    const first = await api('/manage/organizations');
    const second = await api('/manage/organizations');
    expect(reads(calls)).toHaveLength(1);
    expect(second).toBe(first);
  });

  it('joins a read that is already on its way instead of repeating it', async () => {
    const { calls } = mockFetch(() => ({ body: { rows: [] } }));
    const [a, b] = await Promise.all([api('/manage/doctors'), api('/manage/doctors')]);
    expect(reads(calls)).toHaveLength(1);
    expect(a).toBe(b);
  });

  it('asks again once the answer is older than the freshness window', async () => {
    vi.useFakeTimers();
    const { calls } = mockFetch(() => ({ body: { rows: [] } }));
    await api('/manage/places');
    vi.advanceTimersByTime(FRESH_MS - 1);
    await api('/manage/places');
    expect(reads(calls)).toHaveLength(1);
    vi.advanceTimersByTime(2);
    await api('/manage/places');
    expect(reads(calls)).toHaveLength(2);
  });

  it('never keeps a failed read, so an expired session does not stay expired', async () => {
    let answer = 401;
    const { calls } = mockFetch(() => ({ status: answer, body: { message: 'no' } }));
    expect((await api('/manage/users')).ok).toBe(false);
    answer = 200;
    const after = await api('/manage/users');
    expect(after.ok).toBe(true);
    expect(reads(calls)).toHaveLength(2);
  });

  it('drops the public site\'s copy of the settings when a write lands, so the change shows at once', async () => {
    mockFetch(() => ({ body: {} }));
    revalidated.mockClear();
    await api('/manage/features/FEATURED_PLACEMENT', 'PATCH', { enabled: true });
    expect(revalidated).toHaveBeenCalledTimes(1);
    // A read is not a change: it must not throw the public pages away.
    await api('/manage/organizations');
    expect(revalidated).toHaveBeenCalledTimes(1);
  });

  it('drops what it kept as soon as anything is written', async () => {
    const { calls } = mockFetch(() => ({ body: { rows: [] } }));
    await api('/manage/organizations');
    await api('/manage/organizations', 'POST', { name: 'عيادة' });
    await api('/manage/organizations');
    expect(reads(calls)).toHaveLength(2);
  });

  it('does not keep an answer that was already on its way when a write happened', async () => {
    // A read started before the write answers after it. Keeping that answer would show the section rows from before
    // the change he just saved: the plausible-but-wrong screen this cache exists to avoid.
    let release: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const fn = vi.fn(async (input: unknown, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') await gate;
      return { ok: true, status: 200, json: async () => ({ rows: [] }) } as unknown as Response;
    });
    vi.stubGlobal('fetch', fn);

    const slow = api('/manage/organizations');
    await api('/manage/organizations', 'PATCH', { id: '1' });
    release!();
    const stale = await slow;
    const next = await api('/manage/organizations');

    expect(next).not.toBe(stale);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('always asks the session check, because it carries the token the next write needs', async () => {
    const { calls } = mockFetch(() => ({ body: { csrfToken: 't' } }));
    await api('/health');
    await api('/health');
    expect(reads(calls)).toHaveLength(2);
  });

  it('does not let the session check drop what a section already read', async () => {
    // /health answers the same moment the section's reads do, and the section then mounts and asks for them again.
    // When the session check cleared the cache, that second ask went to the network: every open fetched six rows
    // twice. Only a write may clear it.
    const { calls } = mockFetch(() => ({ body: {} }));
    await api('/manage/organizations');
    await api('/health');
    await api('/manage/organizations');
    expect(reads(calls).filter((c) => c.url.endsWith('/manage/organizations'))).toHaveLength(1);
  });

  it('starts a section its reads before it mounts, once each', async () => {
    const { calls } = mockFetch(() => ({ body: {} }));
    prefetchReads(['/manage/organizations', '/manage/places', '/manage/places']);
    await api('/manage/organizations');
    await api('/manage/places');
    expect(reads(calls)).toHaveLength(2);
  });
});

describe('the opening answer', () => {
  it('puts every block under the path its section would have asked for, so nothing asks twice', async () => {
    const { calls } = mockFetch((url) => (url.includes('/platform-admin/opening')
      ? { body: { health: { csrfToken: 't' }, alerts: { security: { tripped: [] }, inbox: { new: 0 } }, manage: { organizations: [{ id: 'o1' }], places: [], medicalServices: [], doctors: [] } } }
      : { body: [] }));
    const opened = await openPanel('manage');
    expect(opened.ok).toBe(true);
    expect(opened.data?.health?.csrfToken).toBe('t');

    const orgs = await api('/manage/organizations');
    expect(orgs.data).toEqual([{ id: 'o1' }]);
    await api('/manage/places');
    await api('/manage/medical-services');
    await api('/manage/doctors');
    await api('/security/status');
    await api('/manage/inbox/unread');

    expect(reads(calls)).toHaveLength(1);
  });

  it('carries the review page its own rows, and nothing from the control panel', async () => {
    const { calls } = mockFetch(() => ({ body: { health: { csrfToken: 't' }, alerts: {}, review: { dashboard: { organizationsPending: 2 }, queues: { organizations: [], doctors: [] }, branches: { branches: [] } } } }));
    await openPanel('review');
    expect((await api('/dashboard')).data).toEqual({ organizationsPending: 2 });
    await api('/review-queues');
    await api('/branches');
    expect(reads(calls)).toHaveLength(1);
    expect(calls[0].url).toContain('/opening?view=review');
  });

  it('keeps nothing when the opening answer is refused, so the panel can fall back', async () => {
    const { calls } = mockFetch(() => ({ status: 401, body: {} }));
    const opened = await openPanel('manage');
    expect(opened.ok).toBe(false);
    expect(opened.data).toBe(null);
    await api('/manage/organizations');
    expect(reads(calls)).toHaveLength(2);
  });
});
