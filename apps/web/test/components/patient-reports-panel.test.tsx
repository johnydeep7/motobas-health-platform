import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PatientReportsPanel from '../../app/_components/PatientReportsPanel';
import { downloadXlsx } from '../../app/_lib/xlsx';

// The workbook itself is tested in test/unit/xlsx.test.ts; here the panel is asked whether it hands the right visits to it.
vi.mock('../../app/_lib/xlsx', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/_lib/xlsx')>();
  return { ...actual, downloadXlsx: vi.fn(async () => true) };
});

// «تقارير العيادة» in the clinic panel: the filters, the two «غير محدد» lines, the empty state, the failed read, and the
// attachments block that stays closed.

const row = (over: Record<string, unknown> = {}) => ({
  bookingId: 'b1',
  publicReference: 'MTB-1',
  patientName: 'منى حسن',
  phoneTail: '123',
  at: '2026-12-20T09:00:00.000Z',
  serviceName: 'كشف',
  doctorName: 'سارة',
  branchName: 'الفرع الرئيسي',
  age: 41,
  gender: 'FEMALE',
  diagnosisTag: null,
  ...over,
});

const report = (over: Record<string, unknown> = {}) => ({
  window: { from: '2026-11-25', to: '2026-12-24' },
  filters: { q: null, minAge: null, maxAge: null, tagId: null, tagName: null },
  matched: 2,
  truncated: false,
  totals: { visits: 2, patients: 2, genderUnknown: 1, ageUnknown: 1 },
  byGender: { male: 1, female: 0, unknown: 1 },
  byAge: [{ key: '36-60', labelAr: '٣٦ – ٦٠', visits: 1 }],
  byMonth: [{ key: '2026-12', labelAr: '١٢/٢٠٢٦', visits: 2 }],
  byDay: [{ key: '2026-12-20', visits: 1 }],
  byWeek: [{ key: '2026-12-14', visits: 2 }],
  byHour: [{ hour: 9, visits: 1 }],
  topServices: [{ name: 'كشف', visits: 2 }],
  topDoctors: [{ name: 'سارة', visits: 2 }],
  byTag: [],
  rows: [row(), row({ bookingId: 'b2', publicReference: 'MTB-2', patientName: 'بلا بيانات', age: null, gender: null })],
  ...over,
});

const setup = (load: (path: string) => Promise<{ ok: boolean; data: unknown }>) => {
  const spy = vi.fn(load);
  render(<PatientReportsPanel load={spy} base="/manage/organizations/o1" tagsPath="/manage/organizations/o1/diagnosis-tags" />);
  return spy;
};

