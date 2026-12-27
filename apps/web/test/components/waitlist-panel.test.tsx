import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import WaitlistPanel from '../../app/_components/WaitlistPanel';

/**
 * «قايمة الانتظار» في لوحة الاستقبال: the list the desk answers «أنا مسجل في القايمة» from, and the one action it needs
 * there — taking the held time for a patient who answered on the phone instead of the browser.
 */
const calls: { path: string; method: string }[] = [];
let listReply: { ok: boolean; data: Record<string, unknown> };
let claimReply: { ok: boolean; data: Record<string, unknown> };

const row = {
  id: 'entry-1',
  dayKey: '2026-12-28',
  patientName: 'منى',
  patientPhone: '+201000000002',
  status: 'OFFERED',
  createdAt: '2026-12-27T04:00:00.000Z',
  offeredAt: '2026-12-27T05:00:00.000Z',
  offer: { id: 'offer-1', expiresAt: '2026-12-27T05:15:00.000Z', startsAt: '2026-12-28T09:00:00.000Z' },
  doctorName: 'د. سامي',
  serviceName: 'كشف',
  branchName: 'الفرع',
};

beforeEach(() => {
  calls.length = 0;
  listReply = { ok: true, data: { items: [row] } };
  claimReply = { ok: true, data: { publicReference: 'MTB-ABC123' } };
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}')),
  );
});

const call = async (path: string, method = 'GET') => {
  calls.push({ path, method });
  return path.includes('/claim') ? claimReply : listReply;
};

describe('the clinic waiting list', () => {
  it('shows who is waiting, and the time that is being held for them', async () => {
    render(<WaitlistPanel call={call} organizationId="org-1" branchId="br-1" />);
    expect(await screen.findByText('منى')).toBeInTheDocument();
    expect(screen.getByText(/محجوز له لحد/)).toBeInTheDocument();
    expect(screen.getByText(/د\. سامي/)).toBeInTheDocument();
  });

  it('takes the held time for the patient, and says which booking it became', async () => {
    const onChanged = vi.fn();
    render(<WaitlistPanel call={call} organizationId="org-1" branchId="br-1" onChanged={onChanged} />);
    fireEvent.click(await screen.findByRole('button', { name: 'خد الميعاد للمريض' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/offer-1/claim') && c.method === 'POST')).toBe(true));
    expect(await screen.findByRole('status')).toHaveTextContent('MTB-ABC123');
    expect(onChanged).toHaveBeenCalled();
  });

  it('says the time ran out instead of pretending it was taken', async () => {
    claimReply = { ok: false, data: { code: 'WAITLIST_OFFER_CLOSED' } };
    render(<WaitlistPanel call={call} organizationId="org-1" branchId="br-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'خد الميعاد للمريض' }));
    expect(await screen.findByRole('status')).toHaveTextContent('الميعاد ده خلص وقته');
  });

  it('says the list is empty when nobody is waiting', async () => {
    listReply = { ok: true, data: { items: [] } };
    render(<WaitlistPanel call={call} organizationId="org-1" branchId="br-1" />);
    expect(await screen.findByText('مفيش حد في القايمة دلوقتي.')).toBeInTheDocument();
  });
});
