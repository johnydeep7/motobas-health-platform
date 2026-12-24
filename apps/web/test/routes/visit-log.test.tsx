import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ManageBookingPage from '../../app/manage-booking/page';
import DoctorMePage from '../../app/staff/me/page';
import { mockFetch } from '../helpers/fetch';

const token = 'a'.repeat(32);

/** The booking the patient opened, in the shape the lookup returns it. */
const booking = {
  publicReference: 'MTB-1234567890',
  status: 'COMPLETED',
  mode: 'DIRECT',
  createdAt: '2026-12-06T20:00:00Z',
  confirmedStartAt: '2026-12-07T08:00:00Z',
  confirmedEndAt: '2026-12-07T08:30:00Z',
  preferredStartAt: null,
  cancellationReason: null,
  paymentMethod: 'CASH_AT_CLINIC',
  payment: null,
  service: {
    id: 's1',
    name: 'كشف باطنة',
    doctorName: 'سارة',
    clinicName: 'عيادة النور',
    clinicPhone: '01004419520',
    address: 'شارع الجمهورية',
  },
};

const openBooking = () => window.history.replaceState(null, '', `/manage-booking#r=MTB-1234567890&t=${token}`);

/** The log answers with the one visit the opened booking is: another booking on the same phone is never in it. */
const visits = {
  count: 1,
  visits: [
    {
      publicReference: 'MTB-1234567890',
      status: 'COMPLETED',
      mode: 'DIRECT',
      at: '2026-12-07T08:00:00Z',
      clinicName: 'عيادة النور',
      serviceName: 'كشف باطنة',
      doctorName: 'سارة أحمد',
      price: 150,
      currency: 'EGP',
      note: { body: 'التهاب بسيط في الحلق، مضاد حيوي ٥ أيام.', updatedAt: '2026-12-07T09:00:00Z' },
    },
  ],
};

