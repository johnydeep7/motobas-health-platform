import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TodayPanel from '../../app/_components/TodayPanel';

const inTwoHours = () => new Date(Date.now() + 2 * 3_600_000).toISOString();
const yesterday = () => new Date(Date.now() - 26 * 3_600_000).toISOString();

const booking = (over: Record<string, unknown> = {}) => ({
  id: 'bk1',
  publicReference: 'MTB-1234567890',
  patientNameSnapshot: 'محمد علي',
  patientPhoneSnapshot: '01004419520',
  status: 'CONFIRMED',
  mode: 'DIRECT',
  preferredStartAt: null,
  confirmedStartAt: inTwoHours(),
  branchServiceId: 'sv1',
  service: 'كشف باطنة',
  doctor: null,
  ...over,
});

/** A `call` stand-in that answers the day endpoint and records every request. */
function makeCall(
  bookings: Array<Record<string, unknown>>,
  handler?: (path: string, method?: string) => { ok: boolean; status: number; data: Record<string, unknown> } | undefined,
) {
  const calls: Array<{ path: string; method?: string }> = [];
  const call = async (path: string, method = 'GET') => {
    calls.push({ path, method });
    const override = handler?.(path, method);
    if (override) return override;
    if (path.includes('/day?date=')) {
      return {
        ok: true,
        status: 200,
        data: {
          date: path.split('date=')[1],
          bookings,
          totals: {
            bookings: bookings.length,
            activeBookings: bookings.length,
            distinctPatients: bookings.length,
            byStatus: bookings.reduce<Record<string, number>>(
              (acc, b) => ({ ...acc, [String(b.status)]: (acc[String(b.status)] ?? 0) + 1 }),
              {},
            ),
          },
        },
      };
    }
    return { ok: true, status: 200, data: {} };
  };
  return { call, calls };
}

