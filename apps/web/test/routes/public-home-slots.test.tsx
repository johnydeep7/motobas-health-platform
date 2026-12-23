import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import HomePage from '../../app/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

/**
 * «مواعيد متاحة النهاردة»: the one section that turns the page from a directory into a booking.
 *
 * Its two states are the point of the design. When a clinic has a free appointment the card carries the time itself,
 * as a link that opens the booking form on that exact slot. When the soonest appointment is not today the heading says
 * «أقرب مواعيد متاحة» instead of claiming today, and when there is nothing the section is not drawn at all. No state
 * shows a zero or an empty box.
 */
const card = {
  branchId: 'b1',
  nameAr: 'عيادة درغام لطب الأسنان',
  kind: 'CLINIC',
  villageNameAr: 'السعادة',
  serviceName: 'كشف أسنان',
  durationMinutes: 20,
  price: null,
  currency: 'EGP',
  bookingMode: 'REQUEST' as const,
  times: [
    { slotId: 's1', serviceId: 'sv1', startsAt: '2026-12-14T08:00:00.000Z' },
    { slotId: 's2', serviceId: 'sv1', startsAt: '2026-12-14T08:20:00.000Z' },
  ],
  href: '/clinic/b1',
};

const base = {
  settings: {
    headlineAr: 'وقتك محفوظ ودورك معروف',
    sublineAr: 'دليل مطوبس الطبي.',
    searchPlaceholderAr: 'أسنان، معمل تحاليل، صيدلية',
    quickChips: [],
    sections: [{ key: 'slots', enabled: true, limit: 3, horizonHours: 72 }],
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
  openNow: { mode: 'NONE', publishedHours: 0, items: [] },
  slots: { mode: 'NONE', horizonHours: 72, today: false, items: [] },
  offers: [],
  faqs: [{ q: 'هل يلزم حساب للحجز؟', a: 'لا.' }],
};

const home = (body: unknown) => mockFetch((url) => (url.includes('/public/homepage') ? { body } : undefined));

// A fixed clock, so «النهاردة» and «بكرة» are decided by the dates in the test rather than by the hour the suite runs.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T06:00:00.000Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the appointments section', () => {
  it('shows a real time as a link that opens the booking form on that exact slot', async () => {
    // The chip label comes from the instant it carries, in Cairo time: 08:00Z is 10:00 in December.
    home({ ...base, slots: { mode: 'OPEN', horizonHours: 72, today: true, items: [card] } });
    render(await HomePage());

    expect(screen.getByRole('heading', { level: 2, name: 'مواعيد متاحة النهاردة' })).toBeInTheDocument();
    const chip = screen.getByRole('link', { name: '١٠:٠٠ ص' });
    const href = chip.getAttribute('href') ?? '';
    expect(href).toContain('/book?');
    expect(href).toContain('service=sv1');
    expect(href).toContain('slot=s1');
    expect(href).toContain('date=2026-12-14');
    // The card says what will happen to the request, because a patient waiting for a call needs to know it is a request.
    expect(screen.getByText('الحجز يتبعت للعيادة وتؤكده')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'كل مواعيد العيادة' })).toHaveAttribute('href', '/clinic/b1');
  });

  it('never prints a price it does not have', async () => {
    home({ ...base, slots: { mode: 'OPEN', horizonHours: 72, today: true, items: [card] } });
    render(await HomePage());
    expect(screen.queryByText(/جنيهًا/)).not.toBeInTheDocument();
  });

  it('says «أقرب مواعيد متاحة» when the soonest one is not today, and names the day', async () => {
    vi.setSystemTime(new Date('2026-12-14T20:00:00.000Z'));
    const tomorrow = { ...card, times: [{ slotId: 's9', serviceId: 'sv1', startsAt: '2026-12-15T08:00:00.000Z' }] };
    home({ ...base, slots: { mode: 'OPEN', horizonHours: 72, today: false, items: [tomorrow] } });
    render(await HomePage());

    expect(screen.getByRole('heading', { level: 2, name: 'أقرب مواعيد متاحة' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'مواعيد متاحة النهاردة' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'بكرة ١٠:٠٠ ص' })).toBeInTheDocument();
    expect(screen.getByText(/مفيش مواعيد فاضية النهاردة/)).toBeInTheDocument();
  });

  it('leaves no empty box when nothing is free', async () => {
    home(base);
    render(await HomePage());

    expect(screen.queryByRole('heading', { level: 2, name: 'مواعيد متاحة النهاردة' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'أقرب مواعيد متاحة' })).not.toBeInTheDocument();
  });

  it('drops the section entirely when the owner switched it off', async () => {
    home({
      ...base,
      settings: { ...base.settings, sections: [{ key: 'slots', enabled: false, limit: 3 }] },
      slots: { mode: 'OPEN', horizonHours: 72, today: true, items: [card] },
    });
    render(await HomePage());

    expect(screen.queryByRole('heading', { level: 2, name: 'مواعيد متاحة النهاردة' })).not.toBeInTheDocument();
  });
});

describe('the quick words above the sections', () => {
  const withChips = {
    ...base.settings,
    quickChips: [
      { label: 'مواعيد النهاردة', href: '#today-slots' },
      { label: 'مفتوح الآن', href: '#open-now' },
    ],
  };

  it('points «مواعيد النهاردة» at the section when the section is on the page', async () => {
    home({ ...base, settings: withChips, slots: { mode: 'OPEN', horizonHours: 72, today: true, items: [card] } });
    render(await HomePage());

    expect(screen.getByRole('link', { name: 'مواعيد النهاردة' })).toHaveAttribute('href', '#today-slots');
  });

  it('sends the same word to search on a day with nothing free, instead of scrolling nowhere', async () => {
    home({ ...base, settings: withChips });
    render(await HomePage());

    // The section is not drawn on this day, so an anchor would land nowhere and the chip would read as broken.
    expect(screen.queryByRole('heading', { level: 2, name: 'مواعيد متاحة النهاردة' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'مواعيد النهاردة' })).toHaveAttribute('href', '/search');
    // Every other quick word keeps the destination the owner set.
    expect(screen.getByRole('link', { name: 'مفتوح الآن' })).toHaveAttribute('href', '#open-now');
  });

  it('sends it to search when the owner switched the section off', async () => {
    home({
      ...base,
      settings: { ...withChips, sections: [{ key: 'slots', enabled: false, limit: 3 }] },
      slots: { mode: 'OPEN', horizonHours: 72, today: true, items: [card] },
    });
    render(await HomePage());

    expect(screen.getByRole('link', { name: 'مواعيد النهاردة' })).toHaveAttribute('href', '/search');
  });
});

describe('a place name that mixes Arabic and Latin', () => {
  it('is drawn in the page direction, so the name reads Arabic-first and its brackets stay put', async () => {
    const mixed = { ...card, nameAr: 'عيادة د. درغام (Dorgham Dental Clinic)' };
    home({ ...base, slots: { mode: 'OPEN', horizonHours: 72, today: true, items: [mixed] } });
    render(await HomePage());

    // The owner's data is untouched: the name is drawn as written, in the page's own direction. A name that chose its own
    // direction put a Latin-first name's Arabic tail at the far right, which reads backwards on an Arabic page.
    const heading = screen.getByRole('heading', { level: 3, name: 'عيادة د. درغام (Dorgham Dental Clinic)' });
    expect(heading).not.toHaveAttribute('dir');
    expect(heading.textContent).toBe('عيادة د. درغام (Dorgham Dental Clinic)');
  });
});
