import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { WHATSAPP_TEMPLATE_DEFAULTS } from '@motobas/contracts';
import TodayPanel from '../../app/_components/TodayPanel';

// «واتساب» على شاشة اليوم: زرار التأكيد والتذكير بيفتحوا واتساب العيادة بالرسالة مكتوبة من قوالب اللوحة، مش من نص
// مكتوب جوه الشاشة.

vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async () => 'data:image/png;base64,AAAA') } }));

type Reply = { ok: boolean; status: number; data: Record<string, unknown> };
const ok = (data: unknown): Reply => ({ ok: true, status: 200, data: data as Record<string, unknown> });
const cairoKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d);

const booking = (over: Record<string, unknown> = {}) => ({
  id: 'bk1',
  publicReference: 'MTB-1',
  patientNameSnapshot: 'منى',
  patientPhoneSnapshot: '01012345678',
  status: 'CONFIRMED',
  mode: 'DIRECT',
  preferredStartAt: null,
  confirmedStartAt: new Date(Date.now() + 3_600_000).toISOString(),
  branchServiceId: 'svc1',
  service: 'كشف',
  doctor: null,
  ...over,
});

const call = vi.fn(async (path: string): Promise<Reply> => {
  if (path.includes('/day?date='))
    return ok({ date: cairoKey(new Date()), totals: { bookings: 1, activeBookings: 1 }, bookings: [booking()] });
  return { ok: false, status: 404, data: {} };
});

afterEach(() => {
  vi.restoreAllMocks();
});

const templates = {
  ...WHATSAPP_TEMPLATE_DEFAULTS,
  deskConfirm: ['أهلاً {name}، حجزك في {clinic} اتأكد.', 'رقم الحجز: {reference}', 'الميعاد: {when}', 'للاستفسار: {phone}'].join('\n'),
  deskReminder: ['تذكير بميعادك في {clinic}.', 'رقم الحجز: {reference}'].join('\n'),
};

describe('the desk sends its WhatsApp messages from the panel templates', () => {
  it('offers a confirmation on a confirmed booking, with the patient and the number already written', async () => {
    const { container } = render(
      <TodayPanel call={call} organizationId="o1" branchId="b1" clinicName="عيادة النور" clinicPhone="01004419520" whatsapp={templates} />,
    );
    await screen.findByText(/MTB-1/);
    const confirm = container.querySelector('[data-wa-confirm]') as HTMLAnchorElement;
    expect(confirm).toBeTruthy();
    expect(confirm.textContent).toContain('ابعت تأكيد واتساب');
    expect(confirm.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/201012345678\?text=/);
    const text = decodeURIComponent((confirm.getAttribute('href') ?? '').split('?text=')[1]);
    expect(text).toContain('أهلاً منى');
    expect(text).toContain('عيادة النور');
    expect(text).toContain('رقم الحجز: MTB-1');
    expect(text).toContain('للاستفسار: 0100 441 9520');
  });

  it('keeps the reminder on the same number and the panel words', async () => {
    const { container } = render(
      <TodayPanel call={call} organizationId="o1" branchId="b1" clinicName="عيادة النور" whatsapp={templates} />,
    );
    await screen.findByText(/MTB-1/);
    const remind = container.querySelector('[data-wa-remind]') as HTMLAnchorElement;
    const text = decodeURIComponent((remind.getAttribute('href') ?? '').split('?text=')[1]);
    expect(text).toBe('تذكير بميعادك في عيادة النور.\nرقم الحجز: MTB-1');
  });

  it('does not offer a confirmation on a request the clinic has not confirmed yet', async () => {
    const pending = vi.fn(async (path: string): Promise<Reply> => {
      if (path.includes('/day?date='))
        return ok({
          date: cairoKey(new Date()),
          totals: { bookings: 1, activeBookings: 1 },
          bookings: [
            booking({ status: 'PENDING', confirmedStartAt: null, preferredStartAt: new Date(Date.now() + 86_400_000).toISOString() }),
          ],
        });
      return { ok: false, status: 404, data: {} };
    });
    const { container } = render(
      <TodayPanel call={pending} organizationId="o1" branchId="b1" clinicName="عيادة النور" whatsapp={templates} />,
    );
    await screen.findByText(/MTB-1/);
    expect(container.querySelector('[data-wa-confirm]')).toBeNull();
  });
});
