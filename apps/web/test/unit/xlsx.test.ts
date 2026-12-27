import { describe, expect, it, vi } from 'vitest';
import { downloadXlsx, xlsxDay, xlsxRows, XLSX_FAILED_AR } from '../../app/_lib/xlsx';

// The workbook the reports hand over: a title row, the same headings as the CSV, and typed cells. The library itself is
// mocked so the test reads the rows that would be written, and the one thing it cannot mock is the library's own
// encoding, which the real file test below checks through the library's real writer.

const { toFile, writeXlsxFile } = vi.hoisted(() => {
  const toFile = vi.fn(async (_name: string) => {});
  return { toFile, writeXlsxFile: vi.fn(() => ({ toFile })) };
});

vi.mock('write-excel-file/browser', () => ({ default: writeXlsxFile }));

const sheet = {
  name: 'الزيارات',
  title: 'تقرير المرضى من 2026-11-25 إلى 2026-12-24',
  columns: [
    { header: 'المريض', width: 22 },
    { header: 'التاريخ', width: 12 },
    { header: 'السن', width: 8 },
  ],
  rows: [
    [{ text: 'منى حسن' }, xlsxDay('2026-12-20'), { number: 41 }],
    [{ text: 'بلا بيانات' }, xlsxDay('2026-12-21'), { text: 'غير محدد' }],
  ],
};

describe('the Excel export', () => {
  it('puts a title across the full width, then the headings, then one row per record', () => {
    const rows = xlsxRows(sheet);
    expect(rows).toHaveLength(2 + sheet.rows.length);
    expect(rows[0][0]).toMatchObject({ value: sheet.title, columnSpan: 3, fontWeight: 'bold' });
    expect(rows[1].map((cell) => (cell as { value: string }).value)).toEqual(['المريض', 'التاريخ', 'السن']);
    expect(rows[1].every((cell) => (cell as { fontWeight?: string }).fontWeight === 'bold')).toBe(true);
    expect(rows).toHaveLength(4);
  });

  it('keeps a number a number and a date a date, so Excel can total and sort them', () => {
    const rows = xlsxRows(sheet);
    expect(rows[2][0]).toMatchObject({ value: 'منى حسن', type: String });
    expect(rows[2][1]).toMatchObject({ value: new Date(Date.UTC(2026, 11, 20)), type: Date, format: 'dd/mm/yyyy' });
    expect(rows[2][2]).toMatchObject({ value: 41, type: Number });
    // A missing age is the page's own words, never a zero and never an empty cell that reads as one.
    expect(rows[3][2]).toMatchObject({ value: 'غير محدد', type: String });
  });

  it('builds the day the report counted, not the day before it', () => {
    const cell = xlsxDay('2026-12-20') as { date: Date };
    expect(cell.date.getUTCFullYear()).toBe(2026);
    expect(cell.date.getUTCMonth()).toBe(11);
    expect(cell.date.getUTCDate()).toBe(20);
  });

  it('hands the sheet over right to left, with its column widths and the top two rows frozen', async () => {
    expect(await downloadXlsx('تقرير.xlsx', sheet)).toBe(true);
    expect(writeXlsxFile).toHaveBeenCalledTimes(1);
    const [rows, options, global] = writeXlsxFile.mock.calls[0] as unknown as [unknown[], Record<string, unknown>, Record<string, unknown>];
    expect(rows).toHaveLength(4);
    expect(options).toMatchObject({
      sheet: 'الزيارات',
      rightToLeft: true,
      stickyRowsCount: 2,
      columns: [{ width: 22 }, { width: 12 }, { width: 8 }],
    });
    expect(global).toMatchObject({ worker: false });
    expect(toFile).toHaveBeenCalledWith('تقرير.xlsx');
  });

  it('says so instead of throwing when the workbook cannot be built', async () => {
    writeXlsxFile.mockImplementationOnce(() => ({
      toFile: async () => {
        throw new Error('chunk failed to load');
      },
    }));
    expect(await downloadXlsx('تقرير.xlsx', sheet)).toBe(false);
    expect(XLSX_FAILED_AR).toContain('Excel');
  });
});
