import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import HomePage from '../../app/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

/**
 * The banner under the quick words.
 *
 * He asked for a ready-made picture in that space: an image he uploads in «الرئيسية», a link it opens, and optional
 * dates. It is the same ad mechanism the rest of the site uses, in its own space with its own switch, so with the
 * switch off — which is how it ships — the home page is exactly what it was.
 */
const ad = {
  id: 'ad-1',
  placement: 'HOME_CHIPS_BANNER',
  titleAr: 'بانر العروض',
  linkUrl: 'https://example.test/offer',
  imageUrl: '/public/ads/ad-1/image?v=1',
  width: 1200,
  height: 300,
  smallUrl: '/public/ads/ad-1/image?v=1&size=small',
  smallWidth: 640,
  smallHeight: 160,
};

const payload = () => ({
  settings: {
    headlineAr: 'من البيت للعيادة على ميعاد',
    sublineAr: 'وقتك محفوظ ودورك معروف',
    searchPlaceholderAr: 'أسنان',
    quickChips: [{ label: 'مفتوح الآن', kind: 'section', target: 'open-now', enabled: true }],
    sections: [{ key: 'specialties', enabled: true, limit: 12 }],
    trustLineAr: 'الأرقام محسوبة.',
    rankingNoteAr: 'المواضع المدفوعة متعلَّمة.',
  },
  stats: { places: 3, villages: 2, phones: 3, publishedHours: 2, bookableClinics: 1, bookingsThisMonth: null, minBookings: 5, tiles: [] },
  specialities: [{ key: 'dental', nameAr: 'أسنان', count: 3, href: '/directory?group=dental' }],
  openNow: { mode: 'NONE', publishedHours: 0, items: [] },
  slots: { mode: 'NONE', horizonHours: 72, today: false, items: [] },
  offers: [],
  faqs: [],
});

const home = (switches: Record<string, boolean>) => {
  const calls: string[] = [];
  mockFetch((url) => {
    calls.push(url);
    if (url.includes('/public/homepage')) return { body: payload() };
    if (url.includes('/public/features')) return { body: { switches } };
    if (url.includes('/public/ads?placement=HOME_CHIPS_BANNER')) return { body: { items: [ad] } };
    return undefined;
  });
  return calls;
};

describe('the banner under the quick words', () => {
  it('draws the picture he uploaded, marked as an ad, opening his link', async () => {
    home({ ADS_HOME_CHIPS_BANNER: true });
    render(await HomePage());

    const link = screen.getByRole('link', { name: /بانر العروض/ });
    expect(link).toHaveAttribute('href', 'https://example.test/offer');
    expect(link).toHaveAttribute('rel', expect.stringContaining('sponsored'));
    expect(screen.getByRole('img', { name: 'بانر العروض' })).toBeInTheDocument();
  });

  it('sits under the words, not above them', async () => {
    home({ ADS_HOME_CHIPS_BANNER: true });
    render(await HomePage());

    const chip = screen.getByRole('link', { name: 'مفتوح الآن' });
    const banner = screen.getByRole('complementary', { name: 'إعلان' });
    expect(chip.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('is not on the page while its switch is off, and costs no request', async () => {
    const calls = home({ ADS_HOME_CHIPS_BANNER: false });
    render(await HomePage());

    expect(screen.queryByRole('complementary', { name: 'إعلان' })).not.toBeInTheDocument();
    expect(calls.some((url) => url.includes('HOME_CHIPS_BANNER'))).toBe(false);
  });
});
