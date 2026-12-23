import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import HomePage from '../../app/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

/**
 * «المتميزين»: the strip he asked for between the managed blocks and the categories.
 *
 * A place is in it only because he marked it, it carries «مميز» on its face, and the order is his. Nothing here decides
 * who is featured, and nothing prints the label on a place he never marked.
 */
const featured = [
  { id: 'f1', nameAr: 'عيادة النور', kind: 'CLINIC', specialtyAr: 'أسنان', villageNameAr: 'مطوبس', href: '/clinic/o1', labelAr: 'مميز' },
  {
    id: 'f2',
    nameAr: 'معمل الحياة',
    kind: 'LAB',
    specialtyAr: 'معامل التحاليل',
    villageNameAr: 'السعادة',
    href: '/place/f2',
    labelAr: 'مميز',
  },
];

const base = {
  settings: {
    greetingAr: 'كن حامدا فقد سمع الله لمن حمده',
    headlineAr: 'من البيت للعيادة على ميعاد',
    sublineAr: 'وقتك محفوظ ودورك معروف',
    searchPlaceholderAr: 'أسنان',
    quickChips: [],
    sections: [{ key: 'featured', enabled: true, limit: 6 }],
    trustLineAr: 'الأرقام محسوبة من بيانات الدليل.',
    rankingNoteAr: 'المواضع المدفوعة تُعلَّم بكلمة «إعلان» أو «مميز».',
  },
  stats: {
    places: 119,
    villages: 26,
    phones: 60,
    publishedHours: 25,
    bookableClinics: 1,
    bookingsThisMonth: null,
    minBookings: 5,
    tiles: [],
  },
  specialities: [],
  featured,
  blocks: { highlights: [], testimonials: [] },
  openNow: { mode: 'NONE', publishedHours: 0, items: [] },
  slots: { mode: 'NONE', horizonHours: 72, today: false, items: [] },
  offers: [],
  faqs: [{ q: 'هل يلزم حساب للحجز؟', a: 'لا.' }],
};

const home = (body: unknown) => mockFetch((url) => (url.includes('/public/homepage') ? { body } : undefined));

describe('the featured strip', () => {
  it('draws the places he marked, in his order, each carrying «مميز»', async () => {
    home(base);
    const { container } = render(await HomePage());

    expect(screen.getByRole('heading', { level: 2, name: 'المتميزين' })).toBeInTheDocument();
    const cards = [...container.querySelectorAll('[data-featured]')];
    expect(cards.map((c) => c.getAttribute('data-featured'))).toEqual(['f1', 'f2']);
    for (const card of cards) expect(card.textContent).toContain('مميز');
    expect(container.querySelector('[data-featured="f1"]')?.getAttribute('href')).toBe('/clinic/o1');
    // The words that place it: its speciality and its village, so two places with the same name are still told apart.
    expect(container.querySelector('[data-featured="f2"]')?.textContent).toContain('معامل التحاليل');
  });

  it('draws nothing at all when he has marked nobody', async () => {
    home({ ...base, featured: [] });
    render(await HomePage());
    expect(screen.queryByRole('heading', { level: 2, name: 'المتميزين' })).not.toBeInTheDocument();
  });

  it('drops the strip when he switches the section off', async () => {
    home({ ...base, settings: { ...base.settings, sections: [{ key: 'featured', enabled: false, limit: 6 }] } });
    render(await HomePage());
    expect(screen.queryByRole('heading', { level: 2, name: 'المتميزين' })).not.toBeInTheDocument();
  });
});
