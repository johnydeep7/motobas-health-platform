import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import TodayPanel from '../../app/_components/TodayPanel';

/**
 * «شاشة اليوم» as reception sees it, with the two kinds of booking side by side.
 *
 * A direct booking is confirmed the moment it is made; a request is not confirmed until the desk accepts it. Both carry a
 * WhatsApp code, and that code verifies the patient's number — it is not what confirms a booking. This holds the two
 * rows reading differently, which is the disagreement the walk-through found: the patient was told «تم تأكيد الحجز»
 * while the desk read «مستني تأكيد».
 */

type Reply = { ok: boolean; status: number; data: Record<string, unknown> };

const direct = {
  id: 'b1',
  publicReference: 'MTB-1111111111',
  patientNameSnapshot: 'منى حسن',
  patientPhoneSnapshot: '+201004419520',
  status: 'CONFIRMED',
  mode: 'DIRECT',
  confirmedStartAt: '2026-12-27T09:00:00.000Z',
  preferredStartAt: null,
  serviceNameAr: 'كشف',
  code: { required: true, status: 'PENDING', expiresAt: '2026-12-27T10:00:00.000Z', attemptsLeft: 3 },
};

const request = {
  ...direct,
  id: 'b2',
  publicReference: 'MTB-2222222222',
  patientNameSnapshot: 'أحمد سعيد',
  status: 'PENDING',
  mode: 'REQUEST',
  confirmedStartAt: null,
  preferredStartAt: '2026-12-27T11:00:00.000Z',
};

const call: (path: string, method?: string, body?: unknown) => Promise<Reply> = async (path) => {
  if (path.includes('/day?date=')) return { ok: true, status: 200, data: { date: '2026-12-27', bookings: [direct, request] } };
  return { ok: true, status: 200, data: {} };
};

describe('the day screen with a confirmed booking and a request', () => {
  it('says which one is confirmed and which one still waits, and names the code for what it is', async () => {
    render(<TodayPanel call={call} organizationId="o1" branchId="b1" clinicName="عيادة النور" canConfirm />);

    await waitFor(() => expect(screen.getByText(/أكواد تحقق من المريض/)).toBeInTheDocument());
    const confirmedRow = document.querySelector('[data-code-booking="b1"]') as HTMLElement;
    const requestRow = document.querySelector('[data-code-booking="b2"]') as HTMLElement;
    expect(confirmedRow).not.toBeNull();
    expect(requestRow).not.toBeNull();

    // The confirmed one says so; the request says it is still a request.
    expect(within(confirmedRow).getByText(/الحجز مؤكد/)).toBeInTheDocument();
    expect(within(requestRow).getByText(/طلب لسه بيتأكد/)).toBeInTheDocument();
    // Neither row claims the booking is waiting for confirmation.
    expect(confirmedRow.textContent ?? '').not.toContain('مستني تأكيد');
  });
});
