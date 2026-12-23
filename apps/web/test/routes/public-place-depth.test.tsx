import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import DirectoryPage from '../../app/directory/page';
import PlacePage from '../../app/directory/place/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

/** The place page is a server component now: it takes the id that the old links carried as a query parameter. */
const placePage = (id?: string) => PlacePage({ searchParams: Promise.resolve(id ? { id } : {}) });

const verified = {
  id: 'l1',
  kind: 'CLINIC',
  nameAr: 'عيادة النور',
  specialtyAr: 'باطنة',
  villageNameAr: 'مطوبس',
  addressText: 'شارع الجمهورية',
  phone: '01004419520',
  verification: 'VERIFIED' as const,
  latitude: 31.2456,
  longitude: 30.5234,
  hours: {
    note: 'المواعيد في رمضان بتتغير.',
    checkedAt: '2026-12-01',
    days: [
      { weekday: 0, closed: false, windows: [{ opensAt: '10:00', closesAt: '14:00' }] },
      { weekday: 1, closed: true, windows: [] },
      { weekday: 2, closed: false, windows: [{ opensAt: '08:00', closesAt: '01:00', endsNextDay: true }] },
    ],
  },
};
const unverified = {
  id: 'l2',
  kind: 'PHARMACY',
  nameAr: 'صيدلية الشفا',
  specialtyAr: 'صيدلية',
  villageNameAr: 'مطوبس',
  addressText: null,
  phone: null,
  verification: 'UNVERIFIED' as const,
  latitude: null,
  longitude: null,
  hours: null,
};

describe('directory page: counts and filters', () => {
  it('says how many places are confirmed and how many are still being checked', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch(() => ({ body: { bySpecialty: { باطنة: [verified], صيدلية: [unverified] }, verified: 1, unverified: 1 } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({}) });
    render(page);

    expect(screen.getByText('2 مكانًا في مطوبس وقُراها · منها 1 موثَّقًا و1 قيد التوثيق')).toBeInTheDocument();
    expect(screen.getByText('قيد التوثيق')).toBeInTheDocument();
    expect(screen.getByText('بيانات من مصدر عام، اتصل وأكد قبل ما تروح.')).toBeInTheDocument();
    expect(screen.getByText('لا يوجد رقم هاتف منشور')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'الخريطة' })[0]).toHaveAttribute('href', expect.stringContaining('google.com/maps/search'));
  });

  it('filters the cards from the search box without asking the server again', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const api = mockFetch(() => ({ body: { bySpecialty: { باطنة: [verified], صيدلية: [unverified] }, verified: 1, unverified: 1 } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({}) });
    render(page);
    const before = api.calls.length;

    fireEvent.change(screen.getByLabelText('ابحث في الأماكن'), { target: { value: 'الشفا' } });

    expect(screen.getByText('يظهر ١ من ٢ مكانًا')).toBeInTheDocument();
    // The page draws the places that match and nothing else: the one that does not match is not on the page at all.
    const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-dir-card]'));
    expect(cards.map((c) => c.dataset.dirId)).toEqual(['l2']);
    expect(document.querySelector('[data-dir-empty]')?.hasAttribute('hidden')).toBe(true);
    expect(api.calls.length).toBe(before);

    fireEvent.change(screen.getByLabelText('ابحث في الأماكن'), { target: { value: 'مفيش حاجة كده' } });
    expect(screen.getByText('يظهر ٠ من ٢ مكانًا')).toBeInTheDocument();
    expect(document.querySelector('[data-dir-empty]')?.hasAttribute('hidden')).toBe(false);
  });

  it('prints the count the list itself holds, even when the response says something else', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    // A response whose own totals disagree with the places it carries: the page must follow the list it draws,
    // never print «62 مكان» above two places, and never claim nobody is confirmed beside a confirmed one.
    mockFetch(() => ({ body: { count: 62, verified: 0, unverified: 62, bySpecialty: { باطنة: [verified], صيدلية: [unverified] } } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({}) });
    render(page);

    expect(screen.getByText(/2 مكانًا في مطوبس وقُراها · منها 1 موثَّقًا و1 قيد التوثيق/)).toBeInTheDocument();
    expect(screen.queryByText(/62 مكانًا/)).not.toBeInTheDocument();
  });

  it('offers one way out of the empty state and takes it', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch(() => ({ body: { bySpecialty: { باطنة: [verified], صيدلية: [unverified] }, verified: 1, unverified: 1 } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({}) });
    render(page);

    fireEvent.change(screen.getByLabelText('ابحث في الأماكن'), { target: { value: 'مفيش حاجة كده' } });
    const empty = document.querySelector('[data-dir-empty]');
    expect(empty?.hasAttribute('hidden')).toBe(false);
    expect(empty).toHaveTextContent('مفيش مكان مطابق للفلاتر دي');

    const clear = within(empty as HTMLElement).getByRole('button', { name: 'شيل الفلاتر' });
    fireEvent.click(clear);

    expect(document.querySelector('[data-dir-empty]')?.hasAttribute('hidden')).toBe(true);
    expect(Array.from(document.querySelectorAll<HTMLElement>('[data-dir-card]')).map((c) => c.dataset.dirId)).toEqual(['l1', 'l2']);
  });

  it('keeps the kind filter in the address bar so a filtered view can be shared', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch(() => ({ body: { bySpecialty: { باطنة: [verified], صيدلية: [unverified] }, verified: 1, unverified: 1 } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({}) });
    render(page);

    const kind = screen.getByLabelText('النوع') as HTMLSelectElement;
    // Each option says how many places it leads to, so the count is still visible before the visitor picks.
    expect([...kind.options].map((o) => o.textContent)).toContain('صيدلية (١)');
    fireEvent.change(kind, { target: { value: 'PHARMACY' } });

    await waitFor(() => expect(window.location.search).toBe('?kind=PHARMACY'));
    expect(screen.getByText('يظهر ١ من ٢ مكانًا')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'مسح الفلاتر' }));
    await waitFor(() => expect(window.location.search).toBe(''));
    // Nothing filtered again: the count row is gone, and the page's own summary still carries the count.
    expect(document.querySelector('.dir-filter-foot')).toBeNull();
    expect(screen.getByText(/2 مكانًا في مطوبس وقُراها/)).toBeInTheDocument();
  });

  it('starts filtered from the query string', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch(() => ({ body: { bySpecialty: { باطنة: [verified], صيدلية: [unverified] }, verified: 1, unverified: 1 } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({ kind: 'CLINIC' }) });
    render(page);
    expect(screen.getByText('يظهر ١ من ٢ مكانًا')).toBeInTheDocument();
  });

  it('shows the empty state when the directory has nothing published yet', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch(() => ({ body: { bySpecialty: {} } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({}) });
    render(page);
    expect(screen.getByText('لا توجد أماكن منشورة حتى الآن')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'الأماكن قيد التجهيز' })).toBeInTheDocument();
  });
});