describe('«تقارير العيادة»', () => {
  it('asks for the last thirty days, and says how many visits have no sex or no birth date', async () => {
    const load = setup(async (path) =>
      path.includes('/patients') ? { ok: true, data: report() } : { ok: true, data: { tags: [{ id: 't1', nameAr: 'نزلة' }] } },
    );

    expect(await screen.findByText(/زيارة ·/)).toBeInTheDocument();
    const patients = load.mock.calls.map((c) => c[0] as string).find((p) => p.includes('/patients'))!;
    expect(patients).toContain('/manage/organizations/o1/patients?');
    expect(patients).toMatch(/from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/);

    expect(screen.getByText(/من غير نوع مسجّل/)).toBeInTheDocument();
    expect(screen.getByText(/التقرير بيعد الزيارات اللي خلصت بس/)).toBeInTheDocument();
    expect(screen.getByText(/من غير تاريخ ميلاد/)).toBeInTheDocument();
    // The tag list is the owner's, and it lands in the filter as an option.
    expect(await screen.findByRole('option', { name: 'نزلة' })).toBeInTheDocument();
  });

  it('sends the search and the age range it was given, not the defaults', async () => {
    const load = setup(async (path) => ({ ok: true, data: path.includes('/patients') ? report() : { tags: [] } }));
    await screen.findByText(/زيارة ·/);

    fireEvent.change(screen.getByLabelText('بحث بالاسم أو الرقم'), { target: { value: 'منى' } });
    fireEvent.change(screen.getByLabelText('السن من'), { target: { value: '18' } });
    fireEvent.click(screen.getByRole('button', { name: 'اعرض' }));

    await waitFor(() => expect(load.mock.calls.filter((c) => (c[0] as string).includes('/patients')).length).toBe(2));
    const second = load.mock.calls.map((c) => c[0] as string).filter((p) => p.includes('/patients'))[1];
    expect(second).toContain('q=%D9%85%D9%86%D9%89');
    expect(second).toContain('minAge=18');
  });

  it('shows an empty report without pretending the clinic had no patients', async () => {
    setup(async (path) => ({
      ok: true,
      data: path.includes('/patients')
        ? report({
            totals: { visits: 0, patients: 0, genderUnknown: 0, ageUnknown: 0 },
            byGender: { male: 0, female: 0, unknown: 0 },
            byAge: [],
            byMonth: [],
            byDay: [],
            byWeek: [],
            byHour: [{ hour: 9, visits: 0 }],
            topServices: [],
            topDoctors: [],
            rows: [],
          })
        : { tags: [] },
    }));

    expect(await screen.findByText(/زيارة ·/)).toBeInTheDocument();
    expect(screen.getByText('مفيش زيارات في المدة دي.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تنزيل ملف (CSV)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'تنزيل ملف (Excel)' })).toBeDisabled();
  });

  it('hands the visits to the workbook with the date and the age typed', async () => {
    setup(async (path) => ({ ok: true, data: path.includes('/patients') ? report() : { tags: [] } }));
    await screen.findByText(/زيارة ·/);

    fireEvent.click(screen.getByRole('button', { name: 'تنزيل ملف (Excel)' }));
    await waitFor(() => expect(vi.mocked(downloadXlsx)).toHaveBeenCalledTimes(1));
    const [filename, sheet] = vi.mocked(downloadXlsx).mock.calls[0];
    expect(filename).toBe('تقرير-2026-11-25-2026-12-24.xlsx');
    expect(sheet.rows).toHaveLength(2);
    expect(sheet.rows[0][3]).toMatchObject({ date: new Date(Date.UTC(2026, 11, 20)) });
    expect(sheet.rows[0][4]).toMatchObject({ number: 41 });
    // A visit with no birth date says so, the same way the page does.
    expect(sheet.rows[1][4]).toMatchObject({ text: 'غير محدد' });
  });

  it('says the read failed instead of showing an empty page', async () => {
    setup(async () => ({ ok: false, data: {} }));
    expect(await screen.findByText('مقدرناش نقرا التقرير دلوقتي. جرّب تاني.')).toBeInTheDocument();
  });

  it('passes on the reason the server gave, so a clinic on the free plan knows what to ask for', async () => {
    setup(async () => ({
      ok: false,
      data: { message: 'التقارير والبيانات متاحة من المستوى الأول. اطلب من إدارة ميعاد ترقية خطة العيادة.' },
    }));
    expect(await screen.findByText(/التقارير والبيانات متاحة من المستوى الأول/)).toBeInTheDocument();
  });

  it('keeps the radiology and lab attachments closed, and says why', async () => {
    setup(async (path) => ({ ok: true, data: path.includes('/patients') ? report() : { tags: [] } }));
    await screen.findByText(/زيارة ·/);

    const block = document.querySelector('[data-reports-attachments-placeholder]')!;
    expect(block).toHaveAttribute('aria-disabled', 'true');
    expect(block.textContent).toContain('مؤجلة');
    expect(block.textContent).toContain('مفيش أي بيانات بتتجمع');
    expect(block.querySelector('input')).toBeNull();
  });
});

describe('«تقارير العيادة» على الباقة المجانية', () => {
  it('shows the clinic’s own numbers for the month, locked, with the sentence that says where the rest opens', async () => {
    setup(async (path) =>
      path.includes('/patients')
        ? {
            ok: true,
            data: {
              locked: true,
              message: 'التقارير والبيانات متاحة من المستوى الأول: تقارير الشهر كله. اطلب من إدارة ميعاد ترقية خطة العيادة.',
              summary: { month: '2027-01', visits: 37, noShows: 4, avgWaitMinutes: 18 },
            },
          }
        : { ok: true, data: { tags: [] } },
    );

    expect(await screen.findByText('٣٧')).toBeInTheDocument();
    expect(screen.getByText('زيارة الشهر ده')).toBeInTheDocument();
    expect(screen.getByText('٤')).toBeInTheDocument();
    expect(screen.getByText('ما حضروش')).toBeInTheDocument();
    expect(screen.getByText('١٨')).toBeInTheDocument();
    expect(screen.getByText('متوسط الانتظار (دقيقة)')).toBeInTheDocument();
    expect(screen.getByText(/التقارير والبيانات متاحة من المستوى الأول/)).toBeInTheDocument();
    // No full report on the free plan: no visits list, no download buttons.
    expect(screen.queryByRole('button', { name: 'تنزيل ملف (CSV)' })).toBeNull();
  });

  it('says a dash when no visit recorded a wait, rather than inventing an average', async () => {
    setup(async (path) =>
      path.includes('/patients')
        ? {
            ok: true,
            data: {
              locked: true,
              message: 'التقارير من المستوى الأول',
              summary: { month: '2027-01', visits: 0, noShows: 0, avgWaitMinutes: null },
            },
          }
        : { ok: true, data: { tags: [] } },
    );

    expect(await screen.findByText('—')).toBeInTheDocument();
    expect(screen.getByText(/التقارير من المستوى الأول/)).toBeInTheDocument();
  });
});
