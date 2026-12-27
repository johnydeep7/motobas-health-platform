/**
 * Excel export: the same rows the CSV holds, written as a real `.xlsx` workbook.
 *
 * The file is built in the browser from rows the page already has, so the export never re-reads the report and cannot
 * disagree with the screen. `write-excel-file` (MIT, no paid tier and no trial) is imported the moment the button is
 * pressed and not before: the library and its zip writer arrive as their own chunk, so a visitor who never exports
 * never downloads them.
 *
 * The type on each cell is the point of the workbook: a number is stored as a number and a date as a date, so Excel can
 * total the price column and sort by the date column instead of reading both as words.
 */
import type { CellObject, Row } from 'write-excel-file/browser';

/** One cell of the report, typed: what it says, and whether Excel should read it as a word, a number or a date. */
export type XlsxCell = { text: string } | { number: number; format?: string } | { date: Date };

/** One column: the heading the CSV uses, and how wide Excel draws it. */
export type XlsxColumn = { header: string; width: number };

/** One sheet: its tab name, the title row above the headings, the columns, and the records. */
export type XlsxSheet = { name: string; title: string; columns: XlsxColumn[]; rows: XlsxCell[][] };

/** Said when the workbook could not be built, so a clinic is not left clicking a button that does nothing. */
export const XLSX_FAILED_AR = 'مقدرناش نجهّز ملف Excel دلوقتي. جرّب تاني، أو نزّل ملف CSV.';

/**
 * A day key (`2026-12-20`) as a date cell.
 *
 * Built at UTC midnight on purpose: the library turns a date into Excel's serial number from the instant, so a Cairo
 * midnight would land a day earlier in the sheet than the day the report counted.
 */
export function xlsxDay(dayKey: string): XlsxCell {
  const [year, month, day] = dayKey.split('-').map(Number);
  return { date: new Date(Date.UTC(year, month - 1, day)) };
}

const HEADING = { fontWeight: 'bold', align: 'center', backgroundColor: '#E6F4F1', wrap: true } as const;

function toCell(cell: XlsxCell): CellObject {
  if ('text' in cell) return { value: cell.text, type: String };
  if ('number' in cell) return { value: cell.number, type: Number, format: cell.format };
  return { value: cell.date, type: Date, format: 'dd/mm/yyyy', align: 'center' };
}

/** The sheet as the library takes it: a title row across the full width, the headings, then one row per record. */
export function xlsxRows(sheet: XlsxSheet): Row[] {
  const title: CellObject = {
    value: sheet.title,
    type: String,
    columnSpan: sheet.columns.length,
    fontSize: 14,
    fontWeight: 'bold',
    align: 'center',
    height: 24,
  };
  return [
    [title],
    sheet.columns.map((column) => ({ value: column.header, type: String, ...HEADING })),
    ...sheet.rows.map((row) => row.map(toCell)),
  ];
}

/**
 * Build the workbook and hand it to the browser, named as the clinic would name it.
 *
 * Returns false instead of throwing when the library could not be loaded or the file could not be written, so the panel
 * can say so rather than leave a dead button.
 */
export async function downloadXlsx(filename: string, sheet: XlsxSheet): Promise<boolean> {
  try {
    const { default: writeXlsxFile } = await import('write-excel-file/browser');
    await writeXlsxFile(
      xlsxRows(sheet),
      {
        sheet: sheet.name,
        columns: sheet.columns.map((column) => ({ width: column.width })),
        // Right to left, frozen title and headings, so the sheet opens the way the page reads.
        rightToLeft: true,
        stickyRowsCount: 2,
      },
      // No worker: a clinic's report is a few hundred rows, and building it on the main thread keeps the download
      // working on a page whose worker policy we do not control.
      { worker: false },
    ).toFile(filename);
    return true;
  } catch {
    return false;
  }
}
