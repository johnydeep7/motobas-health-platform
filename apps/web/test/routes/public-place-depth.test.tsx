import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import DirectoryPage from '../../app/directory/page';
import PlacePage from '../../app/directory/place/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const verified = {
  id: 'l1', kind: 'CLINIC', nameAr: 'عيادة النور', specialtyAr: 'باطنة', villageNameAr: 'مطوبس',
  addressText: 'شارع الجمهورية', phone: '01004419520', verification: 'VERIFIED' as const,
  latitude: 31.2456, longitude: 30.5234,
  hours: {
    note: 'المواعيد في رمضان بتتغير.', checkedAt: '2026-12-01',
    days: [
      { weekday: 0, closed: false, windows: [{ opensAt: '10:00', closesAt: '14:00' }] },
      { weekday: 1, closed: true, windows: [] },
      { weekday: 2, closed: false, windows: [{ opensAt: '08:00', closesAt: '01:00', endsNextDay: true }] },
    ],
  },
};
const unverified = {
  id: 'l2', kind: 'PHARMACY', nameAr: 'صيدلية الشفا', specialtyAr: 'صيدلية', villageNameAr: 'مطوبس',
  addressText: null, phone: null, verification: 'UNVERIFIED' as const, latitude: null, longitude: null, hours: null,
};

describe('directory page: counts and filters', () => {
  it('says how many places are confirmed and how many are still being checked', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch(() => ({ body: { bySpecialty: { 'باطنة': [verified], 'صيدلية': [unverified] }, verified: 1, unverified: 1 } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({}) });
    render(page);

    expect(screen.getByText('2 مكان في مطوبس وقراها · منهم 1 اتأكدوا و1 لسه بيتأكدوا')).toBeInTheDocument();
    expect(screen.getByText('لسه بيتأكد')).toBeInTheDocument();
    expect(screen.getByText('بيانات من مصدر عام، اتصل وأكد قبل ما تروح.')).toBeInTheDocument();
    expect(screen.getByText('مفيش تليفون منشور')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'الخريطة' })[0]).toHaveAttribute('href', expect.stringContaining('google.com/maps/search'));
  });

  it('filters the cards from the search box without asking the server again', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const api = mockFetch(() => ({ body: { bySpecialty: { 'باطنة': [verified], 'صيدلية': [unverified] }, verified: 1, unverified: 1 } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({}) });
    render(page);
    const before = api.calls.length;

    fireEvent.change(screen.getByLabelText('ابحث في الدليل'), { target: { value: 'الشفا' } });

    expect(screen.getByText('بيظهر 1 من 2 مكان')).toBeInTheDocument();
    const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-dir-card]'));
    expect(cards.find((c) => c.dataset.dirId === 'l1')?.hidden).toBe(true);
    expect(cards.find((c) => c.dataset.dirId === 'l2')?.hidden).toBe(false);
    expect(document.querySelector('[data-dir-empty]')?.hasAttribute('hidden')).toBe(true);
    expect(api.calls.length).toBe(before);

    fireEvent.change(screen.getByLabelText('ابحث في الدليل'), { target: { value: 'مفيش حاجة كده' } });
    expect(screen.getByText('بيظهر 0 من 2 مكان')).toBeInTheDocument();
    expect(document.querySelector('[data-dir-empty]')?.hasAttribute('hidden')).toBe(false);
  });

  it('keeps the kind filter in the address bar so a filtered view can be shared', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch(() => ({ body: { bySpecialty: { 'باطنة': [verified], 'صيدلية': [unverified] }, verified: 1, unverified: 1 } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({}) });
    render(page);

    const pharmacy = within(screen.getByRole('group', { name: 'نوع المكان' })).getByRole('button', { name: /صيدلية/ });
    fireEvent.click(pharmacy);

    expect(pharmacy).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(window.location.search).toBe('?kind=PHARMACY'));
    expect(screen.getByText('بيظهر 1 من 2 مكان')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'مسح الفلاتر' }));
    await waitFor(() => expect(window.location.search).toBe(''));
    expect(screen.getByText('2 مكان')).toBeInTheDocument();
  });

  it('starts filtered from the query string', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch(() => ({ body: { bySpecialty: { 'باطنة': [verified], 'صيدلية': [unverified] }, verified: 1, unverified: 1 } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({ kind: 'CLINIC' }) });
    render(page);
    expect(screen.getByText('بيظهر 1 من 2 مكان')).toBeInTheDocument();
  });

  it('shows the empty state when the directory has nothing published yet', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch(() => ({ body: { bySpecialty: {} } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({}) });
    render(page);
    expect(screen.getByText('مفيش أماكن منشورة لحد الآن')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'الدليل لسه بيتجهز' })).toBeInTheDocument();
  });
});

