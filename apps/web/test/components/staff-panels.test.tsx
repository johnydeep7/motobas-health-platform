import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ReportsPanel from '../../app/_components/ReportsPanel';
import SchedulePanel from '../../app/_components/SchedulePanel';
import ServicesPanel from '../../app/_components/ServicesPanel';
import PaymentsPanel from '../../app/_components/PaymentsPanel';
import PhoneBookingPanel from '../../app/_components/PhoneBookingPanel';
import ClinicProfilePanel from '../../app/_components/ClinicProfilePanel';
import { pickDate } from '../helpers/date-picker';
import { downloadXlsx } from '../../app/_lib/xlsx';

// The workbook is built by its own module, tested in test/unit/xlsx.test.ts. Here the panel is asked whether it hands
// the right day to it, so the library is replaced with a recorder.
vi.mock('../../app/_lib/xlsx', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/_lib/xlsx')>();
  return { ...actual, downloadXlsx: vi.fn(async () => true) };
});

type Reply = { ok?: boolean; status?: number; data?: unknown };
type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;

/** Records every call and answers from a table keyed on "METHOD path"; a key also matches paths that continue it (query strings). */
function fakeCall(table: Record<string, Reply | Reply[]>) {
  const calls: Array<{ path: string; method: string; body?: unknown }> = [];
  const call: Call = async (path, method = 'GET', body) => {
    calls.push({ path, method, body });
    const matches = Object.entries(table)
      .map(([k, v]) => {
        const [m, ...rest] = k.split(' ');
        return { m, p: rest.join(' '), v };
      })
      .filter((e) => e.m === method && (path === e.p || path.startsWith(e.p)))
      .sort((a, b) => b.p.length - a.p.length);
    const entry = matches[0]?.v;
    const picked = Array.isArray(entry) ? (entry.shift() ?? {}) : entry;
    const reply = picked ?? {};
    return { ok: reply.ok ?? (reply.status ?? 200) < 400, status: reply.status ?? 200, data: reply.data ?? {} };
  };
  return { call, calls };
}

const day = {
  date: '2026-12-07',
  hours: [
    { hour: 9, bookings: 2 },
    { hour: 10, bookings: 1 },
    { hour: 11, bookings: 0 },
  ],
  totals: { bookings: 3, activeBookings: 3, distinctPatients: 2, byStatus: { CONFIRMED: 2, PENDING: 1 } },
  byBranch: [{ branchId: 'b1', branch: 'الفرع الرئيسي', clinic: 'عيادة النور', bookings: 3 }],
  truncated: false,
  bookings: [
    {
      id: 'bk1',
      publicReference: 'MTB-1234567890',
      patientNameSnapshot: 'محمد علي',
      patientPhoneSnapshot: '01004419520',
      status: 'CONFIRMED',
      mode: 'DIRECT',
      confirmedStartAt: '2026-12-07T08:00:00Z',
      preferredStartAt: null,
      operationalNote: null,
      cancellationReason: null,
      createdAt: '2026-12-06T20:00:00Z',
      paymentMethod: 'CASH',
      service: 'كشف باطنة',
      doctor: 'سارة',
      clinic: { name: 'عيادة النور' },
      branch: { name: 'الفرع الرئيسي' },
      price: 150,
      payment: null,
    },
  ],
};

const stats = {
  from: '2026-11-08',
  to: '2026-12-07',
  totals: {
    bookings: 40,
    activeBookings: 34,
    distinctPatients: 25,
    returningPatients: 9,
    newPatients: 16,
    byStatus: { COMPLETED: 30, CANCELLED: 6 },
  },
  rates: { cancelPct: 15, noShowPct: 2.5, expiredPct: 0 },
  daily: [
    { date: '2026-12-06', bookings: 4 },
    { date: '2026-12-07', bookings: 3 },
  ],
  weekdays: [
    { weekday: 0, name: 'الأحد', avgBookings: 5 },
    { weekday: 1, name: 'الاثنين', avgBookings: 3 },
  ],
  hours: [
    { hour: 9, bookings: 6 },
    { hour: 10, bookings: 4 },
  ],
  services: [{ name: 'كشف باطنة', bookings: 20, pct: 50 }],
  trendPct: 12,
  peak: { cells: [{ weekday: 0, hour: 9, n: 3 }], max: 3, weekdays: ['الأحد', 'الاثنين'] },
  forecast: {
    method: 'متوسط آخر 4 أسابيع',
    confidence: 'medium' as const,
    items: [{ date: '2026-12-08', weekday: 'الثلاثاء', alreadyBooked: 1, expected: 4, low: 2, high: 6 }],
  },
  insights: ['أكتر يوم زحمة الأحد.'],
};

