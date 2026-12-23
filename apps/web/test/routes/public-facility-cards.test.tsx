import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import DirectoryPage from '../../app/directory/page';
import { mockFetch } from '../helpers/fetch';
import { clearMemo } from '../../app/_lib/ttl-cache';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const place = (id: string, nameAr: string, extra: Record<string, unknown> = {}) => ({
  id,
  kind: 'PHARMACY',
  nameAr,
  specialtyAr: 'صيدلية',
  villageNameAr: 'مطوبس',
  addressText: null,
  phone: '01004419520',
  verification: 'VERIFIED' as const,
  openNow: null,
  hours: null,
  ...extra,
});

const ad = {
  id: 'ad-1',
  placement: 'SEARCH_TOP',
  titleAr: 'إعلان صيدلية',
  linkUrl: 'https://example.test/x',
  imageUrl: '/public/ads/ad-1/image?v=1',
  width: 1200,
  height: 300,
  smallUrl: null,
  smallWidth: null,
  smallHeight: null,
};

/** The API as this page sees it: the listings, the switches, and the ad space. */
function api(opts: { items: unknown[]; switches?: Record<string, boolean>; ads?: unknown[] }) {
  return mockFetch((url) => {
    if (url.includes('/directory/listings'))
      return { body: { bySpecialty: { صيدلية: opts.items }, verified: opts.items.length, unverified: 0 } };
    if (url.includes('/public/features')) return { body: { switches: opts.switches ?? {} } };
    if (url.includes('/public/ads')) return { body: { items: opts.ads ?? [] } };
    return undefined;
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the directory with the owner's switches", () => {
  it('is exactly the page it always was while every switch is off', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    api({ items: [place('a', 'صيدلية النور', { photoThumbUrl: '/photo', isFeatured: true })] });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    // The plain card, with no photo frame, no «إعلان» and no ad space above the results.
    expect(container.querySelectorAll('[data-dir-card]')).toHaveLength(1);
    expect(container.querySelector('.facility-card')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.ad-space')).toBeNull();
    expect(container.textContent).not.toContain('إعلان');
  });

  it('draws the big card, the photo and the «إعلان» mark once the switches are on', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    api({
      items: [
        place('a', 'صيدلية النور', {
          photoThumbUrl: '/photo-thumb',
          photoUrl: '/photo',
          isFeatured: true,
          nextSlotAt: '2030-01-01T09:00:00.000Z',
          bookingServiceId: 'svc-1',
          bookingMode: 'DIRECT',
        }),
      ],
      switches: { FACILITY_CARD: true, FACILITY_CARD_PHOTO: true, FEATURED_PLACEMENT: true },
    });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    expect(container.querySelectorAll('.facility-card')).toHaveLength(1);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/api/v1/photo-thumb');
    expect(container.textContent).toContain('إعلان');
    expect(container.querySelector('a[href="/book?service=svc-1&mode=DIRECT"]')).not.toBeNull();
    // The in-browser filters still find the card: it keeps the same hooks the plain card has.
    expect(container.querySelector('[data-dir-card][data-search]')).not.toBeNull();
  });

  it('keeps the card but drops the picture when only the photo switch is off', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    api({
      items: [place('a', 'صيدلية النور', { photoThumbUrl: '/photo-thumb' })],
      switches: { FACILITY_CARD: true, FACILITY_CARD_PHOTO: false },
    });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));
    expect(container.querySelectorAll('.facility-card')).toHaveLength(1);
    expect(container.querySelector('img')).toBeNull();
  });

  it('shows the ad above the results only when its switch is on and an ad is running', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    api({ items: [place('a', 'صيدلية النور')], switches: { ADS_SEARCH_TOP: true }, ads: [ad] });
    const { container, unmount } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));
    expect(container.querySelector('.ad-space')).not.toBeNull();
    expect(container.textContent).toContain('إعلان');
    unmount();

    // Switch on but nothing running today: the space stays empty rather than showing a placeholder. The ad the first
    // render saw is kept for a minute, so this second minute starts empty.
    clearMemo();
    api({ items: [place('a', 'صيدلية النور')], switches: { ADS_SEARCH_TOP: true }, ads: [] });
    const second = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));
    expect(second.container.querySelector('.ad-space')).toBeNull();
  });

  it('keeps the order the API sent, so a pinned place stays where the server put it', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    // The API orders the results (the pinning lives there, tested against a real database). This page must not
    // reshuffle them: what the server decided is what the visitor sees.
    api({
      items: [place('b', 'صيدلية ب', { isFeatured: true }), place('a', 'صيدلية أ'), place('c', 'صيدلية ج')],
      switches: { FACILITY_CARD: true, FEATURED_PLACEMENT: true },
    });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));
    const order = Array.from(container.querySelectorAll<HTMLElement>('[data-dir-card]')).map((el) => el.dataset.dirId);
    expect(order).toEqual(['b', 'a', 'c']);
  });
});
