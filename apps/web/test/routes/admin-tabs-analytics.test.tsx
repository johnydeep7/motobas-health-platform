import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AnalyticsTab } from '../../app/admin/manage/tabs/AnalyticsTab';
import { mockFetch, urls } from '../helpers/fetch';

// «الزيارات والحجوزات» in the panel: the screen the owner reads to judge the site. The assertions are about the numbers
// as he sees them (tiles, rates, the channel table) and the request the screen sends when he changes the period.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const analytics = (over: Record<string, unknown> = {}) => ({
  days: 30,
  totals: {
    pageViews: { WEBSITE: 120, APP: 30 },
    providerViews: { WEBSITE: 40, APP: 10 },
    contactTaps: { CALL: 12, WHATSAPP: 5, DIRECTIONS: 3 },
    bookings: {
      bySourceStatus: [
        { source: 'WEBSITE', status: 'CONFIRMED', count: 4 },
        { source: 'WEBSITE', status: 'CANCELLED', count: 1 },
        { source: 'PHONE', status: 'COMPLETED', count: 2 },
        { source: 'WALK_IN', status: 'PENDING', count: 1 },
      ],
    },
  },
  perOrganization: [{ organizationId: 'o1', name: 'عيادة النور', views: 40, contactTaps: { CALL: 3, WHATSAPP: 1 } }],
  bookingsPerOrganization: [{ organizationId: 'o1', name: 'عيادة النور', bookings: 5, confirmed: 3 }],
  perListing: [{ directoryListingId: 'l1', name: 'معمل مطوبس', events: 7 }],
  funnel: { searches: 100, placeViews: 250, bookingStarted: 40, bookingConfirmed: 10 },
  channels: [
    { channel: 'WHATSAPP', searches: 20, placeViews: 50, bookingStarted: 8, bookingConfirmed: 3 },
    { channel: 'SOMETHING_ELSE', searches: 0, placeViews: 0, bookingStarted: 0, bookingConfirmed: 0 },
  ],
  topSearches: [
    { words: 'أسنان', count: 12 },
    { words: 'تحاليل', count: 4 },
  ],
  ...over,
});

function routes(rows: { data?: Record<string, unknown>; fail?: { status: number; body: unknown } } = {}) {
  return mockFetch((url) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    if (path.startsWith('/manage/analytics')) {
      if (rows.fail) return rows.fail;
      return { body: rows.data ?? analytics() };
    }
    return undefined;
  });
}

/** The text of a row of tiles, with the spaces the markup does not carry taken out of the comparison. */
const flat = (s: string) => s.replace(/\s+/g, '');

const tiles = () => Array.from(document.querySelectorAll('.report-tile')).map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim());

