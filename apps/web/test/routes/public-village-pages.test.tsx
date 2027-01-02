import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { notFound } from 'next/navigation';
import VillagePage, { generateMetadata } from '../../app/directory/village/[name]/page';
import { mockFetch, urls } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const place = (id: string, nameAr: string, specialtyAr: string, extra: Record<string, unknown> = {}) => ({
  id,
  kind: 'PHARMACY',
  nameAr,
  specialtyAr,
  villageNameAr: 'إبيانة',
  addressText: null,
  phone: '01004419520',
  verification: 'VERIFIED' as const,
  openNow: null,
  hours: null,
  ...extra,
});

/** The API as a village page sees it: that village's places, the village list, and the owner's switches. */
function api(opts: {
  items: unknown[];
  villages?: Array<{ nameAr: string; count: number; verified: number }>;
  switches?: Record<string, boolean>;
}) {
  return mockFetch((url) => {
    if (url.includes('/directory/listings'))
      return { body: { bySpecialty: { صيدلية: opts.items }, verified: opts.items.length, unverified: 0 } };
    if (url.includes('/directory/village-pages')) return { body: { count: (opts.villages ?? []).length, items: opts.villages ?? [] } };
    if (url.includes('/directory/specialties'))
      return { body: { items: [{ key: 'pharmacy', nameAr: 'صيدلية', count: opts.items.length, kind: 'PLACE_TYPE' }] } };
    if (url.includes('/public/features')) return { body: { switches: opts.switches ?? {} } };
    return undefined;
  });
}

const villages = [
  { nameAr: 'إبيانة', count: 1, verified: 1 },
  { nameAr: 'مطوبس', count: 41, verified: 20 },
  { nameAr: 'الجزيرة الخضراء', count: 2, verified: 0 },
];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('a village page in the directory', () => {
  it('is a page of its own: the village in the heading, its places, and a way back to the directory', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const net = api({ items: [place('a', 'صيدلية النور', 'صيدلية')], villages });
    const { container } = render(await VillagePage({ params: Promise.resolve({ name: encodeURIComponent('إبيانة') }) }));

    expect(container.querySelector('h1')?.textContent).toBe('دكاترة وعيادات وصيدليات ومعامل إبيانة');
    expect(container.querySelector('[data-village-summary]')?.textContent).toContain('1 مكان');
    expect(container.querySelectorAll('[data-dir-card]')).toHaveLength(1);
    // The breadcrumb is the whole path now: home, then the directory, then this village.
    expect([...container.querySelectorAll('[data-village-breadcrumb] a')].map((a) => a.getAttribute('href'))).toEqual(['/', '/directory']);
    // Each section links to its own page for this village, so a crawler walks from a village to «صيدلية في إبيانة».
    const sections = [...container.querySelectorAll('[data-village-specialties] a')].map((a) => a.getAttribute('href'));
    expect(sections).toContain('/specialty/%D8%B5%D9%8A%D8%AF%D9%84%D9%8A%D8%A9/' + encodeURIComponent('إبيانة'));
    // The other villages are doors into the rest of the directory, never a dead end.
    const others = [...container.querySelectorAll('[data-village-others] a')].map((a) => a.getAttribute('href'));
    expect(others).toContain(`/directory/village/${encodeURIComponent('مطوبس')}`);
    expect(others).not.toContain(`/directory/village/${encodeURIComponent('إبيانة')}`);
    expect(urls(net.calls).some((u) => u.includes('village=%D8%A5%D8%A8%D9%8A%D8%A7%D9%86%D8%A9'))).toBe(true);
  });

  it('draws one closed block per speciality, keeps every place in the HTML, and opens the biggest one', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const places = [
      ...Array.from({ length: 7 }, (_, i) => place(`a${i}`, `عيادة أسنان ${i}`, 'أسنان')),
      ...Array.from({ length: 2 }, (_, i) => place(`b${i}`, `صيدلية ${i}`, 'صيدلية')),
    ];
    api({ items: places, villages });
    const { container } = render(await VillagePage({ params: Promise.resolve({ name: encodeURIComponent('إبيانة') }) }));

    const blocks = [...container.querySelectorAll('details[data-village-block]')];
    expect(blocks).toHaveLength(2);
    // Every place is in the HTML whether its block is open or not: the page is indexed, and the limits are CSS.
    expect(container.querySelectorAll('[data-dir-card]')).toHaveLength(9);
    // The block with the most places starts open, so the page is never a set of headings with nothing under them.
    const open = blocks.filter((b) => b.hasAttribute('open'));
    expect(open).toHaveLength(1);
    expect(open[0].getAttribute('data-village-block')).toBe('أسنان');
    // «شوف الكل» only exists where there is something left to show, and it is a label for a checkbox, not a script.
    const more = container.querySelectorAll('.village-block__more');
    expect(more).toHaveLength(1);
    expect(more[0].getAttribute('for')).toBe(container.querySelector('.village-block__toggle')?.getAttribute('id'));
  });

  it('carries its own title, description and canonical address for search', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    api({ items: [place('a', 'صيدلية النور', 'صيدلية')], villages });
    const meta = await generateMetadata({ params: Promise.resolve({ name: encodeURIComponent('إبيانة') }) });
    expect(meta.title).toContain('إبيانة');
    expect(meta.description).toContain('1 مكان طبي في إبيانة');
    expect(meta.alternates?.canonical).toContain(`/directory/village/${encodeURIComponent('إبيانة')}`);
    expect(meta.robots).toEqual({ index: true, follow: true });
  });

  it('is not indexed while the public directory is off, and does not exist for a village with nothing in it', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'false');
    api({ items: [place('a', 'صيدلية النور', 'صيدلية')], villages });
    const meta = await generateMetadata({ params: Promise.resolve({ name: encodeURIComponent('إبيانة') }) });
    expect(meta.robots).toEqual({ index: false, follow: true });
    // With the directory off the page is not a page: it answers the 404 the rest of the site uses.
    vi.mocked(notFound).mockClear();
    await VillagePage({ params: Promise.resolve({ name: encodeURIComponent('إبيانة') }) });
    expect(notFound).toHaveBeenCalled();

    // And a village with nothing in it is a 404 too, not an empty page a crawler would index.
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    api({ items: [], villages });
    const empty = await generateMetadata({ params: Promise.resolve({ name: encodeURIComponent('قرية فاضية') }) });
    expect(empty.robots).toEqual({ index: false, follow: true });
    vi.mocked(notFound).mockClear();
    await VillagePage({ params: Promise.resolve({ name: encodeURIComponent('قرية فاضية') }) });
    expect(notFound).toHaveBeenCalled();
  });
});
