import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BookingsTab, ConsentView } from '../../app/admin/manage/tabs/BookingsTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch, urls } from '../helpers/fetch';

// «الحجوزات» in the panel: every booking on the platform, the filter row above it, the total under it, and the two
// actions that change a booking.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const booking = (over: Record<string, unknown> = {}) => ({
  id: 'b1',
  publicReference: 'MTB-4F7K2Q9XZ1',
  patientNameSnapshot: 'منى حسن',
  patientPhoneSnapshot: '01016280968',
  status: 'CONFIRMED',
  mode: 'DIRECT',
  source: 'WEBSITE',
  preferredStartAt: null,
  confirmedStartAt: '2026-12-25T08:00:00.000Z',
  confirmedEndAt: null,
  operationalNote: null,
  cancellationReason: null,
  createdAt: '2026-12-20T10:00:00.000Z',
  paymentMethod: 'CASH',
  payment: null,
  branch: { id: 'br1', name: 'الفرع الرئيسي', phone: '01016280968' },
  clinic: { id: 'c1', name: 'عيادة د.مني حسن سعد' },
  service: 'كشف عام',
  doctor: 'مني حسن سعد',
  price: 250,
  currency: 'EGP',
  ...over,
});

const ORG = {
  id: 'c1',
  name: 'عيادة د.مني حسن سعد',
  type: 'CLINIC',
  verificationStatus: 'VERIFIED',
  branches: [],
  _count: { memberships: 1 },
};

