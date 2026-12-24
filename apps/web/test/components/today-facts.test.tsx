import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TodayPanel from '../../app/_components/TodayPanel';

/**
 * «شاشة اليوم»: the two facts the desk writes while the patient stands in front of it.
 *
 * The panel is given the same `call` the real screen gets, so the test reads the request the panel actually makes -
 * the path, the method and the body - rather than trusting that a control exists on the page.
 */
type Reply = { ok?: boolean; status?: number; data?: unknown };
type Route = { match: string; method?: string; reply: Reply };

function fakeCall(routes: Route[]) {
  const calls: Array<{ path: string; method: string; body?: unknown }> = [];
  const call = async (path: string, method = 'GET', body?: unknown) => {
    calls.push({ path, method, body });
    const hit = routes.find((r) => path.includes(r.match) && (!r.method || r.method === method));
    const entry = hit?.reply ?? {};
    const status = entry.status ?? 200;
    return { ok: entry.ok ?? status < 400, status, data: (entry.data ?? {}) as Record<string, unknown> };
  };
  return { call, calls };
}

const booking = (over: Record<string, unknown> = {}) => ({
  id: 'b1',
  publicReference: 'MTB-AAA111',
  patientNameSnapshot: 'منى حسن',
  patientPhoneSnapshot: '+201000000001',
  status: 'CONFIRMED',
  mode: 'DIRECT',
  preferredStartAt: null,
  confirmedStartAt: '2026-12-24T09:00:00Z',
  branchServiceId: 's1',
  service: 'كشف باطنة',
  doctor: 'سارة أحمد',
  birthDate: null,
  gender: null,
  ...over,
});

describe('the desk writing birth date and sex on the day', () => {
  it('shows the two fields on the row and says quietly that the sex is missing', async () => {
    const { call } = fakeCall([{ match: '/branches/br1/day', reply: { data: { bookings: [booking()] } } }]);
    render(<TodayPanel call={call} organizationId="o1" branchId="br1" clinicName="عيادة النور" canConfirm factsOpen />);
    expect(await screen.findByLabelText('تاريخ الميلاد')).toBeInTheDocument();
    expect(screen.getByLabelText('النوع')).toBeInTheDocument();
    expect(screen.getByText('النوع ناقص')).toBeInTheDocument();
  });

  it('saves the birth date on the change itself, on that visit', async () => {
    const { call, calls } = fakeCall([
      { match: '/branches/br1/day', reply: { data: { bookings: [booking()] } } },
      { match: '/b1/patient-details', method: 'PATCH', reply: { data: { birthDate: '1985-07-14', gender: null } } },
    ]);
    render(<TodayPanel call={call} organizationId="o1" branchId="br1" clinicName="عيادة النور" canConfirm factsOpen />);
    fireEvent.change(await screen.findByLabelText('تاريخ الميلاد'), { target: { value: '1985-07-14' } });
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    const patch = calls.find((c) => c.method === 'PATCH');
    expect(patch?.path).toContain('/b1/patient-details');
    expect(patch?.body).toEqual({ birthDate: '1985-07-14' });
  });

  it('saves the sex, and stops asking for it once it is there', async () => {
    const { call, calls } = fakeCall([
      { match: '/branches/br1/day', reply: { data: { bookings: [booking({ gender: 'FEMALE' })] } } },
      { match: '/b1/patient-details', method: 'PATCH', reply: { data: { birthDate: null, gender: 'MALE' } } },
    ]);
    render(<TodayPanel call={call} organizationId="o1" branchId="br1" clinicName="عيادة النور" canConfirm factsOpen />);
    expect(screen.queryByText('النوع ناقص')).not.toBeInTheDocument();
    fireEvent.change(await screen.findByLabelText('النوع'), { target: { value: 'MALE' } });
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ gender: 'MALE' });
  });

  it('shows what the server refused instead of pretending the write happened', async () => {
    const { call } = fakeCall([
      { match: '/branches/br1/day', reply: { data: { bookings: [booking()] } } },
      {
        match: '/b1/patient-details',
        method: 'PATCH',
        reply: { status: 403, ok: false, data: { message: 'تسجيل تاريخ الميلاد والنوع متوقف لحد ما قرار الموافقة يخلص.' } },
      },
    ]);
    render(<TodayPanel call={call} organizationId="o1" branchId="br1" clinicName="عيادة النور" canConfirm factsOpen />);
    fireEvent.change(await screen.findByLabelText('النوع'), { target: { value: 'FEMALE' } });
    expect(await screen.findByText(/تسجيل تاريخ الميلاد والنوع متوقف/)).toBeInTheDocument();
  });
});

describe('the two facts while the platform has them closed', () => {
  it('does not offer a field the server would refuse', async () => {
    const { call } = fakeCall([{ match: '/day', reply: { data: { bookings: [booking()], totals: {} } } }]);
    render(<TodayPanel call={call} organizationId="o1" branchId="br1" clinicName="عيادة النور" canConfirm />);

    // The next patient is the card on top, so the name sits inside «الجاي: …» rather than on its own.
    await screen.findByText(/منى حسن/);
    expect(screen.queryByText('تاريخ الميلاد')).not.toBeInTheDocument();
    expect(screen.queryByText('النوع ناقص')).not.toBeInTheDocument();
  });
});