describe('place page: hours, booking and contact taps', () => {
  it('shows the published hours, the closed day and the unknown days', async () => {
    mockFetch((url) =>
      url.includes('/booking') ? { body: { linked: false, services: [] } } : { body: { bySpecialty: { باطنة: [verified] } } },
    );
    render(await placePage('l1'));

    expect(screen.getByRole('heading', { name: 'عيادة النور' })).toBeInTheDocument();
    expect(screen.getByText('مقفول')).toBeInTheDocument();
    expect(screen.getAllByText('مش معروف').length).toBeGreaterThan(0);
    expect(screen.getByText(/بعد نص الليل/)).toBeInTheDocument();
    expect(screen.getByText('المواعيد في رمضان بتتغير.')).toBeInTheDocument();
    expect(screen.getByText(/وقُرئت آخر مرة/)).toBeInTheDocument();
  });

  it('says the hours are unknown when nobody published any', async () => {
    mockFetch((url) =>
      url.includes('/booking') ? { body: { linked: false, services: [] } } : { body: { bySpecialty: { صيدلية: [unverified] } } },
    );
    render(await placePage('l2'));

    expect(screen.getByRole('heading', { name: 'صيدلية الشفا' })).toBeInTheDocument();
    expect(screen.getByText('مواعيد العمل غير منشورة لهذا المكان. اتصل واسأل قبل الذهاب.')).toBeInTheDocument();
    expect(screen.getByText('ابحث عن المكان في الخرائط')).toBeInTheDocument();
    expect(screen.getByText(/جُمعت هذه البيانات من مصدر عام ولم يتحقق منها أحد بالهاتف/)).toBeInTheDocument();
  });

  it('counts a call tap for the place it came from', async () => {
    const api = mockFetch((url) =>
      url.includes('/booking') ? { body: { linked: false, services: [] } } : { body: { bySpecialty: { باطنة: [verified] } } },
    );
    render(await placePage('l1'));

    fireEvent.click(screen.getByRole('link', { name: 'اتصل' }));

    // The place page also counts its own view first; the tap is the event that carries the contact kind.
    const sent = api.calls.find((c) => c.url.endsWith('/analytics/track') && JSON.parse(String(c.init?.body)).type === 'CONTACT_TAP');
    expect(sent?.init?.method).toBe('POST');
    expect(JSON.parse(String(sent?.init?.body))).toEqual({
      type: 'CONTACT_TAP',
      contactKind: 'CALL',
      directoryListingId: 'l1',
      channel: 'DIRECT',
    });
  });

  it('offers the bookable slots of a linked place and a request form when it is not direct', async () => {
    mockFetch((url) => {
      if (url.includes('/booking'))
        return {
          body: {
            linked: true,
            organization: { id: 'o1', name: 'عيادة النور', verification: 'VERIFIED' },
            services: [
              {
                id: 's1',
                name: 'كشف باطنة',
                doctor: 'سارة أحمد',
                branch: 'الفرع الرئيسي',
                bookingMode: 'DIRECT',
                price: 150,
                priceVerified: true,
                currency: 'EGP',
                durationMinutes: 30,
                slots: [{ id: 'sl1', startsAt: '2026-12-09T09:00:00Z', remaining: 2 }],
              },
              {
                id: 's2',
                name: 'استشارة أطفال',
                doctor: null,
                branch: 'الفرع الرئيسي',
                bookingMode: 'REQUEST',
                price: null,
                currency: 'EGP',
                durationMinutes: null,
                slots: [],
              },
            ],
          },
        };
      return { body: { bySpecialty: { باطنة: [verified] } } };
    });
    render(await placePage('l1'));

    expect(screen.getByText('الخدمات المتاحة للحجز')).toBeInTheDocument();
    expect(screen.getByText('كشف باطنة')).toBeInTheDocument();
    expect(screen.getByText(/د. سارة أحمد · ١٥٠ جنيه · ٣٠ دقيقة/)).toBeInTheDocument();
    const slotLink = screen.getAllByRole('link').find((a) => (a.getAttribute('href') ?? '').startsWith('/book?service=s1'));
    expect(slotLink?.getAttribute('href')).toBe('/book?service=s1&mode=DIRECT');
    expect(screen.getByRole('link', { name: 'اطلب حجز' })).toHaveAttribute('href', '/book?service=s2&mode=REQUEST');
    expect(screen.getByText('طلب حجز: اختر اليوم، وسيتواصل معك المكان لتأكيد الموعد.')).toBeInTheDocument();
  });

  it('tells the patient one thing when the clinic has not confirmed the price, and shows no number', async () => {
    mockFetch((url) => {
      if (url.includes('/booking'))
        return {
          body: {
            linked: true,
            organization: { id: 'o1', name: 'عيادة النور', verification: 'VERIFIED' },
            services: [
              {
                id: 's1',
                name: 'كشف باطنة',
                doctor: null,
                branch: 'الفرع الرئيسي',
                bookingMode: 'REQUEST',
                price: null,
                priceVerified: false,
                currency: 'EGP',
                durationMinutes: 20,
                slots: [],
              },
            ],
          },
        };
      return { body: { bySpecialty: { باطنة: [verified] } } };
    });
    render(await placePage('l1'));

    // The same sentence the clinic page, the service page and the booking-tracking page show, word for word.
    expect(screen.getByText(/السعر لسه مش مؤكد\. اسأل المكان قبل ما تروح\./)).toBeInTheDocument();
    // A number the clinic typed but never confirmed is not a promise, so it is not on the page at all.
    expect(screen.queryByText(/١٥٠/)).not.toBeInTheDocument();
  });

  it('shows the hours the place itself published, not the public source, and says which', async () => {
    mockFetch((url) => {
      if (url.includes('/booking'))
        return {
          body: {
            linked: true,
            organization: { id: 'o1', name: 'عيادة النور', verification: 'VERIFIED' },
            openNow: 'OPEN',
            // The place closes at 1pm on its own published schedule; the public source still says 2pm.
            hours: {
              source: 'published',
              days: [{ weekday: 0, closed: false, state: 'OPEN', windows: [{ opensAt: '09:00', closesAt: '13:00' }] }],
            },
            services: [],
          },
        };
      return { body: { bySpecialty: { باطنة: [verified] } } };
    });
    render(await placePage('l1'));

    expect(screen.getByText('٩:٠٠ ص إلى ١:٠٠ م')).toBeInTheDocument();
    expect(screen.queryByText('١٠:٠٠ ص إلى ٢:٠٠ م')).not.toBeInTheDocument();
    expect(screen.getByText('هذه المواعيد منشورة للحجز، وتُحدَّث تلقائيًا عند تغيير المكان لجدول عمله.')).toBeInTheDocument();
    expect(screen.queryByText(/منشورة في مصدر عام/)).not.toBeInTheDocument();
  });

  it('says online booking is not open for a place that is not linked to a clinic', async () => {
    mockFetch((url) =>
      url.includes('/booking') ? { body: { linked: false, services: [] } } : { body: { bySpecialty: { باطنة: [verified] } } },
    );
    render(await placePage('l1'));

    expect(screen.getByRole('heading', { name: 'عيادة النور' })).toBeInTheDocument();
    expect(screen.getByText(/الحجز الإلكتروني غير متاح لهذا المكان بعد/)).toBeInTheDocument();
    expect(screen.queryByText('الخدمات المتاحة للحجز')).not.toBeInTheDocument();
  });

  it('answers 404 when the address carries no id', async () => {
    mockFetch(() => ({ body: { bySpecialty: {} } }));
    await expect(placePage()).rejects.toThrow();
  });
});