describe('place page: hours, booking and contact taps', () => {
  it('shows the published hours, the closed day and the unknown days', async () => {
    window.history.replaceState(null, '', '/directory/place?id=l1');
    mockFetch((url) => (url.includes('/booking') ? { body: { linked: false, services: [] } } : { body: { bySpecialty: { 'باطنة': [verified] } } }));
    render(<PlacePage />);

    expect(await screen.findByRole('heading', { name: 'عيادة النور' })).toBeInTheDocument();
    expect(screen.getByText('مقفول')).toBeInTheDocument();
    expect(screen.getAllByText('مش معروف').length).toBeGreaterThan(0);
    expect(screen.getByText(/بعد نص الليل/)).toBeInTheDocument();
    expect(screen.getByText('المواعيد في رمضان بتتغير.')).toBeInTheDocument();
    expect(screen.getByText(/اتقرت آخر مرة/)).toBeInTheDocument();
  });

  it('says the hours are unknown when nobody published any', async () => {
    window.history.replaceState(null, '', '/directory/place?id=l2');
    mockFetch((url) => (url.includes('/booking') ? { body: { linked: false, services: [] } } : { body: { bySpecialty: { 'صيدلية': [unverified] } } }));
    render(<PlacePage />);

    expect(await screen.findByRole('heading', { name: 'صيدلية الشفا' })).toBeInTheDocument();
    expect(screen.getByText('مواعيد العمل مش منشورة للمكان ده. اتصل واسأل قبل ما تروح.')).toBeInTheDocument();
    expect(screen.getByText('دوّر على المكان في الخرايط')).toBeInTheDocument();
    expect(screen.getByText(/اتجمعت من مصدر عام ولسه حدش أكدها/)).toBeInTheDocument();
  });

  it('counts a call tap for the place it came from', async () => {
    window.history.replaceState(null, '', '/directory/place?id=l1');
    const api = mockFetch((url) => (url.includes('/booking') ? { body: { linked: false, services: [] } } : { body: { bySpecialty: { 'باطنة': [verified] } } }));
    render(<PlacePage />);
    await screen.findByRole('heading', { name: 'عيادة النور' });

    fireEvent.click(screen.getByRole('link', { name: 'اتصل' }));

    const sent = api.calls.find((c) => c.url.endsWith('/analytics/track'));
    expect(sent?.init?.method).toBe('POST');
    expect(JSON.parse(String(sent?.init?.body))).toEqual({ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: 'l1' });
  });

  it('offers the bookable slots of a linked place and a request form when it is not direct', async () => {
    window.history.replaceState(null, '', '/directory/place?id=l1');
    mockFetch((url) => {
      if (url.includes('/booking')) return { body: { linked: true, organization: { id: 'o1', name: 'عيادة النور', verification: 'VERIFIED' }, services: [
        { id: 's1', name: 'كشف باطنة', doctor: 'سارة أحمد', branch: 'الفرع الرئيسي', bookingMode: 'DIRECT', price: 150, currency: 'EGP', durationMinutes: 30, slots: [{ id: 'sl1', startsAt: '2026-12-09T09:00:00Z', remaining: 2 }] },
        { id: 's2', name: 'استشارة أطفال', doctor: null, branch: 'الفرع الرئيسي', bookingMode: 'REQUEST', price: null, currency: 'EGP', durationMinutes: null, slots: [] },
      ] } };
      return { body: { bySpecialty: { 'باطنة': [verified] } } };
    });
    render(<PlacePage />);

    expect(await screen.findByText('الخدمات المتاحة للحجز')).toBeInTheDocument();
    expect(screen.getByText('كشف باطنة')).toBeInTheDocument();
    expect(screen.getByText(/د. سارة أحمد · 150 EGP · 30 دقيقة/)).toBeInTheDocument();
    const slotLink = screen.getAllByRole('link').find((a) => (a.getAttribute('href') ?? '').startsWith('/book?service=s1'));
    expect(slotLink?.getAttribute('href')).toBe('/book?service=s1&mode=DIRECT');
    expect(screen.getByRole('link', { name: 'اطلب حجز' })).toHaveAttribute('href', '/book?service=s2&mode=REQUEST');
    expect(screen.getByText('طلب حجز: العيادة هتتصل بيك تأكد الميعاد.')).toBeInTheDocument();
  });

  it('says online booking is not open for a place that is not linked to a clinic', async () => {
    window.history.replaceState(null, '', '/directory/place?id=l1');
    mockFetch((url) => (url.includes('/booking') ? { body: { linked: false, services: [] } } : { body: { bySpecialty: { 'باطنة': [verified] } } }));
    render(<PlacePage />);

    await screen.findByRole('heading', { name: 'عيادة النور' });
    expect(screen.getByText(/الحجز أونلاين مش متاح للمكان ده لسه/)).toBeInTheDocument();
    expect(screen.queryByText('الخدمات المتاحة للحجز')).not.toBeInTheDocument();
  });

  it('treats a place with no id in the address as missing', async () => {
    window.history.replaceState(null, '', '/directory/place');
    mockFetch(() => ({ body: { bySpecialty: {} } }));
    render(<PlacePage />);
    expect(await screen.findByRole('heading', { name: 'الصفحة دي مش متاحة' })).toBeInTheDocument();
  });
});
