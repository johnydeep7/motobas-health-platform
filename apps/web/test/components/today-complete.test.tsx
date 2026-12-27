import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TodayPanel from '../../app/_components/TodayPanel';

/**
 * «تمت الزيارة»: the desk closes a visit.
 *
 * The report counts finished visits only, so a clinic that works from the desk alone could never fill it while this
 * action lived only in the doctor's screen. The panel is given the same `call` the real screen gets, so these tests
 * read the request the panel actually makes.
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
  status: 'CHECKED_IN',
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

describe('the desk closing a visit', () => {
  it('offers the action on an arrived visit and on a confirmed one', async () => {
    const { call } = fakeCall([
      { match: '/branches/br1/day', reply: { data: { bookings: [booking(), booking({ id: 'b2', patientNameSnapshot: 'سامي' })] } } },
    ]);
    render(<TodayPanel call={call} organizationId="o1" branchId="br1" clinicName="عيادة النور" canConfirm />);
    expect(await screen.findAllByRole('button', { name: 'تمت الزيارة' })).toHaveLength(2);
  });

  it('does not offer it on a booking that never happened', async () => {
    const { call } = fakeCall([{ match: '/branches/br1/day', reply: { data: { bookings: [booking({ status: 'PENDING' })] } } }]);
    render(<TodayPanel call={call} organizationId="o1" branchId="br1" clinicName="عيادة النور" canConfirm />);
    await screen.findByText('منى حسن');
    expect(screen.queryByRole('button', { name: 'تمت الزيارة' })).not.toBeInTheDocument();
  });

  it('asks first, then posts the close and says it was recorded', async () => {
    const { call, calls } = fakeCall([
      { match: '/branches/br1/day', reply: { data: { bookings: [booking()] } } },
      { match: '/b1/complete', method: 'POST', reply: { data: { id: 'b1', status: 'COMPLETED' } } },
    ]);
    render(<TodayPanel call={call} organizationId="o1" branchId="br1" clinicName="عيادة النور" canConfirm />);
    fireEvent.click(await screen.findByRole('button', { name: 'تمت الزيارة' }));
    // Nothing is posted until the page's own question is answered.
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، خلصت' }));

    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.path).toBe('/bookings/organizations/o1/branches/br1/b1/complete');
    expect(await screen.findByText(/اتسجلت زيارة منى حسن خلصت/)).toBeInTheDocument();
  });

  it('does nothing when the desk changes its mind', async () => {
    const { call, calls } = fakeCall([{ match: '/branches/br1/day', reply: { data: { bookings: [booking()] } } }]);
    render(<TodayPanel call={call} organizationId="o1" branchId="br1" clinicName="عيادة النور" canConfirm />);
    fireEvent.click(await screen.findByRole('button', { name: 'تمت الزيارة' }));
    fireEvent.click(await screen.findByRole('button', { name: 'سيبها' }));
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('tells the desk which rule it hit when the server refuses', async () => {
    const { call } = fakeCall([
      { match: '/branches/br1/day', reply: { data: { bookings: [booking()] } } },
      { match: '/b1/complete', method: 'POST', reply: { status: 409, data: { message: 'Only confirmed bookings can be closed' } } },
    ]);
    render(<TodayPanel call={call} organizationId="o1" branchId="br1" clinicName="عيادة النور" canConfirm />);
    fireEvent.click(await screen.findByRole('button', { name: 'تمت الزيارة' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، خلصت' }));
    expect(await screen.findByText(/مينفعش تنهي الزيارة دي/)).toBeInTheDocument();
  });
});
