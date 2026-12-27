import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import HourlyReport from '../../app/_components/HourlyReport';
import { downloadXlsx } from '../../app/_lib/xlsx';

// The workbook itself is tested in test/unit/xlsx.test.ts; here the panel is asked whether it hands the hour table to it.
vi.mock('../../app/_lib/xlsx', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/_lib/xlsx')>();
  return { ...actual, downloadXlsx: vi.fn(async () => true) };
});

const report = (extra: Record<string, unknown> = {}) => ({
  enabled: true,
  from: '2026-12-06',
  to: '2026-12-12',
  days: 7,
  clamped: false,
  totals: { bookings: 5, active: 4 },
  byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, bookings: hour === 9 ? 3 : hour === 13 ? 1 : 0, active: hour === 9 ? 2 : 0 })),
  byWeekday: Array.from({ length: 7 }, (_, weekday) => ({ weekday, nameAr: 'يوم', bookings: 0 })),
  peak: { weekday: 6, hour: 9, n: 3 },
  max: 3,
  truncated: false,
  ...extra,
});

/** A loader that answers the way the API does, and remembers what was asked. */
const loader = (body: unknown, ok = true) => {
  const asked: string[] = [];
  return {
    asked,
    load: async (path: string) => {
      asked.push(path);
      return { ok, data: body };
    },
  };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the hourly report', () => {
  it('draws nothing at all while the switch is off', async () => {
    const { load, asked } = loader({ enabled: false });
    const { container } = render(<HourlyReport load={load} base="/bookings/organizations/o1/reports" />);
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(container.querySelector('[data-hourly-report]')).toBeNull();
    expect(asked[0]).toContain('/bookings/organizations/o1/reports/hourly?');
  });

  it('reads the real hours, and says a quiet hour is a zero rather than hiding it', async () => {
    const { load } = loader(report());
    const { container } = render(<HourlyReport load={load} base="/bookings/organizations/o1/reports" />);
    await waitFor(() => expect(container.querySelector('[data-hourly-report]')).not.toBeNull());
    expect(container.querySelectorAll('[data-hourly-row]')).toHaveLength(24);
    expect(container.querySelector('[data-hourly-row="9"]')?.textContent).toContain('٣');
    expect(container.querySelector('[data-hourly-row="3"]')?.textContent).toContain('٠');
    expect(container.querySelector('[data-hourly-row="9"]')?.textContent).toContain('٢');
    expect(container.querySelector('[data-hourly-totals]')?.textContent).toContain('٥');
    expect(container.textContent).toContain('٠٩:٠٠');
  });

  it('passes the facility the owner picked, so the platform report can be narrowed', async () => {
    const { load, asked } = loader(report());
    render(<HourlyReport load={load} base="/reports" extra="organizationId=org-1" />);
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0]).toContain('/reports/hourly?');
    expect(asked[0]).toContain('organizationId=org-1');
    expect(asked[0]).toContain('from=');
  });

  it('says the window was trimmed, and that a capped read is not the whole picture', async () => {
    const { load } = loader(report({ clamped: true, truncated: true }));
    const { container } = render(<HourlyReport load={load} base="/reports" />);
    await waitFor(() => expect(container.querySelector('[data-hourly-report]')).not.toBeNull());
    expect(container.textContent).toContain('آخر 7 يوم');
    expect(container.querySelector('[data-hourly-truncated]')).not.toBeNull();
  });

  it('says it could not read the report instead of showing an empty one', async () => {
    const { load } = loader({}, false);
    const { container } = render(<HourlyReport load={load} base="/reports" />);
    await waitFor(() => expect(container.textContent).toContain('مقدرناش نقرا التقرير'));
    expect(container.querySelector('[data-hourly-report]')).toBeNull();
  });

  it('offers the hour table as a workbook, with the hours and their counts as numbers', async () => {
    const { load } = loader(report());
    render(<HourlyReport load={load} base="/reports" />);
    const button = await screen.findByRole('button', { name: 'تنزيل ملف (Excel)' });
    fireEvent.click(button);
    await waitFor(() => expect(vi.mocked(downloadXlsx)).toHaveBeenCalledTimes(1));
    const [filename, sheet] = vi.mocked(downloadXlsx).mock.calls[0];
    expect(filename).toBe('حجوزات-بالساعة-2026-12-06-2026-12-12.xlsx');
    expect(sheet.rows).toHaveLength(24);
    expect(sheet.rows[9]).toEqual([{ text: '09:00' }, { number: 3 }, { number: 2 }]);
  });
});