function panel(
  bookings: unknown[],
  orgs: unknown[] = [ORG],
  onWrite?: (path: string, method: string) => { status?: number; body?: unknown } | undefined,
) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (method !== 'GET') return onWrite?.(path, method) ?? { body: {} };
    if (path.startsWith('/manage/bookings')) return { body: { bookings } };
    if (path.startsWith('/manage/organizations')) return { body: orgs };
    return { body: {} };
  });
}

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«الحجوزات» in the panel', () => {
  it('prints one row per booking with the patient, the clinic, the service, the appointment and the status', async () => {
    panel([booking()]);
    render(<BookingsTab setMsg={() => {}} />);

    await screen.findByRole('heading', { name: /الحجوزات \(1\)/ });
    const table = screen.getByRole('table');
    expect(within(table).getByText('منى حسن')).toBeInTheDocument();
    expect(within(table).getByText('01016280968')).toBeInTheDocument();
    expect(within(table).getByText('MTB-4F7K2Q9XZ1')).toBeInTheDocument();
    expect(within(table).getByText('عيادة د.مني حسن سعد')).toBeInTheDocument();
    expect(within(table).getByText('الفرع الرئيسي')).toBeInTheDocument();
    expect(within(table).getByText('كشف عام')).toBeInTheDocument();
    expect(within(table).getByText('د. مني حسن سعد')).toBeInTheDocument();
    expect(within(table).getByText('مؤكد')).toBeInTheDocument();
    expect(within(table).getByText(/ميعاد محدد · الموقع/)).toBeInTheDocument();
    // The amount in the row and the same amount in the total under it.
    expect(within(table).getAllByText('٢٥٠ جنيه')).toHaveLength(2);
  });

  // On a phone the row becomes a card: the patient leads it, every other cell says which column it is, and the
  // actions keep their full height. The markup is what carries the labels; the stylesheet turns it into cards.
  it('labels every cell of a row for the phone, with the patient leading the card', async () => {
    panel([booking()]);
    render(<BookingsTab setMsg={() => {}} />);

    await screen.findByRole('heading', { name: /الحجوزات \(1\)/ });
    const table = screen.getByRole('table');
    expect(table).toHaveClass('table-cards');
    expect(table.parentElement).toHaveClass('table-cards-wrap');

    const row = within(table)
      .getAllByRole('row')
      .find((r) => within(r).queryByText('منى حسن'))!;
    const cells = within(row).getAllByRole('cell');
    // Seven columns, seven cells: the patient's own cell is the card's title and carries no label.
    expect(cells).toHaveLength(7);
    expect(cells[0]).toHaveAttribute('data-card-title');
    expect(cells[0]).not.toHaveAttribute('data-label');
    expect(cells.map((c) => c.getAttribute('data-label'))).toEqual([null, 'العيادة', 'الخدمة', 'الميعاد', 'الحالة', 'المبلغ', 'إجراءات']);
  });

  it('says a booking has no fixed appointment and no price instead of inventing either', async () => {
    panel([
      booking({
        id: 'b2',
        publicReference: 'MTB-0000000002',
        status: 'PENDING',
        mode: 'REQUEST',
        confirmedStartAt: null,
        preferredStartAt: null,
        price: null,
        payment: null,
      }),
    ]);
    render(<BookingsTab setMsg={() => {}} />);

    await screen.findByRole('heading', { name: /الحجوزات \(1\)/ });
    const table = screen.getByRole('table');
    expect(within(table).getByText('من غير ميعاد محدد')).toBeInTheDocument();
    expect(within(table).getByText('—')).toBeInTheDocument();
    expect(within(table).getByText('قيد المراجعة')).toBeInTheDocument();
  });

  it('totals what is printed in the rows and says how many bookings carry no price', async () => {
    panel([
      booking(),
      booking({ id: 'b2', publicReference: 'MTB-0000000002', price: 100 }),
      booking({ id: 'b3', publicReference: 'MTB-0000000003', price: null }),
    ]);
    render(<BookingsTab setMsg={() => {}} />);

    await screen.findByRole('heading', { name: /الحجوزات \(3\)/ });
    expect(screen.getByText(/المجموع \(٣ حجز\)/)).toBeInTheDocument();
    expect(screen.getByText('١ حجز من غير سعر مسجّل')).toBeInTheDocument();
    expect(screen.getByText('٣٥٠ جنيه')).toBeInTheDocument();
  });

  it('asks the server for the search term only when the owner presses بحث', async () => {
    const { calls } = panel([booking()]);
    render(<BookingsTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /الحجوزات \(1\)/ });
    expect(urls(calls).some((u) => u.includes('search='))).toBe(false);

    fireEvent.change(screen.getByLabelText('بحث في الحجوزات'), { target: { value: ' MTB-4F7K2Q9XZ1 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'بحث' }));

    await waitFor(() => expect(urls(calls).some((u) => u.includes('search=MTB-4F7K2Q9XZ1'))).toBe(true));
  });

  it('narrows by status and by clinic, and offers to clear the filters once one is set', async () => {
    const { calls } = panel([booking()]);
    render(<BookingsTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /الحجوزات \(1\)/ });
    expect(screen.queryByRole('button', { name: 'مسح الفلاتر' })).toBeNull();

    fireEvent.change(screen.getByLabelText('حالة الحجز'), { target: { value: 'CANCELLED' } });
    await waitFor(() => expect(urls(calls).some((u) => u.includes('status=CANCELLED'))).toBe(true));

    fireEvent.change(screen.getByLabelText('عيادة الحجز'), { target: { value: 'c1' } });
    await waitFor(() => expect(urls(calls).some((u) => u.includes('organizationId=c1'))).toBe(true));

    fireEvent.click(screen.getByRole('button', { name: 'مسح الفلاتر' }));
    await waitFor(() => expect(urls(calls).some((u) => /\/manage\/bookings\?$/.test(u))).toBe(true));
  });

  it('says there are no bookings for these filters rather than showing an empty table', async () => {
    panel([]);
    render(<BookingsTab setMsg={() => {}} />);
    await screen.findByText('مفيش حجوزات مطابقة للفلاتر دي.');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('cancels a booking only with a real reason, then says the slot went back to the patients', async () => {
    const writes: Array<{ path: string; method: string }> = [];
    panel([booking()], undefined, (path, method) => {
      writes.push({ path, method });
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<BookingsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /الحجوزات \(1\)/ });

    fireEvent.click(screen.getByRole('button', { name: 'إلغاء الحجز' }));
    const reason = screen.getByLabelText('سبب القرار');
    fireEvent.change(reason, { target: { value: 'لا' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));
    expect(screen.getByText('اكتب سبب 5 حروف على الأقل.')).toBeInTheDocument();
    expect(writes).toHaveLength(0);

    fireEvent.change(reason, { target: { value: 'العيادة قافلة' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));
    await waitFor(() => expect(writes).toContainEqual({ path: '/manage/bookings/b1/cancel', method: 'POST' }));
    expect(setMsg).toHaveBeenCalledWith('اتلغى الحجز ورجع الميعاد متاح.');
  });

  it('shows the patient’s recorded consent, or says plainly that this booking has none', async () => {
    mockFetch((url) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
      if (path.endsWith('/consent')) return { body: { consent: null } };
      return { body: {} };
    });
    render(<ConsentView bookingId="b1" />);

    fireEvent.click(screen.getByRole('button', { name: 'موافقة المريض' }));
    await screen.findByText(/مفيش موافقة مسجّلة على الحجز ده/);
  });

  it('shows the consent version, the channel it was taken on and the text the patient accepted', async () => {
    mockFetch((url) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
      if (path.endsWith('/consent'))
        return {
          body: {
            consent: {
              version: 'v2',
              textAr: 'أوافق على حفظ بياناتي لتنفيذ الحجز.',
              channel: 'PHONE',
              acceptedAt: '2026-12-20T10:00:00.000Z',
              attestedBy: { displayName: 'استقبال العيادة' },
            },
          },
        };
      return { body: {} };
    });
    render(<ConsentView bookingId="b1" />);

    fireEvent.click(screen.getByRole('button', { name: 'موافقة المريض' }));
    await screen.findByText(/النسخة v2/);
    expect(screen.getByText(/تليفون \(استقبال العيادة\)/)).toBeInTheDocument();
    expect(screen.getByText('أوافق على حفظ بياناتي لتنفيذ الحجز.')).toBeInTheDocument();
  });
});

describe('«الحجوزات» and the doctor name the API already titled', () => {
  it('adds «د.» only when the name does not carry it, so the cell never reads «د. د.»', async () => {
    panel([booking({ id: 'b2', doctor: 'د. مني حسن سعد' })]);
    render(<BookingsTab setMsg={() => {}} />);

    const table = await screen.findByRole('table');
    expect(within(table).getByText('د. مني حسن سعد')).toBeInTheDocument();
    expect(within(table).queryByText(/د\. د\./)).toBeNull();
  });
});
