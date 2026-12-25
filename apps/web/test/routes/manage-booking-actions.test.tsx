import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ManageBookingPage from '../../app/manage-booking/page';
import { mockFetch, urls } from '../helpers/fetch';

const token = 'a'.repeat(32);
const confirmed = {
  publicReference: 'MTB-1234567890',
  status: 'CONFIRMED',
  mode: 'DIRECT',
  createdAt: '2026-12-06T20:00:00Z',
  confirmedStartAt: '2026-12-07T08:00:00Z',
  confirmedEndAt: '2026-12-07T08:30:00Z',
  preferredStartAt: null,
  cancellationReason: null,
  paymentMethod: 'ONLINE',
  payment: { status: 'PAID', amountCents: 15000 },
  service: {
    id: 's1',
    name: 'كشف باطنة',
    doctorName: 'سارة',
    clinicName: 'عيادة النور',
    clinicPhone: '01004419520',
    address: 'شارع الجمهورية',
  },
};

function openBooking() {
  window.history.replaceState(null, '', `/manage-booking#r=MTB-1234567890&t=${token}`);
}

describe('manage booking: moving and cancelling', () => {
  it('offers the free slots and moves the booking onto one', async () => {
    openBooking();
    const api = mockFetch((url, init) => {
      if (url.includes('/bookings/manage/lookup')) return { body: confirmed };
      if (url.includes('/directory/services/s1/slots')) return { body: { items: [{ id: 'sl9', startsAt: '2026-12-09T09:00:00Z' }] } };
      if (url.includes('/bookings/manage/reschedule') && init?.method === 'POST') return { body: { ok: true } };
      return undefined;
    });
    render(<ManageBookingPage />);
    await screen.findByRole('heading', { name: 'تفاصيل الحجز' });

    fireEvent.click(screen.getByRole('button', { name: 'غيّر الميعاد' }));
    fireEvent.click((await screen.findAllByRole('button', { name: /[٠-٩]/ }))[0]);

    expect(await screen.findByText('تم تغيير الميعاد.')).toBeInTheDocument();
    const reschedule = api.calls.find((c) => c.url.includes('/reschedule'));
    expect(JSON.parse(String(reschedule?.init?.body))).toMatchObject({
      publicReference: 'MTB-1234567890',
      manageToken: token,
      slotId: 'sl9',
    });
  });

  it('says so when the next days have no free slot', async () => {
    openBooking();
    mockFetch((url) => {
      if (url.includes('/bookings/manage/lookup')) return { body: confirmed };
      if (url.includes('/directory/services/s1/slots')) return { body: { items: [] } };
      return undefined;
    });
    render(<ManageBookingPage />);
    await screen.findByRole('heading', { name: 'تفاصيل الحجز' });
    fireEvent.click(screen.getByRole('button', { name: 'غيّر الميعاد' }));
    expect(await screen.findByText('لا توجد مواعيد متاحة في الأيام القادمة. تواصل مع العيادة.')).toBeInTheDocument();
  });

  it('explains the clinic cutoff and gives the clinic number', async () => {
    openBooking();
    mockFetch((url, init) => {
      if (url.includes('/bookings/manage/lookup')) return { body: confirmed };
      if (url.includes('/directory/services/s1/slots')) return { body: { items: [{ id: 'sl9', startsAt: '2026-12-09T09:00:00Z' }] } };
      if (url.includes('/bookings/manage/reschedule') && init?.method === 'POST')
        return { status: 409, body: { code: 'TOO_LATE_TO_CHANGE', clinicPhone: '01004419520' } };
      return undefined;
    });
    render(<ManageBookingPage />);
    await screen.findByRole('heading', { name: 'تفاصيل الحجز' });
    fireEvent.click(screen.getByRole('button', { name: 'غيّر الميعاد' }));
    fireEvent.click((await screen.findAllByRole('button', { name: /[٠-٩]/ }))[0]);
    expect(
      await screen.findByText('الإلغاء أو تغيير الميعاد من الموقع بيقفل قبل الزيارة. تواصل مع العيادة على 01004419520.'),
    ).toBeInTheDocument();
  });

  it("shows the server's Arabic reason when a late cancel is refused", async () => {
    openBooking();
    const reason = 'الإلغاء أو تغيير الميعاد من الموقع بيقفل قبل الزيارة بساعتين. كلم العيادة على 01004419520.';
    mockFetch((url, init) => {
      if (url.includes('/bookings/manage/lookup')) return { body: confirmed };
      if (url.includes('/bookings/manage/cancel') && init?.method === 'POST')
        return { status: 409, body: { code: 'TOO_LATE_TO_CHANGE', message: reason } };
      return undefined;
    });
    render(<ManageBookingPage />);
    await screen.findByRole('heading', { name: 'تفاصيل الحجز' });
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء الحجز' }));
    fireEvent.click(await screen.findByRole('button', { name: 'نعم، ألغِ الحجز' }));
    expect(await screen.findByText(reason)).toBeInTheDocument();
  });

  it("closes the cancel door before the press when the clinic's window has passed", async () => {
    openBooking();
    mockFetch((url) => {
      if (url.includes('/bookings/manage/lookup'))
        return {
          body: {
            ...confirmed,
            cancellation: {
              cutoffHours: 2,
              closesAt: '2026-12-09T07:00:00.000Z',
              canCancel: false,
              reasonAr: 'الإلغاء أو تغيير الميعاد من الموقع بيقفل قبل الزيارة بساعتين. كلم العيادة على 01004419520.',
            },
          },
        };
      return undefined;
    });
    render(<ManageBookingPage />);
    await screen.findByRole('heading', { name: 'تفاصيل الحجز' });
    expect(await screen.findByText(/بيقفل قبل الزيارة بساعتين/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'إلغاء الحجز' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'غيّر الميعاد' })).toBeNull();
  });

  it('asks for a second confirmation before cancelling, then cancels', async () => {
    openBooking();
    const api = mockFetch((url, init) => {
      if (url.includes('/bookings/manage/lookup')) return { body: confirmed };
      if (url.includes('/bookings/manage/cancel') && init?.method === 'POST') return { body: { ok: true } };
      return undefined;
    });
    render(<ManageBookingPage />);
    await screen.findByRole('heading', { name: 'تفاصيل الحجز' });

    fireEvent.click(screen.getByRole('button', { name: 'إلغاء الحجز' }));
    expect(screen.getByText('هل أنت متأكد من إلغاء الحجز؟ لا يمكن التراجع عن الإلغاء.')).toBeInTheDocument();
    expect(urls(api.calls).some((u) => u.includes('/cancel'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'لا، احتفظ بالحجز' }));
    expect(screen.queryByText('هل أنت متأكد من إلغاء الحجز؟ لا يمكن التراجع عن الإلغاء.')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'إلغاء الحجز' }));
    fireEvent.click(screen.getByRole('button', { name: 'نعم، ألغِ الحجز' }));
    expect(await screen.findByText('أُلغي الحجز.')).toBeInTheDocument();
    const cancel = api.calls.find((c) => c.url.includes('/cancel'));
    expect(JSON.parse(String(cancel?.init?.body))).toMatchObject({ publicReference: 'MTB-1234567890', manageToken: token });
  });

  it('shows the clinic message when the cancel is refused', async () => {
    openBooking();
    mockFetch((url, init) => {
      if (url.includes('/bookings/manage/lookup')) return { body: confirmed };
      if (url.includes('/bookings/manage/cancel') && init?.method === 'POST')
        return { status: 409, body: { message: 'الحجز فات ميعاده، كلم العيادة.' } };
      return undefined;
    });
    render(<ManageBookingPage />);
    await screen.findByRole('heading', { name: 'تفاصيل الحجز' });
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء الحجز' }));
    fireEvent.click(screen.getByRole('button', { name: 'نعم، ألغِ الحجز' }));
    expect(await screen.findByText('الحجز فات ميعاده، كلم العيادة.')).toBeInTheDocument();
  });

  it('looks a booking up from the typed reference and token', async () => {
    window.history.replaceState(null, '', '/manage-booking');
    const api = mockFetch((url) => (url.includes('/bookings/manage/lookup') ? { body: confirmed } : undefined));
    render(<ManageBookingPage />);

    fireEvent.change(screen.getByLabelText('رقم الحجز'), { target: { value: 'MTB-1234567890' } });
    fireEvent.change(screen.getByLabelText('رمز إدارة الحجز'), { target: { value: token } });
    fireEvent.click(screen.getByRole('button', { name: 'عرض حالة الحجز' }));

    expect(await screen.findByRole('heading', { name: 'تفاصيل الحجز' })).toBeInTheDocument();
    expect(screen.getByText('مدفوع إلكترونيًا (١٥٠ جنيه)')).toBeInTheDocument();
    expect(api.calls.some((c) => c.url.includes('/lookup'))).toBe(true);
  });

  it('says where the two fields come from, in the same words as the home card', () => {
    window.history.replaceState(null, '', '/manage-booking');
    mockFetch(() => undefined);
    render(<ManageBookingPage />);

    const intro = screen.getByText(/صفحة تأكيد الحجز/);
    expect(intro).toHaveTextContent('رقم الحجز يبدأ بـ MTB-');
    expect(intro).toHaveTextContent('رمز الإدارة');
    expect(intro).not.toHaveTextContent('رمز المتابعة');
    expect(intro).toHaveTextContent('فلا يكفي الرقم وحده');
    expect(screen.getByLabelText('رمز إدارة الحجز')).toHaveAttribute('placeholder', 'الرمز من صفحة التأكيد');
  });

  it('keeps the management token out of the URL it navigates to', async () => {
    openBooking();
    mockFetch((url) => (url.includes('/bookings/manage/lookup') ? { body: confirmed } : undefined));
    render(<ManageBookingPage />);
    await screen.findByRole('heading', { name: 'تفاصيل الحجز' });
    await waitFor(() => expect(window.location.hash).toContain('t='));
    expect(screen.queryByText(token)).not.toBeInTheDocument();
  });

  it('tells the patient the lookup failed without leaking which half was wrong', async () => {
    window.history.replaceState(null, '', '/manage-booking');
    mockFetch((url) => (url.includes('/bookings/manage/lookup') ? { status: 404, body: {} } : undefined));
    render(<ManageBookingPage />);
    fireEvent.change(screen.getByLabelText('رقم الحجز'), { target: { value: 'MTB-0000000000' } });
    fireEvent.change(screen.getByLabelText('رمز إدارة الحجز'), { target: { value: token } });
    fireEvent.click(screen.getByRole('button', { name: 'عرض حالة الحجز' }));
    expect(await screen.findByText('لم نتمكن من العثور على الحجز. راجع رقم الحجز ورمز الإدارة.')).toBeInTheDocument();
  });
});

describe('manage booking: the page keeps itself current', () => {
  it('re-reads the booking every ten seconds, so a code the clinic confirmed shows without a reload', async () => {
    openBooking();
    let codeStatus = 'PENDING';
    const api = mockFetch((url) => {
      if (url.includes('/bookings/manage/lookup')) return { body: { ...confirmed, code: { required: true, status: codeStatus } } };
      if (url.includes('/bookings/manage/visits')) return { body: { visits: [] } };
      return undefined;
    });
    vi.useFakeTimers();
    try {
      render(<ManageBookingPage />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      await waitFor(() => expect(screen.getByRole('heading', { name: 'تفاصيل الحجز' })).toBeInTheDocument());
      const lookups = () => api.calls.filter((c) => c.url.includes('/bookings/manage/lookup')).length;
      const before = lookups();
      codeStatus = 'VERIFIED';
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      await waitFor(() => expect(lookups()).toBeGreaterThan(before));
      await waitFor(() => expect(screen.getByText(/اتأكد عند العيادة/)).toBeInTheDocument());
    } finally {
      vi.useRealTimers();
    }
  });
});
