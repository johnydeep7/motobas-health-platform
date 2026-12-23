import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import HomePage from '../../app/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

/**
 * The quick words under the search box.
 *
 * They used to be four fixed words in the code: two anchors into the page and two searches, with nothing that said
 * which was which. The owner now chooses them in «الرئيسية» — the words, what each one does, their order, and whether
 * it shows at all — and these are the rules the page keeps while it draws them.
 */
const payload = (chips: unknown[], overrides: Record<string, unknown> = {}) => ({
  settings: {
    headlineAr: 'من البيت للعيادة على ميعاد',
    sublineAr: 'وقتك محفوظ ودورك معروف',
    searchPlaceholderAr: 'أسنان، معمل تحاليل، صيدلية',
    quickChips: chips,
    sections: [
      { key: 'slots', enabled: true, limit: 3, horizonHours: 72 },
      { key: 'openNow', enabled: true, limit: 4 },
      { key: 'stats', enabled: true, limit: 3, minBookings: 5 },
    ],
    trustLineAr: 'الأرقام محسوبة من بيانات الدليل وقت فتح الصفحة.',
    rankingNoteAr: 'المواضع المدفوعة تُعلَّم بكلمة «إعلان» أو «مميز».',
  },
  stats: { places: 3, villages: 2, phones: 3, publishedHours: 2, bookableClinics: 1, bookingsThisMonth: null, minBookings: 5, tiles: [] },
  specialities: [],
  openNow: { mode: 'NONE', publishedHours: 0, items: [] },
  slots: { mode: 'NONE', horizonHours: 72, today: false, items: [] },
  offers: [],
  faqs: [],
  ...overrides,
});

const home = (chips: unknown[], overrides: Record<string, unknown> = {}) => {
  const body = payload(chips, overrides);
  mockFetch((url) => (url.includes('/public/homepage') ? { body } : undefined));
};

/** The words as drawn, in the order they are drawn. */
const drawn = () =>
  Array.from(document.querySelectorAll('.chips .chip')).map((chip) => ({
    label: chip.textContent,
    href: chip.getAttribute('href'),
  }));

const slot = {
  branchId: 'b1',
  nameAr: 'عيادة الأسنان',
  kind: 'CLINIC',
  villageNameAr: 'مطوبس',
  serviceName: 'كشف',
  durationMinutes: 20,
  price: 100,
  currency: 'EGP',
  bookingMode: 'DIRECT',
  times: [{ slotId: 's1', serviceId: 'sv1', startsAt: new Date(Date.now() + 3_600_000).toISOString() }],
  href: '/clinic/b1',
};

describe('the quick words under the search box', () => {
  it('draws each word where its kind says, in the order he saved', async () => {
    home([
      { label: 'أسنان', kind: 'search', target: 'أسنان', enabled: true },
      { label: 'مفتوح الآن', kind: 'section', target: 'open-now', enabled: true },
    ]);
    render(await HomePage());

    expect(drawn()).toEqual([
      { label: 'أسنان', href: '/search?q=%D8%A3%D8%B3%D9%86%D8%A7%D9%86' },
      { label: 'مفتوح الآن', href: '#open-now' },
    ]);
  });

  it('leaves out a word he switched off, and keeps the ones he kept', async () => {
    home([
      { label: 'مواعيد النهاردة', kind: 'section', target: 'today-slots', enabled: true },
      { label: 'مخفي', kind: 'search', target: 'مخفي', enabled: false },
    ]);
    render(await HomePage());

    expect(screen.queryByRole('link', { name: 'مخفي' })).not.toBeInTheDocument();
    expect(drawn().map((chip) => chip.label)).toEqual(['مواعيد النهاردة']);
  });

  it('does not draw a word that jumps to a section he switched off', async () => {
    home([{ label: 'مفتوح الآن', kind: 'section', target: 'open-now', enabled: true }], {
      settings: { ...payload([]).settings, sections: [{ key: 'openNow', enabled: false, limit: 4 }] },
    });
    render(await HomePage());

    expect(screen.queryByRole('link', { name: 'مفتوح الآن' })).not.toBeInTheDocument();
    expect(drawn()).toEqual([]);
  });

  it('sends «مواعيد النهاردة» to the search page on a day with nothing free, and to the section when there is', async () => {
    home([{ label: 'مواعيد النهاردة', kind: 'section', target: 'today-slots', enabled: true }]);
    render(await HomePage());
    expect(screen.getByRole('link', { name: 'مواعيد النهاردة' })).toHaveAttribute('href', '/search');

    home([{ label: 'مواعيد النهاردة', kind: 'section', target: 'today-slots', enabled: true }], {
      slots: { mode: 'OPEN', horizonHours: 72, today: true, items: [slot] },
    });
    render(await HomePage());
    expect(screen.getAllByRole('link', { name: 'مواعيد النهاردة' }).at(-1)).toHaveAttribute('href', '#today-slots');
  });

  it('keeps the four words that were live before he could arrange them, exactly as they were', async () => {
    // The stored row from the older panel: a label and an address, with no kind. Nothing about it changes on the page.
    home([
      { label: 'مواعيد النهاردة', href: '#today-slots' },
      { label: 'مفتوح الآن', href: '#open-now' },
      { label: 'أسنان', href: '/search?q=أسنان' },
      { label: 'معامل التحاليل', href: '/search?q=معامل التحاليل' },
    ]);
    render(await HomePage());

    expect(drawn()).toEqual([
      { label: 'مواعيد النهاردة', href: '/search' },
      { label: 'مفتوح الآن', href: '#open-now' },
      { label: 'أسنان', href: '/search?q=أسنان' },
      { label: 'معامل التحاليل', href: '/search?q=معامل التحاليل' },
    ]);
  });

  it('draws nothing under the box when he hid every word', async () => {
    home([
      { label: 'أسنان', kind: 'search', target: 'أسنان', enabled: false },
      { label: 'مفتوح الآن', kind: 'section', target: 'open-now', enabled: false },
    ]);
    render(await HomePage());

    expect(drawn()).toEqual([]);
  });

  it('opens a plain link he wrote as it is', async () => {
    home([{ label: 'تواصل معنا', kind: 'link', target: '/contact', enabled: true }]);
    render(await HomePage());

    expect(drawn()).toEqual([{ label: 'تواصل معنا', href: '/contact' }]);
  });
});