describe('«الزيارات والحجوزات» - the numbers the owner judges the site by', () => {
  it('says it is loading before any number is on the screen', async () => {
    routes();
    render(<AnalyticsTab setMsg={() => {}} />);
    expect(screen.getByText('جاري التحميل...')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: /الزيارات والحجوزات/ })).toBeInTheDocument();
  });

  it('draws the traffic as tiles: site, app, provider pages with their split, and the three contact taps', async () => {
    routes();
    render(<AnalyticsTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /الزيارات والحجوزات/ });

    const t = tiles();
    expect(flat(t[0])).toBe('120زياراتالموقع');
    expect(flat(t[1])).toBe('30زياراتالتطبيق');
    expect(flat(t[2])).toBe('50زياراتصفحاتمقدميالخدمة(موقع40·تطبيق10)');
    expect(flat(t[3])).toBe('12ضغطاتاتصال');
    expect(flat(t[4])).toBe('5ضغطاتواتساب');
    expect(flat(t[5])).toBe('3ضغطاتالاتجاهات');
  });

  it('counts the bookings and says where each one came from, and how many of them went through', async () => {
    routes();
    render(<AnalyticsTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /الزيارات والحجوزات/ });

    const t = tiles();
    expect(flat(t[6])).toBe('8حجوزات(الموقع5·تليفون2·حضورشخصي1)');
    expect(flat(t[7])).toBe('6مؤكدةأومنفذة(بالمصدر)');
  });

  it('says a booking with no source is not missing, and points at the total that does count it', async () => {
    const data = analytics({
      totals: {
        pageViews: {},
        providerViews: {},
        contactTaps: {},
        bookings: { bySourceStatus: [{ source: 'UNKNOWN', status: 'PENDING', count: 2 }] },
      },
    });
    routes({ data });
    render(<AnalyticsTab setMsg={() => {}} />);

    const note = await screen.findByText(/الحجوزات المؤكدة دي جت من غير مصدر مسجل/);
    expect(note.textContent).toContain('10');
  });

  it('shows the funnel as counts and the steps as rates, with the first step a ratio because a search opens more than one place', async () => {
    routes();
    render(<AnalyticsTab setMsg={() => {}} />);

    expect(await screen.findByRole('heading', { name: 'من البحث للحجز' })).toBeInTheDocument();
    const note = screen.getByText(/كل بحث بيفتح/);
    expect(note.textContent?.replace(/\s+/g, ' ')).toBe(
      'كل بحث بيفتح 2.5 صفحة مكان · من صفحة المكان لبدء الحجز 16% · من بدء الحجز للتأكيد 25%',
    );
  });

  it('shows a dash instead of a zero where nobody reached the step, so a quiet day does not read as a failure', async () => {
    const data = analytics({ funnel: { searches: 10, placeViews: 20, bookingStarted: 0, bookingConfirmed: 0 } });
    routes({ data });
    render(<AnalyticsTab setMsg={() => {}} />);

    const note = await screen.findByText(/كل بحث بيفتح/);
    expect(note.textContent?.replace(/\s+/g, ' ')).toBe(
      'كل بحث بيفتح 2.0 صفحة مكان · من صفحة المكان لبدء الحجز 0% · من بدء الحجز للتأكيد —',
    );
  });

  it('names every channel in Arabic, and leaves a channel it does not know with the API name', async () => {
    routes();
    render(<AnalyticsTab setMsg={() => {}} />);

    expect(await screen.findByRole('heading', { name: 'الزيارات بتيجي منين' })).toBeInTheDocument();
    const rows = Array.from(document.querySelectorAll('tbody tr')).map((tr) => (tr.textContent ?? '').replace(/\s+/g, ' ').trim());
    expect(flat(rows[0])).toBe('واتساب205083');
    expect(flat(rows[1])).toBe('SOMETHING_ELSE0000');
  });

  it('lists the words people typed most, and the visits of every place with its own bookings', async () => {
    routes();
    render(<AnalyticsTab setMsg={() => {}} />);

    expect(await screen.findByRole('heading', { name: 'أكتر اللي بيتكتب في البحث' })).toBeInTheDocument();
    expect(screen.getByText('أسنان (12) · تحاليل (4)')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'زيارات كل منشأة' })).toBeInTheDocument();
    expect(screen.getByText(/زيارات الصفحة: 40 · اتصال: 3 · واتساب: 1 · حجوزات: 5 \(مؤكد أو أكثر: 3\)/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'زيارات وضغطات الأماكن' })).toBeInTheDocument();
    expect(screen.getByText('أحداث مسجلة: 7')).toBeInTheDocument();
  });

  it('names the empty case for the places that had nothing, instead of a blank list', async () => {
    const data = analytics({ perOrganization: [], perListing: [], bookingsPerOrganization: [] });
    routes({ data });
    render(<AnalyticsTab setMsg={() => {}} />);

    expect(await screen.findByText('مفيش زيارات لسه.')).toBeInTheDocument();
    expect(screen.getByText('مفيش بيانات لسه.')).toBeInTheDocument();
  });

  it('asks for the period the owner picked, and reads the numbers again', async () => {
    const { calls } = routes();
    render(<AnalyticsTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /الزيارات والحجوزات/ });
    expect(urls(calls)[0]).toContain('days=30');

    fireEvent.change(screen.getByLabelText('الفترة'), { target: { value: '7' } });
    await waitFor(() => expect(urls(calls).some((u) => u.includes('days=7'))).toBe(true));
    expect(await screen.findByRole('heading', { name: 'الزيارات والحجوزات (آخر 7 يوم)' })).toBeInTheDocument();
  });

  it('says what the server refused instead of drawing an empty report', async () => {
    routes({ fail: { status: 403, body: { message: 'مش مسموح تشوف الأرقام' } } });
    const setMsg = vi.fn();
    render(<AnalyticsTab setMsg={setMsg} />);

    await waitFor(() => expect(setMsg).toHaveBeenCalled());
    expect(String(setMsg.mock.calls[0][0])).toContain('مش مسموح تشوف الأرقام');
    expect(screen.getByText('جاري التحميل...')).toBeInTheDocument();
  });
});