describe('the reception day screen', () => {
  it('shows the day, the count and the next patient', async () => {
    const { call } = makeCall([booking()]);
    render(<TodayPanel call={call} organizationId="o1" branchId="b1" clinicName="عيادة النور" />);

    expect(await screen.findByText(/1 حجز في اليوم ده/)).toBeInTheDocument();
    expect(await screen.findByText(/الجاي: محمد علي/)).toBeInTheDocument();
    expect(screen.getAllByText(/كشف باطنة/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'وصل' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'لم يحضر' })).toBeInTheDocument();
  });

  it('marks the patient as arrived in one tap and reloads the day', async () => {
    const { call, calls } = makeCall([booking()], (path, method) =>
      method === 'POST' && path.endsWith('/check-in') ? { ok: true, status: 201, data: {} } : undefined,
    );
    render(<TodayPanel call={call} organizationId="o1" branchId="b1" clinicName="عيادة النور" />);

    fireEvent.click(await screen.findByRole('button', { name: 'وصل' }));

    expect(await screen.findByText('اتسجل وصول محمد علي.')).toBeInTheDocument();
    expect(calls.some((c) => c.path.endsWith('/bk1/check-in') && c.method === 'POST')).toBe(true);
    expect(calls.filter((c) => c.path.includes('/day?date=')).length).toBeGreaterThan(1);
  });

  it('records a no-show only after the desk confirms it', async () => {
    const { call, calls } = makeCall([booking()], (path, method) =>
      method === 'POST' && path.endsWith('/no-show') ? { ok: true, status: 201, data: {} } : undefined,
    );
    render(<TodayPanel call={call} organizationId="o1" branchId="b1" clinicName="عيادة النور" />);

    fireEvent.click(await screen.findByRole('button', { name: 'لم يحضر' }));
    expect(await screen.findByText('تسجيل إن محمد علي ماحضرش؟')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'أيوة، ماحضرش' }));

    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/bk1/no-show'))).toBe(true));
  });

  it('says why a no-show was refused instead of leaving the tap silent', async () => {
    // The server refuses a no-show more than an hour before the appointment. The desk used to read «مينفعش تسجل الغياب
    // للحجز ده» with no reason, which reads like a permission problem rather than «too early».
    const { call } = makeCall([booking()], (path, method) =>
      method === 'POST' && path.endsWith('/no-show')
        ? { ok: false, status: 409, data: { message: 'Visit has not started yet' } }
        : undefined,
    );
    render(<TodayPanel call={call} organizationId="o1" branchId="b1" clinicName="عيادة النور" />);

    fireEvent.click(await screen.findByRole('button', { name: 'لم يحضر' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، ماحضرش' }));

    expect(await screen.findByText('مينفعش تسجل الغياب قبل ميعاد الحجز بأكتر من ساعة.')).toBeInTheDocument();
  });

  it('offers a call link and a WhatsApp reminder written for the clinic phone', async () => {
    const { call } = makeCall([booking()]);
    render(<TodayPanel call={call} organizationId="o1" branchId="b1" clinicName="عيادة النور" />);

    const callLink = await screen.findByRole('link', { name: 'اتصل' });
    expect(callLink.getAttribute('href')).toBe('tel:+201004419520');
    const reminder = screen.getByRole('link', { name: 'تذكير' });
    const href = reminder.getAttribute('href') ?? '';
    expect(href.startsWith('https://wa.me/201004419520?text=')).toBe(true);
    expect(decodeURIComponent(href)).toContain('MTB-1234567890');
    expect(decodeURIComponent(href)).toContain('عيادة النور');
  });

  it('says the day is empty instead of showing an empty list', async () => {
    const { call } = makeCall([]);
    render(<TodayPanel call={call} organizationId="o1" branchId="b1" clinicName="عيادة النور" />);
    expect(await screen.findByRole('heading', { name: 'مفيش حجوزات في اليوم ده' })).toBeInTheDocument();
  });

  it('does not call the day empty when the one booking on it is the next patient', async () => {
    // The next patient is lifted out of the list, so the list underneath is empty on a day that has a booking. The
    // day is not empty, and telling the desk it was sent it looking for a booking that was on the screen.
    const { call } = makeCall([booking()]);
    render(<TodayPanel call={call} organizationId="o1" branchId="b1" clinicName="عيادة النور" />);

    expect(await screen.findByText(/الجاي: محمد علي/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'مفيش حجوزات في اليوم ده' })).not.toBeInTheDocument();
  });

  it('confirms a request from the day screen without leaving it', async () => {
    const slot = { id: 'sl1', startsAt: inTwoHours(), capacity: 1, bookedCount: 0, status: 'OPEN' };
    const { call, calls } = makeCall(
      [booking({ status: 'PENDING', confirmedStartAt: null, preferredStartAt: inTwoHours() })],
      (path, method) => {
        if (path.includes('/schedule/slots')) return { ok: true, status: 200, data: [slot] as unknown as Record<string, unknown> };
        if (method === 'POST' && path.endsWith('/confirm')) return { ok: true, status: 201, data: {} };
        return undefined;
      },
    );
    render(<TodayPanel call={call} organizationId="o1" branchId="b1" clinicName="عيادة النور" canConfirm />);

    // A request waiting for a time has the one action the desk needs, on the screen it is already looking at.
    fireEvent.click(await screen.findByRole('button', { name: 'تأكيد' }));
    const pick = await screen.findByRole('button', {
      name: new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }).format(
        new Date(slot.startsAt),
      ),
    });
    expect(calls.some((c) => c.path.includes('/services/sv1/schedule/slots'))).toBe(true);

    fireEvent.click(pick);

    expect(await screen.findByText('اتأكد حجز محمد علي.')).toBeInTheDocument();
    expect(calls.some((c) => c.path.endsWith('/bk1/confirm') && c.method === 'POST')).toBe(true);
  });

  it('leaves the confirm action out for a role that cannot confirm', async () => {
    const { call } = makeCall([booking({ status: 'PENDING', confirmedStartAt: null, preferredStartAt: inTwoHours() })]);
    render(<TodayPanel call={call} organizationId="o1" branchId="b1" clinicName="عيادة النور" />);

    expect(await screen.findByText('محمد علي')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تأكيد' })).not.toBeInTheDocument();
  });

  it('loads the day the desk picks from the strip', async () => {
    const { call, calls } = makeCall([booking()]);
    render(<TodayPanel call={call} organizationId="o1" branchId="b1" clinicName="عيادة النور" />);
    await screen.findByText(/الجاي: محمد علي/);

    fireEvent.click(screen.getByRole('button', { name: 'بكرة' }));

    const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
    await waitFor(() => expect(calls.some((c) => c.path.endsWith(`?date=${tomorrow}`))).toBe(true));
    // Tomorrow has no next-patient card: that card is about who is in the waiting room now.
    expect(screen.queryByText(/الجاي:/)).not.toBeInTheDocument();
  });

  it('shows yesterday’s finished visits without a next patient', async () => {
    const { call } = makeCall([
      booking({ id: 'bk9', status: 'COMPLETED', confirmedStartAt: yesterday(), patientNameSnapshot: 'سعاد فتحي' }),
    ]);
    render(<TodayPanel call={call} organizationId="o1" branchId="b1" clinicName="عيادة النور" />);
    await screen.findByText(/1 حجز في اليوم ده/);

    fireEvent.click(screen.getByRole('button', { name: 'إمبارح' }));

    expect(await screen.findByText('سعاد فتحي')).toBeInTheDocument();
    expect(screen.queryByText(/الجاي:/)).not.toBeInTheDocument();
  });
});
