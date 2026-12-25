import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import BookingCodesPanel from '../../app/_components/BookingCodesPanel';

/**
 * «كود واتساب للحجز» in the owner's panel: the switch, the words, the limits and the last day's counts, all written from
 * here. The component is driven by the `call` it is given, so these tests are the panel's own behaviour, not the API's.
 */
const settings = {
  isOpen: false,
  messageTemplate: 'كود {code} لحجز {reference}',
  messageDefault: 'تأكيد حجز {reference}: الكود {code}',
  messageIsDefault: false,
  ttlMinutes: 10,
  ttlIsDefault: true,
  maxAttempts: 5,
  attemptsIsDefault: true,
  receivingPhone: null,
  placeholders: [
    { key: '{code}', labelAr: 'الكود' },
    { key: '{reference}', labelAr: 'رقم الحجز' },
  ],
  limits: { ttlMinutesMin: 2, ttlMinutesMax: 120, attemptsMin: 1, attemptsMax: 20, messageMax: 600 },
  stats: { last24h: { PENDING: 1, VERIFIED: 2, REJECTED: 0, EXPIRED: 0 }, pendingNow: 1 },
};

const reads = () => ({ ok: true, status: 200, data: settings });

describe('the WhatsApp code section of the admin panel', () => {
  it('says the switch is off, shows the counts, and saves the settings it was given', async () => {
    const call = vi.fn(async (path: string, method?: string) => {
      if (!method) return reads();
      if (path.endsWith('/preview')) return { ok: true, status: 200, data: { message: 'كود 482913 لحجز MTB-1' } };
      return { ok: true, status: 200, data: { ...settings, changed: 1 } };
    });
    render(<BookingCodesPanel call={call} />);
    await waitFor(() => expect(screen.getByText(/المفتاح: مقفول/)).toBeInTheDocument());
    expect(screen.getByText(/مستني 1/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'شوف الرسالة زي ما المريض هيبعتها' }));
    await waitFor(() => expect(screen.getByText('كود 482913 لحجز MTB-1')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'احفظ الإعدادات' }));
    await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/booking-codes', 'PATCH', expect.anything()));
  });

  it('asks before opening the switch, and flips it through the same endpoint the other switches use', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const call = vi.fn(async (path: string, method?: string) => {
      if (!method) return reads();
      return { ok: true, status: 200, data: { ...settings, isOpen: true } };
    });
    render(<BookingCodesPanel call={call} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'افتح المفتاح' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'افتح المفتاح' }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('/manage/features/BOOKING_WHATSAPP_CODE', 'PATCH', expect.objectContaining({ enabled: true })),
    );
    expect(confirm).toHaveBeenCalled();
    confirm.mockRestore();
  });
});
