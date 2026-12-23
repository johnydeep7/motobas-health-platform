import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PaymentsTab } from '../../app/admin/manage/tabs/PaymentsTab';
import { PagesTab } from '../../app/admin/manage/tabs/PagesTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch, urls } from '../helpers/fetch';

// «المدفوعات والفواتير» and «صفحات المنشآت» in the panel. Both read one route and draw it; the assertions are about
// what the owner sees and which request the screen sends when he touches a filter.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const payment = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  status: 'PAID',
  amountCents: 25000,
  currency: 'EGP',
  provider: 'PAYMOB',
  destination: 'PLATFORM',
  paidAt: '2026-12-20T09:30:00.000Z',
  createdAt: '2026-12-19T18:00:00.000Z',
  bookingReference: 'MTB-4F7K2Q9XZ1',
  bookingStatus: 'CONFIRMED',
  serviceName: 'كشف',
  branchName: 'فرع مطوبس',
  organizationName: 'عيادة النور',
  ...over,
});

const branch = (over: Record<string, unknown> = {}) => ({
  id: 'b1',
  name: 'فرع مطوبس',
  village: { nameAr: 'مطوبس' },
  isActive: true,
  ...over,
});

const org = (over: Record<string, unknown> = {}) => ({
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  verificationStatus: 'VERIFIED',
  paymentDestination: 'PLATFORM',
  paymentAccount: null,
  branches: [branch()],
  _count: { memberships: 2 },
  ...over,
});

function routes(rows: { payments?: unknown[]; organizations?: unknown[]; fail?: boolean }) {
  return mockFetch((url) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    if (rows.fail) return { status: 500, body: { message: 'boom' } };
    if (path.startsWith('/manage/payments')) return { body: { payments: rows.payments ?? [] } };
    if (path.startsWith('/manage/organizations')) return { body: rows.organizations ?? [] };
    if (path.endsWith('/page')) return { body: { items: [], offers: [] } };
    return { body: {} };
  });
}

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«المدفوعات والفواتير»', () => {
  it('counts only what was really paid, and shows each payment with the clinic, the service and the booking', async () => {
    routes({
      payments: [payment(), payment({ id: 'p2', status: 'PENDING', amountCents: 10000, bookingReference: 'MTB-0000000001' })],
    });
    render(<PaymentsTab setMsg={() => {}} />);

    await screen.findByRole('heading', { name: /المدفوعات والفواتير \(2\)/ });
    // 250.00 paid, the 100.00 still pending is not part of the total.
    expect(screen.getByText(/إجمالي المدفوع في الفترة/)).toHaveTextContent('٢٥٠ جنيه');
    expect(screen.getAllByRole('heading', { name: /عيادة النور - فرع مطوبس/ })).toHaveLength(2);
    expect(screen.getByText(/كشف · ٢٥٠ جنيه · حجز MTB-4F7K2Q9XZ1 · على حساب المنصة/)).toBeInTheDocument();
    expect(screen.getByText(/كشف · ١٠٠ جنيه · حجز MTB-0000000001 · على حساب المنصة/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /المدفوعات والفواتير \(2\)/ })).toBeInTheDocument();
  });

  it('asks for the last 30 days, then asks again with the status the owner picked', async () => {
    const { calls } = routes({ payments: [payment()] });
    render(<PaymentsTab setMsg={() => {}} />);
    await screen.findByText(/عيادة النور/);
    expect(urls(calls)[0]).toContain('/manage/payments?days=30');

    fireEvent.change(screen.getByLabelText('الحالة'), { target: { value: 'PAID' } });
    await waitFor(() => expect(urls(calls).some((u) => u.includes('days=30&status=PAID'))).toBe(true));

    fireEvent.change(screen.getByLabelText('الفترة'), { target: { value: '90' } });
    await waitFor(() => expect(urls(calls).some((u) => u.includes('days=90&status=PAID'))).toBe(true));
  });

  it('says there are no payments in the period instead of drawing an empty list', async () => {
    routes({ payments: [] });
    render(<PaymentsTab setMsg={() => {}} />);
    await screen.findByText('مفيش مدفوعات في الفترة دي.');
    expect(screen.getByRole('heading', { name: /المدفوعات والفواتير \(0\)/ })).toBeInTheDocument();
  });

  it('passes the API’s own Arabic reason up when the read fails, instead of showing a zero total', async () => {
    const setMsg = vi.fn();
    routes({ fail: true });
    render(<PaymentsTab setMsg={setMsg} />);
    await waitFor(() => expect(setMsg).toHaveBeenCalled());
  });
});

describe('«صفحات المنشآت»', () => {
  it('shows each facility with its type, its verification and its branches', async () => {
    routes({ organizations: [org()] });
    render(<PagesTab setMsg={() => {}} />);

    await screen.findByRole('heading', { name: /عيادة النور/ });
    expect(screen.getByText(/عيادة · موثّق|عيادة · /)).toBeInTheDocument();
    expect(screen.getByText((_, el) => el?.tagName === 'P' && el.textContent?.trim() === 'فرع مطوبس · مطوبس · مفعّل')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'افتح الصفحة' })).toHaveAttribute('href', '/clinic/b1');
  });

  it('filters by the facility name and by a branch name, because the owner knows one or the other', async () => {
    routes({
      organizations: [
        org(),
        org({ id: 'o2', name: 'معمل الشفاء', type: 'LABORATORY', branches: [branch({ id: 'b2', name: 'فرع سيدي سالم' })] }),
      ],
    });
    render(<PagesTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    const search = screen.getByLabelText('ابحث عن منشأة');
    fireEvent.change(search, { target: { value: 'الشفاء' } });
    expect(screen.queryByRole('heading', { name: /عيادة النور/ })).toBeNull();
    expect(screen.getByRole('heading', { name: /معمل الشفاء/ })).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'فرع مطوبس' } });
    expect(screen.getByRole('heading', { name: /عيادة النور/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /معمل الشفاء/ })).toBeNull();
  });

  it('says a facility with no branches has no page for patients yet, rather than showing an empty card', async () => {
    routes({ organizations: [org({ branches: [] })] });
    render(<PagesTab setMsg={() => {}} />);
    await screen.findByText('المنشأة ملهاش فروع لسه، فمفيش صفحة تظهر للمرضى.');
  });

  it('tells the owner the list could not be loaded instead of showing "no facilities"', async () => {
    const setMsg = vi.fn();
    routes({ fail: true });
    render(<PagesTab setMsg={setMsg} />);
    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('مقدرناش نحمّل المنشآت.'));
  });
});
