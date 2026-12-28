'use client';

import { useCallback, useEffect, useState } from 'react';
import { cairoDayKey } from '../_lib/cairo';
import { arabicDigits } from '../_lib/digits';
import { downloadXlsx, XLSX_FAILED_AR, type XlsxCell } from '../_lib/xlsx';

type Loader = (path: string) => Promise<{ ok: boolean; data: unknown }>;
type Hourly = {
  enabled: boolean;
  from?: string;
  to?: string;
  days?: number;
  clamped?: boolean;
  totals?: { bookings: number; active: number };
  byHour?: Array<{ hour: number; bookings: number; active: number }>;
  byWeekday?: Array<{ weekday: number; nameAr: string; bookings: number }>;
  peak?: { weekday: number; hour: number; n: number } | null;
  max?: number;
  truncated?: boolean;
};

const keyAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

/** How wide Excel draws each column of the hourly export. */
const HOURLY_XLSX_WIDTHS = [10, 12, 20];

/**
 * The hourly report: the bookings a facility (or the whole platform) already holds, counted in the hour of the Cairo
 * day they are for. Nothing is projected: a quiet hour is a zero, and an hour with nothing in it says so.
 *
 * The panel the reader is on decides the level: a facility's own screen passes its own address, the owner's screen
 * passes the platform one. While the switch is off the API answers `enabled: false` and this draws nothing at all.
 */
export default function HourlyReport({ load, base, extra }: { load: Loader; base: string; extra?: string }) {
  const [days, setDays] = useState<7 | 30>(7);
  const [report, setReport] = useState<Hourly | null>(null);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');

  const fetchReport = useCallback(
    async (windowDays: number) => {
      const qs = new URLSearchParams({ from: keyAgo(windowDays - 1), to: cairoDayKey() });
      if (extra) for (const [key, value] of new URLSearchParams(extra)) qs.set(key, value);
      const response = await load(`${base}/hourly?${qs.toString()}`);
      if (!response.ok) {
        setError('مقدرناش نقرا التقرير دلوقتي. جرّب تاني.');
        return;
      }
      setError('');
      setReport(response.data as Hourly);
    },
    [load, base, extra],
  );

  useEffect(() => {
    void fetchReport(days);
  }, [fetchReport, days]);

  // Off means the owner has not switched this on, and nothing is drawn. A failed read is different: it says so.
  if (!report?.enabled)
    return error ? (
      <section className="manage-panel" data-hourly-error>
        <p className="note">{error}</p>
      </section>
    ) : null;
  const hours = report.byHour ?? [];
  const max = Math.max(1, ...hours.map((h) => h.bookings));
  const busiest = report.peak ?? null;

  /** The hour table as a workbook: the hour, the bookings in it and the ones still holding a slot, as numbers. */
  const exportExcel = async () => {
    setExportError('');
    const rows: XlsxCell[][] = hours.map((h) => [{ text: clock(h.hour) }, { number: h.bookings }, { number: h.active }]);
    const ok = await downloadXlsx(`حجوزات-بالساعة-${report.from}-${report.to}.xlsx`, {
      name: 'بالساعة',
      title: `الحجوزات بالساعة من ${report.from} إلى ${report.to}`,
      columns: [
        { header: 'الساعة', width: HOURLY_XLSX_WIDTHS[0] },
        { header: 'حجوزات', width: HOURLY_XLSX_WIDTHS[1] },
        { header: 'لسه واخدة ميعادها', width: HOURLY_XLSX_WIDTHS[2] },
      ],
      rows,
    });
    if (!ok) setExportError(XLSX_FAILED_AR);
  };

  return (
    <section className="manage-panel" aria-label="تقرير الحجوزات بالساعة" data-hourly-report>
      <div className="section-heading">
        <h2>الحجوزات بالساعة</h2>
        <span data-hourly-range>
          {report.from} — {report.to} · {report.days} يوم
        </span>
        {hours.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void exportExcel()}>
            تنزيل ملف (Excel)
          </button>
        )}
      </div>
      {exportError && <p className="note">{exportError}</p>}
      <p className="note">
        دي حجوزات موجودة بالفعل، متجمّعة على ساعات اليوم بتوقيت القاهرة. الساعة اللي مفيش فيها حجز مكتوب عليها صفر، مش متجاهلة.
      </p>
      <div className="dir-filter-row" role="group" aria-label="مدة التقرير">
        {(
          [
            [7, 'آخر أسبوع'],
            [30, 'آخر ٣٠ يوم'],
          ] as Array<[7 | 30, string]>
        ).map(([value, label]) => (
          <button key={value} type="button" className="dir-filter-tab" aria-pressed={days === value} onClick={() => setDays(value)}>
            {label}
          </button>
        ))}
      </div>
      {report.clamped && <p className="note">المدة اللي طلبتها أطول من المسموح، فالتقرير بيغطي آخر {report.days} يوم.</p>}
      <p data-hourly-totals>
        إجمالي {arabicDigits(report.totals?.bookings ?? 0)} حجز · منهم {arabicDigits(report.totals?.active ?? 0)} لسه واخدين ميعادهم
        {busiest
          ? ` · أزحم ساعة ${clock(busiest.hour)} يوم ${report.byWeekday?.find((d) => d.weekday === busiest.weekday)?.nameAr ?? ''}`
          : ''}
      </p>
      <p className="table-hint">اسحب لعرض باقي الأعمدة</p>
      <div className="table-scroll">
        <table style={{ borderCollapse: 'collapse', width: '100%', maxWidth: 520, fontSize: 13 }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'start' }}>الساعة</th>
              <th style={{ textAlign: 'start' }}>حجوزات</th>
              <th style={{ textAlign: 'start' }}>لسه واخدة ميعادها</th>
            </tr>
          </thead>
          <tbody>
            {hours.map((h) => (
              <tr key={h.hour} data-hourly-row={h.hour}>
                <th style={{ textAlign: 'start', fontWeight: 400 }}>{arabicDigits(clock(h.hour))}</th>
                <td>
                  <span
                    style={{
                      display: 'inline-block',
                      height: 10,
                      width: `${(h.bookings / max) * 100}%`,
                      minWidth: h.bookings ? 4 : 0,
                      background: '#0f766e',
                      borderRadius: 3,
                    }}
                  />{' '}
                  {arabicDigits(h.bookings)}
                </td>
                <td>{arabicDigits(h.active)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {report.truncated && (
        <p className="note" data-hourly-truncated>
          الحجوزات في المدة دي أكتر من اللي التقرير بيقراه في مرة واحدة، فالأرقام دي مش كاملة. قلّل المدة عشان تشوف الكل.
        </p>
      )}
    </section>
  );
}
