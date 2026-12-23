import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import ClinicProfilePanel from '../../app/_components/ClinicProfilePanel';
import ServicesPanel from '../../app/_components/ServicesPanel';
import SchedulePanel from '../../app/_components/SchedulePanel';
import PhoneBookingPanel from '../../app/_components/PhoneBookingPanel';
import PaymentsPanel from '../../app/_components/PaymentsPanel';
import AdminOverview from '../../app/_components/AdminOverview';
import AdminPaymentsDirectory from '../../app/_components/AdminPaymentsDirectory';
import ReportsPanel from '../../app/_components/ReportsPanel';

const failing = () => vi.fn(async () => ({ ok: false, status: 500, data: {} }));

describe('clinic panels', () => {
  it('tells the manager the profile could not be loaded instead of throwing', async () => {
    render(<ClinicProfilePanel call={failing()} organizationId="o1" branchId="b1" />);
    expect(await screen.findByText('مقدرناش نحمّل بيانات العيادة.')).toBeInTheDocument();
  });

  it('lists the clinic services and marks the ones waiting for admin activation', async () => {
    const call = vi.fn(async () => ({
      ok: true,
      status: 200,
      data: [{ id: 's1', name: 'كشف باطنة', doctor: 'أحمد', bookingMode: 'DIRECT', durationMinutes: 30, price: 100, isActive: false }],
    }));
    render(<ServicesPanel call={call} organizationId="o1" branchId="b1" />);
    expect(await screen.findByText('كشف باطنة')).toBeInTheDocument();
    expect(screen.getByText('(مستنية تفعيل الإدارة)')).toBeInTheDocument();
  });

  it('refuses a service name that is too short before calling the API', async () => {
    const call = vi.fn(async () => ({ ok: true, status: 200, data: [] }));
    render(<ServicesPanel call={call} organizationId="o1" branchId="b1" />);
    await screen.findByText('مفيش خدمات لسه. ضيف أول خدمة تحت.');

    fireEvent.change(screen.getByLabelText('اسم الخدمة'), { target: { value: 'أ' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    expect(await screen.findByText('اكتب اسم الخدمة.')).toBeInTheDocument();
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('waits before removing a working day, and the day stays listed until the toast closes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const call = vi.fn(async (path: string, method?: string) => {
      if (path.includes('/schedule/rules') && method === 'DELETE') return { ok: true, status: 200, data: {} };
      if (path.includes('/schedule/rules'))
        return { ok: true, status: 200, data: [{ id: 'r1', weekday: 0, startTime: '09:00', endTime: '17:00', isActive: true }] };
      if (path.endsWith('/services'))
        return { ok: true, status: 200, data: [{ id: 's1', name: 'كشف', doctor: null, bookingMode: 'DIRECT', durationMinutes: 30 }] };
      return { ok: true, status: 200, data: {} };
    });
    render(<SchedulePanel call={call} organizationId="o1" branchId="b1" />);

    const removeBtn = await screen.findByRole('button', { name: 'حذف' });
    fireEvent.click(removeBtn);

    // Nothing has been sent yet, the day is still on the page, and the toast offers the way back.
    expect(call.mock.calls.some(([, method]) => method === 'DELETE')).toBe(false);
    expect(screen.getByRole('status')).toHaveTextContent('الأحد من 09:00 هيتشال بعد لحظات.');
    fireEvent.click(screen.getByRole('button', { name: 'تراجع' }));
    await act(async () => {
      vi.advanceTimersByTime(20000);
    });
    expect(call.mock.calls.some(([, method]) => method === 'DELETE')).toBe(false);
    expect(screen.getByText(/الأحد: من 09:00/)).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('asks the manager to pick a branch when the schedule cannot load', async () => {
    render(<SchedulePanel call={failing()} organizationId="o1" branchId="b1" />);
    expect(await screen.findByText('اختار فرع معين الأول.')).toBeInTheDocument();
  });

  it('says there is no phone-bookable service instead of showing an empty form', async () => {
    render(<PhoneBookingPanel call={failing()} organizationId="o1" branchId="b1" onDone={() => undefined} />);
    expect(await screen.findByText('مفيش خدمات بحجز مباشر في الفرع ده.')).toBeInTheDocument();
  });

  it('shows where the money goes on the payments panel', async () => {
    const call = vi.fn(async () => ({
      ok: true,
      status: 200,
      data: {
        providerMode: 'clinic',
        destination: 'CLINIC',
        platformAccountAvailable: false,
        configured: true,
        canTakeOnline: true,
        account: null,
        services: [],
      },
    }));
    render(<PaymentsPanel call={call} organizationId="o1" />);
    expect(await screen.findByText('حساب العيادة نفسها')).toBeInTheDocument();
  });
});

describe('admin panels', () => {
  it('reports that the platform numbers failed to load', async () => {
    render(<AdminOverview call={failing()} />);
    expect(await screen.findByText('مقدرناش نحمّل الأرقام.')).toBeInTheDocument();
  });

  it('offers both payment destinations and the directory review queue', async () => {
    render(<AdminPaymentsDirectory call={failing()} />);
    expect(screen.getByRole('button', { name: 'وجهة الدفع الأونلاين' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'أماكن (غير مؤكد)' })).toBeInTheDocument();
  });

  it('reports a failed day report rather than an empty one', async () => {
    render(<ReportsPanel load={async () => ({ ok: false, data: {} })} base="/reports" />);
    expect(await screen.findByText('مقدرناش نحمّل حجوزات اليوم (أو دورك مش بيسمح).')).toBeInTheDocument();
  });
});
