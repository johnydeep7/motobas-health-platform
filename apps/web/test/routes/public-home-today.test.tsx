import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import HomePage from '../../app/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

/**
 * «مفتوح الآن» and «عروض سارية»: the two sections whose content is real data and whose empty states matter.
 *
 * The open-now card carries a closing time the place published, never an appointment time: the platform only knows
 * those for the few places that take online bookings. An offer card carries a price line only when both prices exist,
 * because a price is a promise.
 */
const base = {
  settings: {
    headlineAr: 'وقتك محفوظ ودورك معروف',
    sublineAr: 'دليل مطوبس الطبي.',
    searchPlaceholderAr: 'أسنان، معمل تحاليل، صيدلية',
    quickChips: [],
    sections: [
      { key: 'openNow', enabled: true, limit: 4, minCards: 1, laterHours: 6 },
      { key: 'offers', enabled: true, limit: 3 },
      { key: 'faq', enabled: true, limit: 5 },
    ],
    trustLineAr: 'الأرقام محسوبة من بيانات الدليل.',
    rankingNoteAr: 'المواضع المدفوعة تُعلَّم بكلمة «إعلان» أو «مميز».',
  },
  stats: {
    places: 119,
    villages: 26,
    phones: 60,
    publishedHours: 26,
    bookableClinics: 0,
    bookingsThisMonth: null,
    minBookings: 5,
    tiles: [],
  },
  specialities: [],
  openNow: { mode: 'NONE', publishedHours: 26, items: [] },
  slots: { mode: 'NONE', horizonHours: 72, today: false, items: [] },
  offers: [],
  faqs: [{ q: 'هل يلزم حساب للحجز؟', a: 'لا.' }],
};

const card = {
  id: 'p1',
  nameAr: 'مركز النور',
  specialtyAr: 'أسنان',
  villageNameAr: 'مطوبس',
  kind: 'CLINIC',
  phone: '01004419520',
  clock: '10:00 م',
};

const home = (body: unknown) => mockFetch((url) => (url.includes('/public/homepage') ? { body } : undefined));

describe('the open-now section', () => {
  it('says what is open and when it closes, never when an appointment is free', async () => {
    home({ ...base, openNow: { mode: 'OPEN', publishedHours: 26, items: [card] } });
    render(await HomePage());

    expect(screen.getByRole('heading', { level: 2, name: 'مفتوح الآن' })).toBeInTheDocument();
    expect(screen.getByText('يقفل 10:00 م')).toBeInTheDocument();
    expect(screen.getByText(/٢٦ مكانًا في الدليل مواعيد عملها منشورة/)).toBeInTheDocument();
    // The promise the owner rejected: a named time a clinic is supposedly free.
    expect(screen.queryByText(/أقرب موعد/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '0100 441 9520' })).toHaveAttribute('href', 'tel:+201004419520');
  });

  it('turns into «تفتح لاحقًا اليوم» when nothing is open right now', async () => {
    home({ ...base, openNow: { mode: 'LATER', publishedHours: 26, items: [card] } });
    render(await HomePage());

    expect(screen.getByRole('heading', { level: 2, name: 'تفتح لاحقًا اليوم' })).toBeInTheDocument();
    expect(screen.getByText('يفتح 10:00 م')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'مفتوح الآن' })).not.toBeInTheDocument();
  });

  it('leaves no empty box behind when there is nothing to show', async () => {
    home({ ...base, openNow: { mode: 'NONE', publishedHours: 0, items: [] } });
    render(await HomePage());

    expect(screen.queryByRole('heading', { level: 2, name: 'مفتوح الآن' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'تفتح لاحقًا اليوم' })).not.toBeInTheDocument();
    expect(screen.queryByText(/لا توجد منشآت/)).not.toBeInTheDocument();
  });
});

describe('the offers section', () => {
  const offer = {
    id: 'o1',
    titleAr: 'تنظيف أسنان',
    details: 'جلسة كاملة',
    placeName: 'عيادة النور',
    kind: 'CLINIC',
    villageNameAr: 'مطوبس',
    priceBefore: 300,
    priceAfter: 200,
    endsOn: '2026-12-31',
    href: '/clinic/b1',
  };

  it('labels every paid position and shows both prices with the end date', async () => {
    home({ ...base, offers: [offer] });
    render(await HomePage());

    expect(screen.getByRole('heading', { level: 2, name: 'عروض سارية' })).toBeInTheDocument();
    expect(screen.getByText('مميز')).toBeInTheDocument();
    expect(screen.getByText('٢٠٠ جنيهًا')).toBeInTheDocument();
    expect(screen.getByText('٣٠٠ جنيهًا')).toBeInTheDocument();
    expect(screen.getByText(/ينتهي في/)).toBeInTheDocument();
  });

  it('drops the price line rather than showing half a price', async () => {
    home({ ...base, offers: [{ ...offer, priceBefore: null, priceAfter: null }] });
    render(await HomePage());

    expect(screen.getByRole('heading', { level: 2, name: 'عروض سارية' })).toBeInTheDocument();
    expect(screen.queryByText(/جنيهًا/)).not.toBeInTheDocument();
  });

  it('hides the section when no offer is running', async () => {
    home({ ...base, offers: [] });
    render(await HomePage());

    expect(screen.queryByRole('heading', { level: 2, name: 'عروض سارية' })).not.toBeInTheDocument();
  });
});

describe('the footer', () => {
  it('keeps the Android build reachable now that the page has no app section', async () => {
    home(base);
    render(await HomePage());

    expect(screen.getByRole('link', { name: 'تطبيق أندرويد' })).toBeInTheDocument();
  });

  it('carries the owner’s line about paid positions and the emergency number', async () => {
    home(base);
    render(await HomePage());

    expect(screen.getByText(/المواضع المدفوعة تُعلَّم/)).toBeInTheDocument();
    expect(screen.getByText('في الحالات الطارئة اتصل بالرقم ١٢٣.')).toBeInTheDocument();
  });
});