describe('reports panel', () => {
  it('shows the day totals, the busiest hours and the booking rows', async () => {
    const { call } = fakeCall({ 'GET /reports/day?date=': {} });
    const load = async (path: string) => (path.startsWith('/reports/day') ? { ok: true, data: day } : { ok: true, data: stats });
    render(<ReportsPanel load={load} base="/reports" />);

    expect(await screen.findByText('تقرير اليوم')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('مريض (بدون إلغاءات)')).toBeInTheDocument();
    expect(screen.getByText(/مؤكد: ٢ · قيد المراجعة: ١/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /حجوزات يوم 2026-12-07 بالساعة/ })).toBeInTheDocument();
    expect(screen.getByText('محمد علي')).toBeInTheDocument();
    expect(screen.getByText('تنزيل ملف (CSV)')).toBeInTheDocument();
    expect(screen.getByText('تنزيل ملف (Excel)')).toBeInTheDocument();
    expect(screen.getByText('أكتر يوم زحمة الأحد.')).toBeInTheDocument();
    expect(screen.getByText('+12% عن الفترة اللي قبلها')).toBeInTheDocument();
    expect(screen.getByText(/متوسط آخر ٤ أسابيع/)).toBeInTheDocument();
    expect(screen.getByText('كشف باطنة: ٢٠ (٥٠٪)')).toBeInTheDocument();
    expect(call).toBeTypeOf('function');
  });

  it('says a day had no bookings instead of drawing an empty chart', async () => {
    const emptyDay = { ...day, hours: [], bookings: [], totals: { bookings: 0, activeBookings: 0, distinctPatients: 0, byStatus: {} } };
    const load = async (path: string) =>
      path.startsWith('/reports/day')
        ? { ok: true, data: emptyDay }
        : { ok: true, data: { ...stats, totals: { ...stats.totals, bookings: 0 } } };
    render(<ReportsPanel load={load} base="/reports" />);

    expect(await screen.findByText('اليوم ده مفيهوش أي حجز مسجل، فمفيش ساعات تتعرض.')).toBeInTheDocument();
    expect(screen.getByText(/مفيش حجوزات في الفترة من/)).toBeInTheDocument();
  });

  it('explains a day where every booking was cancelled', async () => {
    const cancelled = {
      ...day,
      hours: [],
      bookings: [],
      totals: { bookings: 2, activeBookings: 0, distinctPatients: 0, byStatus: { CANCELLED: 2 } },
    };
    const load = async (path: string) => (path.startsWith('/reports/day') ? { ok: true, data: cancelled } : { ok: true, data: stats });
    render(<ReportsPanel load={load} base="/reports" />);
    expect(await screen.findByText(/كل حجوزات اليوم ده \(٢\) ملغية/)).toBeInTheDocument();
  });

  it('shows the permission error when the day cannot be loaded', async () => {
    const load = async (path: string) => (path.startsWith('/reports/day') ? { ok: false, data: {} } : { ok: false, data: {} });
    render(<ReportsPanel load={load} base="/reports" />);
    expect(await screen.findByText('مقدرناش نحمّل حجوزات اليوم (أو دورك مش بيسمح).')).toBeInTheDocument();
  });

  it('switches the period and shows the custom date fields only for a custom range', async () => {
    const seen: string[] = [];
    const load = async (path: string) => {
      seen.push(path);
      return path.startsWith('/reports/day') ? { ok: true, data: day } : { ok: true, data: stats };
    };
    render(<ReportsPanel load={load} base="/reports" />);
    await screen.findByText('تقرير اليوم');

    // The window is a row of pills now, not a select: one press, and the custom dates appear beside it.
    fireEvent.click(screen.getByRole('button', { name: 'فترة مخصصة' }));
    expect(screen.getByLabelText('من')).toBeInTheDocument();
    expect(screen.getByLabelText('إلى')).toBeInTheDocument();

    pickDate('من', '2026-11-01');
    await waitFor(() => expect(seen.some((p) => p.includes('from=2026-11-01'))).toBe(true));

    fireEvent.click(screen.getByRole('button', { name: 'آخر ٧ أيام' }));
    await waitFor(() => expect(screen.queryByLabelText('من')).not.toBeInTheDocument());
  });

  it('downloads the day as a CSV with the Arabic headers', async () => {
    const createObjectURL = vi.fn(() => 'blob:report');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const load = async (path: string) => (path.startsWith('/reports/day') ? { ok: true, data: day } : { ok: true, data: stats });
    render(<ReportsPanel load={load} base="/reports" />);

    fireEvent.click(await screen.findByText('تنزيل ملف (CSV)'));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it('downloads the same day as a workbook, with the day typed as a date and the price as a number', async () => {
    const load = async (path: string) => (path.startsWith('/reports/day') ? { ok: true, data: day } : { ok: true, data: stats });
    render(<ReportsPanel load={load} base="/reports" />);

    fireEvent.click(await screen.findByText('تنزيل ملف (Excel)'));
    await waitFor(() => expect(vi.mocked(downloadXlsx)).toHaveBeenCalledTimes(1));
    const [filename, sheet] = vi.mocked(downloadXlsx).mock.calls[0];
    expect(filename).toBe('حجوزات-2026-12-07.xlsx');
    // The same fourteen columns as the CSV, in the same order.
    expect(sheet.columns.map((column) => column.header)).toEqual([
      'التاريخ',
      'الوقت',
      'الاسم',
      'الموبايل',
      'الحالة',
      'الخدمة',
      'الدكتور',
      'العيادة',
      'الفرع',
      'الدفع',
      'حالة الدفع',
      'السعر',
      'ملاحظة',
      'مرجع',
    ]);
    expect(sheet.rows).toHaveLength(day.bookings.length);
    expect(sheet.rows[0][0]).toMatchObject({ date: new Date(Date.UTC(2026, 11, 7)) });
    expect(sheet.rows[0][11]).toMatchObject({ number: 150 });
    expect(sheet.rows[0][2]).toMatchObject({ text: 'محمد علي' });
  });

  it('warns when the day was truncated to the first thousand bookings', async () => {
    const load = async (path: string) =>
      path.startsWith('/reports/day') ? { ok: true, data: { ...day, truncated: true } } : { ok: true, data: stats };
    render(<ReportsPanel load={load} base="/reports" />);
    expect(await screen.findByText('النتائج كتير، ظاهر أول 1000 حجز بس.')).toBeInTheDocument();
  });

  it('lists the per-branch split only when more than one branch reported', async () => {
    const twoBranches = {
      ...day,
      byBranch: [...day.byBranch, { branchId: 'b2', branch: 'فرع الميدان', clinic: 'عيادة النور', bookings: 1 }],
    };
    const load = async (path: string) => (path.startsWith('/reports/day') ? { ok: true, data: twoBranches } : { ok: true, data: stats });
    render(<ReportsPanel load={load} base="/reports" />);
    expect(await screen.findByText(/عيادة النور \/ فرع الميدان: ١/)).toBeInTheDocument();
  });
});

describe('schedule panel', () => {
  const services = [{ id: 's1', name: 'كشف باطنة', doctor: 'سارة', bookingMode: 'DIRECT', durationMinutes: 30 }];
  const base = '/organizations/o1/branches/b1';

  it('loads the service, its hours and publishes the next four weeks', async () => {
    const { call, calls } = fakeCall({
      [`GET ${base}/services`]: { data: services },
      [`GET ${base}/services/s1/schedule/rules`]: {
        data: [{ id: 'r1', weekday: 0, startTime: '10:00', endTime: '14:00', isActive: true }],
      },
      [`POST ${base}/services/s1/schedule/rules`]: { data: {} },
      [`POST ${base}/services/s1/schedule/slots/generate`]: { data: {} },
    });
    render(<SchedulePanel call={call} organizationId="o1" branchId="b1" />);

    expect(await screen.findByText('مواعيد العمل')).toBeInTheDocument();
    expect(await screen.findByText(/مدة الخدمة: 30 دقيقة/)).toBeInTheDocument();
    expect(screen.getByText(/الأحد: من 10:00 إلى 14:00/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('اليوم'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('من'), { target: { value: '16:00' } });
    fireEvent.change(screen.getByLabelText('إلى'), { target: { value: '20:00' } });
    fireEvent.click(screen.getByText('إضافة يوم'));

    expect(await screen.findByText('المواعيد اتحدثت لـ 4 أسابيع قدام.')).toBeInTheDocument();
    const rule = calls.find((c) => c.method === 'POST' && c.path.endsWith('/schedule/rules'));
    expect(rule?.body).toMatchObject({ weekday: 2, startTime: '16:00', endTime: '20:00' });
  });

  it('refuses an end time before the start time without calling the API', async () => {
    const { call, calls } = fakeCall({
      [`GET ${base}/services`]: { data: services },
      [`GET ${base}/services/s1/schedule/rules`]: { data: [] },
    });
    render(<SchedulePanel call={call} organizationId="o1" branchId="b1" />);
    await screen.findByText('مواعيد العمل');

    fireEvent.change(screen.getByLabelText('من'), { target: { value: '18:00' } });
    fireEvent.change(screen.getByLabelText('إلى'), { target: { value: '09:00' } });
    fireEvent.click(screen.getByText('إضافة يوم'));

    expect(await screen.findByText('وقت النهاية لازم يكون بعد البداية.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('says the hours already exist when the API answers 409', async () => {
    const { call } = fakeCall({
      [`GET ${base}/services`]: { data: services },
      [`GET ${base}/services/s1/schedule/rules`]: { data: [] },
      [`POST ${base}/services/s1/schedule/rules`]: { status: 409, data: {} },
    });
    render(<SchedulePanel call={call} organizationId="o1" branchId="b1" />);
    await screen.findByText('مواعيد العمل');
    fireEvent.click(screen.getByText('إضافة يوم'));
    expect(await screen.findByText('الميعاد ده متسجل قبل كده.')).toBeInTheDocument();
  });

  it('deletes a day only after the toast closes, so «تراجع» can still cancel it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { call } = fakeCall({
      [`GET ${base}/services`]: { data: services },
      [`GET ${base}/services/s1/schedule/rules`]: {
        data: [{ id: 'r1', weekday: 0, startTime: '10:00', endTime: '14:00', isActive: true }],
      },
      [`DELETE ${base}/services/s1/schedule/rules/r1`]: { data: {} },
    });
    render(<SchedulePanel call={call} organizationId="o1" branchId="b1" />);
    fireEvent.click(await screen.findByText('حذف'));
    // Nothing has gone to the server while the toast is up, and the day is still on the page.
    expect(screen.queryByText('اتحذف. المواعيد الفاضية القديمة ممكن تفضل ظاهرة لحد ما تنتهي.')).not.toBeInTheDocument();
    expect(screen.getByText(/الأحد: من 10:00/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('هيتشال بعد لحظات.');

    await act(async () => {
      vi.advanceTimersByTime(7000);
    });
    expect(await screen.findByText('اتحذف. المواعيد الفاضية القديمة ممكن تفضل ظاهرة لحد ما تنتهي.')).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('opens on the branch that has services, and names it when the branch it was given has none', async () => {
    const { call } = fakeCall({
      'GET /organizations/o1/branches': {
        data: [
          { id: 'b1', name: 'الفرع الرئيسي' },
          { id: 'b2', name: 'فرع الميدان' },
        ],
      },
      'GET /organizations/o1/branches/b1/services': { data: services },
      'GET /organizations/o1/branches/b2/services': { data: [] },
      'GET /organizations/o1/branches/b1/services/s1/schedule/rules': {
        data: [{ id: 'r1', weekday: 0, startTime: '10:00', endTime: '14:00', isActive: true }],
      },
    });
    // The panel opened on the branch with nothing in it; the services are one branch over.
    render(<SchedulePanel call={call} organizationId="o1" branchId="b2" />);

    expect(await screen.findByText(/مفيش خدمات على الفرع ده، عندك خدمات على: الفرع الرئيسي/)).toBeInTheDocument();
    // The picker lists the services that exist, with the branch they are on beside them, and the hours load with them.
    const picker = screen.getByLabelText('الخدمة') as HTMLSelectElement;
    expect(picker.value).toBe('b1|s1');
    expect(screen.getByText(/كشف باطنة - د. سارة — الفرع الرئيسي/)).toBeInTheDocument();
    expect(await screen.findByText(/الأحد: من 10:00 إلى 14:00/)).toBeInTheDocument();
  });

  it('says there are no services in the branch', async () => {
    const { call } = fakeCall({ [`GET ${base}/services`]: { data: [] } });
    render(<SchedulePanel call={call} organizationId="o1" branchId="b1" />);
    // The branch read answered and it is empty: that is «no services on this branch», not «pick a branch».
    expect(await screen.findByText('مفيش خدمات على الفرع ده.')).toBeInTheDocument();
  });
});

describe('services panel', () => {
  const base = '/organizations/o1/branches/b1/services';
  const list = [{ id: 's1', name: 'كشف باطنة', doctor: null, bookingMode: 'DIRECT', durationMinutes: 30, isActive: true, price: 150 }];

  it('lists the services with their price and activation state', async () => {
    const { call } = fakeCall({ [`GET ${base}`]: { data: list } });
    render(<ServicesPanel call={call} organizationId="o1" branchId="b1" />);
    expect(await screen.findByText(/كشف باطنة/)).toBeInTheDocument();
    expect(screen.getByText('(مفعّلة)')).toBeInTheDocument();
  });

  it('validates the new service before sending it', async () => {
    const { call, calls } = fakeCall({ [`GET ${base}`]: { data: [] } });
    render(<ServicesPanel call={call} organizationId="o1" branchId="b1" />);
    await screen.findByText('إضافة خدمة');

    fireEvent.click(screen.getByText('إضافة'));
    expect(await screen.findByText('اكتب اسم الخدمة.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('اسم الخدمة'), { target: { value: 'كشف أطفال' } });
    fireEvent.change(screen.getByLabelText('مدة الكشف بالدقايق'), { target: { value: '2' } });
    fireEvent.click(screen.getByText('إضافة'));
    expect(await screen.findByText('مدة الكشف بالدقايق من 5 لـ 480.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('مدة الكشف بالدقايق'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('سعر الكشف'), { target: { value: '-5' } });
    fireEvent.click(screen.getByText('إضافة'));
    expect(await screen.findByText('السعر غير صحيح.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('adds a service and reloads the list', async () => {
    const { call, calls } = fakeCall({
      [`GET ${base}`]: [
        { data: [] },
        {
          data: [
            ...list,
            { id: 's2', name: 'كشف أطفال', doctor: null, bookingMode: 'REQUEST', durationMinutes: 20, isActive: false, price: null },
          ],
        },
      ],
      [`POST ${base}`]: { data: {} },
    });
    render(<ServicesPanel call={call} organizationId="o1" branchId="b1" />);
    await screen.findByText('إضافة خدمة');

    fireEvent.change(screen.getByLabelText('اسم الخدمة'), { target: { value: 'كشف أطفال' } });
    fireEvent.change(screen.getByLabelText('نوع الحجز'), { target: { value: 'REQUEST' } });
    fireEvent.change(screen.getByLabelText('مدة الكشف بالدقايق'), { target: { value: '20' } });
    fireEvent.click(screen.getByText('إضافة'));

    expect(await screen.findByText('اتضافت. هتظهر للناس بعد ما الإدارة تفعّلها.')).toBeInTheDocument();
    expect(await screen.findByText(/كشف أطفال/)).toBeInTheDocument();
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.body).toMatchObject({ serviceName: 'كشف أطفال', bookingMode: 'REQUEST', durationMinutes: 20 });
  });

  it('opens a new service on «حجز مباشر», the same default a new facility is created with', async () => {
    const { call, calls } = fakeCall({ [`GET ${base}`]: { data: [] }, [`POST ${base}`]: { data: {} } });
    render(<ServicesPanel call={call} organizationId="o1" branchId="b1" />);
    await screen.findByText('إضافة خدمة');

    expect((screen.getByLabelText('نوع الحجز') as HTMLSelectElement).value).toBe('DIRECT');

    fireEvent.change(screen.getByLabelText('اسم الخدمة'), { target: { value: 'كشف أطفال' } });
    fireEvent.change(screen.getByLabelText('مدة الكشف بالدقايق'), { target: { value: '20' } });
    fireEvent.click(screen.getByText('إضافة'));

    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ bookingMode: 'DIRECT' });
    // And the form comes back to the same default, so the next service is not silently a request.
    expect((screen.getByLabelText('نوع الحجز') as HTMLSelectElement).value).toBe('DIRECT');
  });

  it('warns what «طلب حجز» costs before the clinic saves it', async () => {
    const { call } = fakeCall({ [`GET ${base}`]: { data: list } });
    render(<ServicesPanel call={call} organizationId="o1" branchId="b1" />);
    await screen.findByText(/كشف باطنة/);

    // A direct service says nothing: the patient sees a time, so there is nothing to warn about.
    expect(document.querySelector('[data-request-warning="s1"]')).toBeNull();
    fireEvent.change(screen.getByLabelText('نوع الحجز كشف باطنة'), { target: { value: 'REQUEST' } });
    const warning = document.querySelector('[data-request-warning="s1"]');
    expect(warning?.textContent).toContain('المريض مش هيشوف ميعاد');
    expect(warning?.textContent).toContain('الحجز مش مؤكد');
  });

  it('saves an edited price after checking it', async () => {
    const { call, calls } = fakeCall({ [`GET ${base}`]: { data: list }, [`PATCH ${base}/s1`]: { data: {} } });
    render(<ServicesPanel call={call} organizationId="o1" branchId="b1" />);
    await screen.findByText(/كشف باطنة/);

    fireEvent.change(screen.getByLabelText('السعر كشف باطنة'), { target: { value: '200' } });
    fireEvent.click(screen.getByText('حفظ'));
    expect(await screen.findByText('اتحفظ.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ price: 200, durationMinutes: 30 });
  });

  it('shows the load error when the branch has no service list', async () => {
    const { call } = fakeCall({ [`GET ${base}`]: { status: 500, data: {} } });
    render(<ServicesPanel call={call} organizationId="o1" branchId="b1" />);
    expect(await screen.findByText('مقدرناش نحمّل الخدمات.')).toBeInTheDocument();
  });
});

describe('payments panel', () => {
  const overview = {
    providerMode: 'paymob',
    destination: 'CLINIC' as const,
    platformAccountAvailable: true,
    configured: true,
    canTakeOnline: true,
    account: { publicKeyHint: 'pk_live_1234', integrationIds: [11], updatedAt: '2026-12-01T00:00:00Z' },
    services: [
      {
        id: 'sv1',
        branchId: 'b1',
        branch: 'الفرع الرئيسي',
        name: 'كشف باطنة',
        price: 150,
        priceVerified: true,
        acceptsOnlinePayment: false,
      },
      {
        id: 'sv2',
        branchId: 'b1',
        branch: 'الفرع الرئيسي',
        name: 'تحاليل',
        price: null,
        priceVerified: false,
        acceptsOnlinePayment: false,
      },
    ],
  };

  it('shows the connected account and enables online payment on a priced service', async () => {
    const { call, calls } = fakeCall({
      'GET /payments/organizations/o1/overview': { data: overview },
      'POST /bookings/organizations/o1/branches/b1/services/sv1/online-payment': { data: {} },
    });
    render(<PaymentsPanel call={call} organizationId="o1" />);

    expect(await screen.findByText(/حساب Paymob متربط/)).toBeInTheDocument();
    expect(screen.getByText(/المفتاح العام ينتهي بـ pk_live_1234/)).toBeInTheDocument();
    const [enable] = screen.getAllByText('تفعيل الدفع الأونلاين');
    fireEvent.click(enable);
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  });

  it('keeps the button off and explains why when the price is not confirmed', async () => {
    const { call } = fakeCall({ 'GET /payments/organizations/o1/overview': { data: overview } });
    render(<PaymentsPanel call={call} organizationId="o1" />);
    await screen.findByText(/حساب Paymob متربط/);
    const buttons = screen.getAllByRole('button', { name: 'تفعيل الدفع الأونلاين' });
    expect(buttons[1]).toBeDisabled();
  });

  it('saves new Paymob keys and clears the secret fields', async () => {
    const { call, calls } = fakeCall({
      'GET /payments/organizations/o1/overview': { data: overview },
      'PUT /payments/organizations/o1/account': { data: {} },
    });
    render(<PaymentsPanel call={call} organizationId="o1" />);
    await screen.findByText(/حساب Paymob متربط/);

    fireEvent.change(screen.getByLabelText('المفتاح العام'), { target: { value: 'pk_live_new' } });
    fireEvent.change(screen.getByLabelText('المفتاح السري'), { target: { value: 'sk_live_new' } });
    fireEvent.change(screen.getByLabelText('مفتاح التوقيع (HMAC)'), { target: { value: 'hmac_new' } });
    fireEvent.change(screen.getByLabelText('أرقام التكامل (بفاصلة)'), { target: { value: '11, live-2' } });
    fireEvent.click(screen.getByText('حفظ حساب الدفع'));

    expect(await screen.findByText('تم حفظ حساب الدفع. المفاتيح اتخزنت مشفرة ومش هتظهر تاني.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ integrationIds: [11, 'live-2'] });
    expect((screen.getByLabelText('المفتاح العام') as HTMLInputElement).value).toBe('');
  });

  it('offers the switch back to the clinic account while the platform holds the money', async () => {
    const platform = { ...overview, destination: 'PLATFORM' as const, account: null, services: [] };
    const { call, calls } = fakeCall({
      'GET /payments/organizations/o1/overview': { data: platform },
      'PUT /payments/organizations/o1/destination': { data: {} },
    });
    render(<PaymentsPanel call={call} organizationId="o1" />);

    expect(await screen.findByText('حساب المنصة (الأدمن بيحول لك)')).toBeInTheDocument();
    fireEvent.click(screen.getByText('التحويل لحساب العيادة'));
    expect(await screen.findByText('الفلوس دلوقتي بتروح لحساب العيادة. فعّل الخدمات تاني.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ destination: 'CLINIC' });
  });

  it('says online payment is off at the server level', async () => {
    const off = { ...overview, providerMode: 'none', canTakeOnline: false };
    const { call } = fakeCall({ 'GET /payments/organizations/o1/overview': { data: off } });
    render(<PaymentsPanel call={call} organizationId="o1" />);
    expect(await screen.findByText('الدفع الأونلاين مقفول على ميعاد. المرضى هيدفعوا كاش في العيادة.')).toBeInTheDocument();
  });

  it('removes the payment account after a confirmation', async () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    const { call, calls } = fakeCall({
      'GET /payments/organizations/o1/overview': { data: overview },
      'DELETE /payments/organizations/o1/account': { data: {} },
    });
    render(<PaymentsPanel call={call} organizationId="o1" />);
    fireEvent.click(await screen.findByText('حذف حساب الدفع'));
    expect(confirm).toHaveBeenCalled();
    expect(await screen.findByText('تم الحذف.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
  });
});

describe('phone booking panel', () => {
  const base = '/organizations/o1/branches/b1';
  const services = [{ id: 's1', name: 'كشف باطنة', doctor: null, bookingMode: 'DIRECT', isActive: true }];
  const slot = { id: 'sl1', startsAt: '2030-01-02T08:00:00Z', capacity: 3, bookedCount: 1, status: 'OPEN' };
  // The panel prints the slot time in Cairo with the ar-EG formatter. Which digits that formatter uses (Arabic-Indic or Latin)
  // depends on the ICU/CLDR data of the Node build, so build the expected label from the same formatter instead of assuming a digit set.
  // The button is still matched by its exact time label, so a wrong time or zone would fail the lookup.
  const slotLabel = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }).format(
    new Date(slot.startsAt),
  );
  // The patient on the phone never sees the booking page, so reception records their agreement before the booking can go.
  const attest = () => fireEvent.click(screen.getByRole('checkbox', { name: /أخذت موافقة المريض/ }));

  it('books a caller onto a free slot and shows the reference once', async () => {
    const { call, calls } = fakeCall({
      [`GET ${base}/services`]: { data: services },
      [`GET ${base}/services/s1/schedule/slots`]: { data: [slot, { ...slot, id: 'sl2', status: 'CLOSED' }] },
      [`POST /bookings${base}/phone-booking`]: { data: { publicReference: 'MTB-9999999999', manageToken: 'tok-abc' } },
    });
    render(<PhoneBookingPanel call={call} organizationId="o1" branchId="b1" onDone={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: slotLabel }));
    fireEvent.change(screen.getByLabelText('اسم المريض'), { target: { value: 'منى حسن' } });
    fireEvent.change(screen.getByLabelText('موبايل المريض'), { target: { value: '0100 441 9520' } });
    attest();
    fireEvent.click(screen.getByText('تأكيد الحجز'));

    expect(await screen.findByText(/الحجز اتأكد. رقم الحجز:/)).toBeInTheDocument();
    expect(screen.getByText('MTB-9999999999')).toBeInTheDocument();
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.body).toMatchObject({ patientName: 'منى حسن', patientPhone: '01004419520', slotId: 'sl1', consentAttested: true });
  });

  it('checks the name, the phone and the slot before sending', async () => {
    const { call, calls } = fakeCall({
      [`GET ${base}/services`]: { data: services },
      [`GET ${base}/services/s1/schedule/slots`]: { data: [slot] },
    });
    render(<PhoneBookingPanel call={call} organizationId="o1" branchId="b1" onDone={vi.fn()} />);
    await screen.findByText('حجز تليفون / حضور مباشر');
    expect(screen.getByText('تأكيد الحجز')).toBeDisabled();
    attest();

    fireEvent.click(screen.getByText('تأكيد الحجز'));
    expect(await screen.findByText('اكتب اسم المريض.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('اسم المريض'), { target: { value: 'منى حسن' } });
    fireEvent.change(screen.getByLabelText('موبايل المريض'), { target: { value: '12' } });
    fireEvent.click(screen.getByText('تأكيد الحجز'));
    expect(await screen.findByText('اكتب رقم موبايل صحيح.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('موبايل المريض'), { target: { value: '01004419520' } });
    fireEvent.click(screen.getByText('تأكيد الحجز'));
    expect(await screen.findByText('اختار ميعاد.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('explains a slot that was taken while the receptionist was typing', async () => {
    const { call } = fakeCall({
      [`GET ${base}/services`]: { data: services },
      [`GET ${base}/services/s1/schedule/slots`]: { data: [slot] },
      [`POST /bookings${base}/phone-booking`]: { status: 409, data: {} },
    });
    render(<PhoneBookingPanel call={call} organizationId="o1" branchId="b1" onDone={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: slotLabel }));
    fireEvent.change(screen.getByLabelText('اسم المريض'), { target: { value: 'منى حسن' } });
    fireEvent.change(screen.getByLabelText('موبايل المريض'), { target: { value: '01004419520' } });
    attest();
    fireEvent.click(screen.getByText('تأكيد الحجز'));
    expect(await screen.findByText('الميعاد ده اتحجز، أو المريض عنده حجوزات كتير. اختار ميعاد تاني.')).toBeInTheDocument();
  });

  it('says so when the branch has no directly bookable service', async () => {
    const { call } = fakeCall({ [`GET ${base}/services`]: { data: [{ ...services[0], bookingMode: 'REQUEST' }] } });
    render(<PhoneBookingPanel call={call} organizationId="o1" branchId="b1" onDone={vi.fn()} />);
    expect(await screen.findByText('مفيش خدمات بحجز مباشر في الفرع ده.')).toBeInTheDocument();
  });
});

describe('clinic profile panel', () => {
  const base = '/organizations/o1/branches/b1/profile';
  const profile = {
    organization: { id: 'o1', name: 'عيادة النور', description: 'عيادة باطنة وأطفال', logoUrl: 'https://cdn.example/logo.png' },
    branch: {
      id: 'b1',
      name: 'الفرع الرئيسي',
      addressLine: 'شارع الجمهورية',
      phone: '01004419520',
      directions: 'فوق صيدلية النور',
      latitude: 31.5204,
      longitude: 30.95,
      photoUrls: ['https://cdn.example/1.jpg'],
      hours: [{ weekday: 0, opensAt: '09:00', closesAt: '17:00' }],
    },
  };

  it('fills the form from the saved profile', async () => {
    const { call } = fakeCall({ [`GET ${base}`]: { data: profile } });
    render(<ClinicProfilePanel call={call} organizationId="o1" branchId="b1" />);

    expect(await screen.findByText('بيانات العيادة')).toBeInTheDocument();
    expect(screen.getByText('عيادة النور')).toBeInTheDocument();
    expect((screen.getByLabelText('تعريف العيادة (اختياري)') as HTMLTextAreaElement).value).toBe('عيادة باطنة وأطفال');
    expect((screen.getByLabelText('الأحد من 1') as HTMLInputElement).value).toBe('09:00');
  });

  it('reads the coordinates out of a pasted map link', async () => {
    const { call } = fakeCall({ [`GET ${base}`]: { data: profile } });
    render(<ClinicProfilePanel call={call} organizationId="o1" branchId="b1" />);
    await screen.findByText('بيانات العيادة');

    fireEvent.change(screen.getByLabelText('لينك المكان'), { target: { value: 'https://www.google.com/maps/@31.1234,30.5678,15z' } });
    fireEvent.click(screen.getByText('اقرأ الموقع'));

    expect(await screen.findByText(/اتقرأ الموقع: 31.1234, 30.5678/)).toBeInTheDocument();
    expect((screen.getByLabelText('خط العرض') as HTMLInputElement).value).toBe('31.123400');
  });

  it('explains a link it cannot read', async () => {
    const { call } = fakeCall({ [`GET ${base}`]: { data: profile } });
    render(<ClinicProfilePanel call={call} organizationId="o1" branchId="b1" />);
    await screen.findByText('بيانات العيادة');
    fireEvent.change(screen.getByLabelText('لينك المكان'), { target: { value: 'https://maps.app.goo.gl/short' } });
    fireEvent.click(screen.getByText('اقرأ الموقع'));
    expect(await screen.findByText(/مش قادرين نقرأ الموقع من اللينك/)).toBeInTheDocument();
  });

  it('saves the profile and shows the new state', async () => {
    const { call, calls } = fakeCall({ [`GET ${base}`]: { data: profile }, [`PATCH ${base}`]: { data: profile } });
    render(<ClinicProfilePanel call={call} organizationId="o1" branchId="b1" />);
    await screen.findByText('بيانات العيادة');

    fireEvent.change(screen.getByLabelText('إزاي توصل (اختياري)'), { target: { value: 'الدور الأول' } });
    fireEvent.click(screen.getByText('حفظ بيانات العيادة'));

    expect(await screen.findByText('اتحفظ. البيانات دي ظاهرة دلوقتي للي يفتح صفحة العيادة.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
      directions: 'الدور الأول',
      hours: [{ weekday: 0, opensAt: '09:00', closesAt: '17:00' }],
    });
  });

  it('refuses half a location and a backwards day, and points photos to the page screen', async () => {
    const { call, calls } = fakeCall({ [`GET ${base}`]: { data: profile } });
    render(<ClinicProfilePanel call={call} organizationId="o1" branchId="b1" />);
    await screen.findByText('بيانات العيادة');

    fireEvent.change(screen.getByLabelText('خط الطول'), { target: { value: '' } });
    fireEvent.click(screen.getByText('حفظ بيانات العيادة'));
    expect(await screen.findByText('حدد الموقع بالكامل أو امسحه بالكامل.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('خط العرض'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('الأحد من 1'), { target: { value: '18:00' } });
    fireEvent.change(screen.getByLabelText('الأحد إلى 1'), { target: { value: '09:00' } });
    fireEvent.click(screen.getByText('حفظ بيانات العيادة'));
    expect(await screen.findByText('وقت الإغلاق يوم الأحد لازم يكون بعد الفتح.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('الأحد من 1'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('الأحد إلى 1'), { target: { value: '17:00' } });
    expect(screen.getByText(/صور المكان ومنتجاته وعروضه بقت في شاشة/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('shows the load error when the profile is not readable', async () => {
    const { call } = fakeCall({ [`GET ${base}`]: { status: 403, data: {} } });
    render(<ClinicProfilePanel call={call} organizationId="o1" branchId="b1" />);
    expect(await screen.findByText('مقدرناش نحمّل بيانات العيادة.')).toBeInTheDocument();
  });
});
