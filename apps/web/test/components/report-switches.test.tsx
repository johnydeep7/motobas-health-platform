import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ReportSwitchesPanel from '../../app/_components/ReportSwitchesPanel';
import ReportsPanel from '../../app/_components/ReportsPanel';

/**
 * The owner's switches over a clinic's reports: a block he switched off is not drawn, and the rest of the screen is
 * untouched. The clinic's numbers are never filtered, only the blocks that show them.
 */
const DAY = {
  date: '2026-12-20',
  hours: [{ hour: 10, bookings: 2 }],
  totals: { bookings: 3, activeBookings: 3, distinctPatients: 2, byStatus: { CONFIRMED: 3 } },
  byBranch: [],
  truncated: false,
  bookings: [
    {
      id: 'b1',
      patientNameSnapshot: 'مريم',
      patientPhoneSnapshot: '01000000000',
      status: 'CONFIRMED',
      mode: 'IN_PERSON',
      confirmedStartAt: '2026-12-20T10:00:00Z',
      preferredStartAt: null,
      operationalNote: null,
      cancellationReason: null,
      createdAt: '2026-12-19T10:00:00Z',
      paymentMethod: 'CASH',
      service: 'كشف',
      doctor: null,
      clinic: { name: 'عيادة' },
      branch: { name: 'فرع' },
      price: null,
      payment: null,
    },
  ],
};
const STATS = {
  from: '2026-11-21',
  to: '2026-12-20',
  totals: { bookings: 10, activeBookings: 9, distinctPatients: 8, returningPatients: 2, newPatients: 6, byStatus: { CONFIRMED: 10 } },
  rates: { cancelPct: 10, noShowPct: 5, expiredPct: 0 },
  daily: [{ date: '2026-12-20', bookings: 3 }],
  weekdays: [{ weekday: 0, name: 'السبت', avgBookings: 2 }],
  hours: [{ hour: 10, bookings: 3 }],
  services: [{ name: 'كشف', bookings: 10, pct: 100 }],
  trendPct: 5,
  peak: { cells: [{ weekday: 0, hour: 10, n: 3 }], max: 3, weekdays: ['السبت'] },
  forecast: { method: 'متوسط آخر ٤ أسابيع', confidence: 'medium', items: [] },
  insights: ['ملاحظة'],
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("a clinic's reports follow the owner's switches", () => {
  const load = async (path: string) =>
    path.includes('day') ? { ok: true, status: 200, data: DAY } : { ok: true, status: 200, data: STATS };

  it('draws every block when nothing is switched off', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ hidden: [] }) })),
    );
    render(<ReportsPanel load={load} base="/reports" />);
    expect(await screen.findByText('إحصائيات وتوقعات')).toBeInTheDocument();
    expect(await screen.findByText(/الخدمات الأكثر حجزا/)).toBeInTheDocument();
    expect(screen.getByText(/توقع الأيام الجاية/)).toBeInTheDocument();
  });

  it('leaves out the blocks he switched off, and keeps the rest', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ hidden: ['forecast', 'services'] }) })),
    );
    render(<ReportsPanel load={load} base="/reports" />);
    expect(await screen.findByText('إحصائيات وتوقعات')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/توقع الأيام الجاية/)).toBeNull());
    expect(screen.queryByText(/الخدمات الأكثر حجزا/)).toBeNull();
    expect(screen.getByText(/أوقات الزحمة/)).toBeInTheDocument();
  });

  it('says so when everything is off instead of drawing an empty screen', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ hidden: ['today', 'stats'] }) })),
    );
    render(<ReportsPanel load={load} base="/reports" />);
    expect(await screen.findByText(/التقارير متقفلة من إدارة الموقع/)).toBeInTheDocument();
  });
});

describe('the panel that sets the switches', () => {
  const keys = [
    { key: 'today', label: 'تقرير اليوم' },
    { key: 'forecast', label: 'توقع الأيام الجاية' },
  ];
  const makeCall = (orgHidden: string[] = []) =>
    vi.fn(async (p: string, method?: string, body?: unknown) => {
      if (p === '/manage/organizations')
        return {
          ok: true,
          status: 200,
          data: [
            { id: 'org-1', name: 'عيادة النور' },
            { id: 'org-2', name: 'معمل الحياة' },
          ],
        };
      if (method === 'PATCH') return { ok: true, status: 200, data: { hidden: (body as { hidden: string[] }).hidden } };
      return { ok: true, status: 200, data: { hidden: p.includes('organization/') ? orgHidden : [], keys } };
    });

  it('lists every report with its switch on, and saves the ones he turned off for every clinic', async () => {
    const call = makeCall();
    render(<ReportSwitchesPanel call={call} />);
    const box = await screen.findByLabelText('توقع الأيام الجاية ظاهر');
    expect((box as HTMLInputElement).checked).toBe(true);
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));
    await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/report-switches', 'PATCH', { hidden: ['forecast'] }));
    expect(await screen.findByText(/مقفولة على كل المؤسسات/)).toBeInTheDocument();
  });

  it('aims the same switches at one clinic when he picks it', async () => {
    const call = makeCall(['peak']);
    render(<ReportSwitchesPanel call={call} />);
    await screen.findByLabelText('توقع الأيام الجاية ظاهر');
    fireEvent.change(screen.getByLabelText('يطبّق على'), { target: { value: 'org-1' } });
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('/manage/report-switches/organization/org-1', 'GET', undefined, expect.any(AbortSignal)),
    );
    expect(await screen.findByText(/بتظبط تقارير «عيادة النور»/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));
    await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/report-switches/organization/org-1', 'PATCH', { hidden: ['peak'] }));
    expect(await screen.findByText(/مقفولة على المكان ده بس/)).toBeInTheDocument();
  });
});