describe("the patient's visit log on the tracking page", () => {
  it("shows the one visit the booking opened, with its doctor's note", async () => {
    openBooking();
    mockFetch((url) => {
      if (url.includes('/bookings/manage/lookup')) return { body: booking };
      if (url.includes('/bookings/manage/visits')) return { body: visits };
      return undefined;
    });
    render(<ManageBookingPage />);

    expect(await screen.findByRole('heading', { name: 'زيارتك' })).toBeInTheDocument();
    expect((await screen.findAllByText(/مضاد حيوي/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/ملاحظة الدكتور/).length).toBeGreaterThan(0);
    // The section carries the visit's own facts, not only the note.
    expect(screen.getAllByText(/كشف باطنة/).length).toBeGreaterThan(0);
    // And it promises nothing wider: the page says it shows this visit, not the phone number's bookings.
    expect(screen.getByText(/بتعرض الزيارة دي بس/)).toBeInTheDocument();
  });

  it('draws no log at all when the owner has the switch off', async () => {
    openBooking();
    mockFetch((url) => {
      if (url.includes('/bookings/manage/lookup')) return { body: booking };
      // With the switch off the API answers 404, which is not an error the patient should see.
      if (url.includes('/bookings/manage/visits')) return { status: 404, body: {} };
      return undefined;
    });
    render(<ManageBookingPage />);

    await screen.findByRole('heading', { name: 'تفاصيل الحجز' });
    expect(screen.queryByRole('heading', { name: 'زيارتك' })).toBeNull();
  });
});

describe("the doctor's notes on his own visits", () => {
  const me = {
    id: 'd1',
    fullName: 'سارة أحمد',
    professionalBio: null,
    photoUrl: null,
    defaultAppointmentMinutes: 20,
    verification: 'VERIFIED',
    specialties: [{ specialty: { nameAr: 'باطنة' } }],
    services: [],
    upcomingSlots: [],
  };
  const summary = {
    date: '2026-12-15',
    doctor: { id: 'd1', fullName: 'سارة أحمد', photoUrl: null, verification: 'VERIFIED', specialties: ['باطنة'], branches: [] },
    today: { bookings: 0, completed: 0, remaining: 0, items: [] },
    numbers: {
      windowDays: 30,
      today: { booked: 0, completed: 0 },
      week: { completed: 0, revenue: 0 },
      month: { booked: 0, completed: 0, cancelled: 0, noShow: 0, distinctPatients: 0, returningPatients: 0, revenue: 0 },
      income: { basis: 'PER_VISIT', sharePercent: null, completedVisits: 0, revenue: 0, amount: 0, unitPrice: null, averagePrice: null },
    },
    patients: [],
    reviews: { count: 0, average: null, items: [] },
  };
  const pastVisit = {
    id: 'bk2',
    publicReference: 'MTB-BBB222',
    patientName: 'أحمد محمود',
    phoneTail: '456',
    status: 'COMPLETED',
    mode: 'DIRECT',
    time: '2026-12-15T10:00:00Z',
    checkedIn: false,
    service: 'كشف باطنة',
    branch: 'الفرع الرئيسي',
    note: null,
    noteUpdatedAt: null,
  };

  const doctorApi = (
    past: unknown[],
    overrides: (url: string, init?: RequestInit) => { status?: number; body?: unknown } | undefined = () => undefined,
  ) =>
    mockFetch((url, init) => {
      const override = overrides(url, init);
      if (override) return override;
      if (url.endsWith('/auth/me'))
        return {
          body: {
            csrfToken: 'c',
            user: { memberships: [{ organizationId: 'o1', branchId: 'b1', role: 'DOCTOR', organization: { name: 'عيادة النور' } }] },
          },
        };
      if (url.includes('/me/doctor/bookings?filter=past')) return { body: { count: past.length, bookings: past } };
      if (url.endsWith('/me/doctor/summary')) return { body: summary };
      if (url.endsWith('/me/doctor')) return { body: me };
      return undefined;
    });

  it('writes a note on a visit that already happened', async () => {
    const api = doctorApi([pastVisit], (url, init) =>
      init?.method === 'PUT' && url.includes('/me/doctor/bookings/bk2/note') ? { body: { id: 'n1' } } : undefined,
    );
    render(<DoctorMePage />);

    expect(await screen.findByRole('heading', { name: 'ملاحظات الزيارات' })).toBeInTheDocument();
    expect(screen.getByText('لسه مفيش ملاحظة على الزيارة دي.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'اكتب ملاحظة' }));
    fireEvent.change(screen.getByLabelText('ملاحظتك على الزيارة'), { target: { value: 'حالة مستقرة، متابعة بعد أسبوع.' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الملاحظة' }));

    await waitFor(() =>
      expect(api.calls.some((c) => c.init?.method === 'PUT' && c.url.includes('/me/doctor/bookings/bk2/note'))).toBe(true),
    );
    const put = api.calls.find((c) => c.init?.method === 'PUT');
    // The tag is part of the note's body now: a doctor who picked none sends null, which is what the note keeps.
    expect(JSON.parse(String(put?.init?.body))).toEqual({ text: 'حالة مستقرة، متابعة بعد أسبوع.', diagnosisTagId: null });
  });

  it('shows the note he already wrote, and lets him take it back', async () => {
    const api = doctorApi([{ ...pastVisit, note: 'التهاب بسيط في الحلق.', noteUpdatedAt: '2026-12-15T11:00:00Z' }], (url, init) =>
      init?.method === 'DELETE' && url.includes('/me/doctor/bookings/bk2/note') ? { body: { cleared: true } } : undefined,
    );
    render(<DoctorMePage />);

    expect((await screen.findAllByText(/التهاب بسيط في الحلق/)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'عدّل الملاحظة' }));
    fireEvent.click(screen.getByRole('button', { name: 'امسح الملاحظة' }));

    await waitFor(() =>
      expect(api.calls.some((c) => c.init?.method === 'DELETE' && c.url.includes('/me/doctor/bookings/bk2/note'))).toBe(true),
    );
  });

  it('draws nothing when the switch is off, because the list comes back empty', async () => {
    doctorApi([]);
    render(<DoctorMePage />);

    await screen.findByText('أرقامك');
    expect(screen.queryByRole('heading', { name: 'ملاحظات الزيارات' })).toBeNull();
  });
});
