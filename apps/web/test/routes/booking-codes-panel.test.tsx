import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
      if (!method || method === 'GET') return reads();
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
      if (!method || method === 'GET') return reads();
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

  it('lists the codes still waiting, so the owner sees them without the day screen', async () => {
    const call = vi.fn(async () => ({
      ok: true,
      status: 200,
      data: {
        ...settings,
        isOpen: true,
        awaiting: [
          {
            bookingId: 'b-1',
            reference: 'MTB-81C21A3998',
            patientName: 'مريض منتظر',
            patientPhone: '+201555000124',
            clinic: 'عيادة د. منى',
            branch: 'الفرع الرئيسي',
            service: 'كشف عام',
            when: new Date(Date.now() + 3600_000).toISOString(),
            expiresAt: new Date(Date.now() + 8 * 60_000).toISOString(),
            expired: false,
            lockedOut: false,
            attemptsLeft: 5,
            bookingStatus: 'CONFIRMED',
          },
          {
            bookingId: 'b-2',
            reference: 'MTB-EXPIRED01',
            patientName: 'مريض انتهى',
            patientPhone: '+201555000125',
            clinic: 'عيادة د. منى',
            branch: 'الفرع الرئيسي',
            service: 'كشف عام',
            when: new Date(Date.now() + 7200_000).toISOString(),
            expiresAt: new Date(Date.now() - 60_000).toISOString(),
            expired: true,
            lockedOut: false,
            attemptsLeft: 5,
            bookingStatus: 'CONFIRMED',
          },
        ],
      },
    }));
    render(<BookingCodesPanel call={call} />);
    await waitFor(() => expect(screen.getByText('أكواد تحقق مستنية من العملاء (2)')).toBeInTheDocument());
    expect(screen.getByText('MTB-81C21A3998')).toBeInTheDocument();
    expect(screen.getByText('MTB-EXPIRED01')).toBeInTheDocument();
    expect(screen.getByText('انتهى')).toBeInTheDocument();
    // Arabic counts its minutes properly: 8 reads «٨ دقايق», not «8 دقيقة».
    expect(screen.getByText('٨ دقايق')).toBeInTheDocument();
    // The digits were never stored, so the panel cannot print them — and says so instead of pretending.
    expect(screen.getByText(/الأرقام مش متخزنة عندنا/)).toBeInTheDocument();

    // On a phone each waiting booking becomes a card: the reference leads it and every other cell names its column.
    const table = screen.getByRole('table');
    expect(table).toHaveClass('table-cards');
    expect(table.parentElement).toHaveClass('table-cards-wrap');
    const row = within(table)
      .getAllByRole('row')
      .find((r) => within(r).queryByText('MTB-81C21A3998'))!;
    const cells = within(row).getAllByRole('cell');
    expect(cells).toHaveLength(7);
    expect(cells[0]).toHaveAttribute('data-card-title');
    expect(cells.map((c) => c.getAttribute('data-label'))).toEqual([
      null,
      'المريض',
      'التليفون',
      'العيادة',
      'الميعاد',
      'الكود بيخلص',
      'الحالة',
    ]);
  });

  it('says there is nothing waiting when the list is empty', async () => {
    const call = vi.fn(async () => ({ ok: true, status: 200, data: { ...settings, awaiting: [] } }));
    render(<BookingCodesPanel call={call} />);
    await waitFor(() => expect(screen.getByText('مفيش أكواد تحقق مستنية دلوقتي.')).toBeInTheDocument());
  });
});
