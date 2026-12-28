'use client';

import { useCallback, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';
import { BOOKING_STATUS_AR, PAYMENT_STATUS_AR } from '../_lib/labels';
import { addDaysToKey as addDaysKey, cairoDayKey } from '../_lib/cairo';
import { arabicDate, arabicDateTime, arabicDigits } from '../_lib/digits';
import { formatPrice, PRICE_UNVERIFIED_TAG_AR } from '../_lib/facility';
import DateField from './DateField';
import { downloadCsv } from '../_lib/csv';
import { downloadXlsx, XLSX_FAILED_AR, xlsxDay, type XlsxCell } from '../_lib/xlsx';

type Day = {
  date: string;
  hours: Array<{ hour: number; bookings: number }>;
  totals: { bookings: number; activeBookings: number; distinctPatients: number; byStatus: Record<string, number> };
  byBranch: Array<{ branchId: string; branch: string; clinic: string; bookings: number }>;
  truncated: boolean;
  bookings: Array<{
    id: string;
    publicReference: string;
    patientNameSnapshot: string;
    patientPhoneSnapshot: string;
    status: string;
    mode: string;
    confirmedStartAt: string | null;
    preferredStartAt: string | null;
    operationalNote: string | null;
    cancellationReason: string | null;
    createdAt: string;
    paymentMethod: string;
    service: string;
    doctor: string | null;
    clinic: { name: string };
    branch: { name: string };
    price: string | number | null;
    priceVerified?: boolean;
    payment: { status: string; amountCents: number; currency: string } | null;
  }>;
};
type Stats = {
  from: string;
  to: string;
  totals: {
    bookings: number;
    activeBookings: number;
    distinctPatients: number;
    returningPatients: number;
    newPatients: number;
    byStatus: Record<string, number>;
  };
  rates: {
    cancelPct: number | null;
    noShowPct: number | null;
    expiredPct: number | null;
    bases?: { cancel: number; noShow: number; expired: number };
  };
  daily: Array<{ date: string; bookings: number }>;
  weekdays: Array<{ weekday: number; name: string; avgBookings: number }>;
  hours: Array<{ hour: number; bookings: number }>;
  services: Array<{ name: string; bookings: number; pct: number | null }>;
  trendPct: number | null;
  peak: { cells: Array<{ weekday: number; hour: number; n: number }>; max: number; weekdays: string[] };
  forecast: {
    method: string;
    confidence: 'insufficient' | 'low' | 'medium';
    items: Array<{ date: string; weekday: string; alreadyBooked: number; expected: number | null; low: number; high: number }>;
  };
  insights: string[];
};
export type Loader = (path: string, method?: string, body?: unknown, signal?: AbortSignal) => Promise<{ ok: boolean; data: unknown }>;

/** A count that is zero reads as a word: Arabic-Indic zero is a dot, and a dot in a big tile says nothing. */
function Big({ value }: { value: number }) {
  return value === 0 ? <span className="report-none">مفيش</span> : <>{arabicDigits(value)}</>;
}

const fmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });

/** Egyptian weeks start on Saturday. */
const startOfWeekKey = (iso: string) => addDaysKey(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 1) % 7));
type Preset = '7' | '30' | '90' | 'week' | 'month' | 'custom';

/** Weekday x hour grid of real bookings: where the traffic actually piles up. Empty cells stay blank, never filled in. */
function PeakGrid({ peak }: { peak: Stats['peak'] }) {
  const max = Math.max(1, peak.max);
  const hours = Array.from({ length: 24 }, (_, h) => h);
  return (
    <div className="report-scroll">
      <table className="peak-table">
        <thead>
          <tr>
            <th />
            {hours.map((h) => (
              <th key={h} className="peak-hour">
                {h % 3 === 0 ? h : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {peak.weekdays.map((name, w) => (
            <tr key={name}>
              <th className="peak-day">{name}</th>
              {hours.map((h) => {
                const n = peak.cells.find((c) => c.weekday === w && c.hour === h)?.n ?? 0;
                return (
                  <td
                    key={h}
                    className="peak-cell"
                    title={`${name} ${arabicDigits(String(h).padStart(2, '0'))}:00 — ${arabicDigits(n)} حجز`}
                    style={n ? { background: `rgba(15,107,102,${0.15 + 0.85 * (n / max)})` } : undefined}
                  />
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="report-note">
        كل مربع ساعة، وكل صف يوم، والأغمق أكتر زحمة. أعلى قيمة {arabicDigits(peak.max)} حجز في ساعة واحدة. المربعات الفاضية معناها مفيش
        حجوزات في الساعة دي.
      </p>
    </div>
  );
}

/** Dependency-free SVG bar chart. Values are drawn left to right in date order; labels are sparse so 30 bars stay readable at 360px. */
function Bars({
  data,
  label,
  tone = 'brand',
  highlight,
}: {
  data: Array<{ k: string; v: number }>;
  label: string;
  tone?: 'brand' | 'soft' | 'deep';
  highlight?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.v));
  const w = 300,
    h = 110,
    bw = w / Math.max(1, data.length);
  return (
    <figure className="bars">
      <svg viewBox={`0 0 ${w} ${h + 18}`} role="img" aria-label={label} className="bars-svg">
        {data.map((d, i) => {
          const bh = (d.v / max) * h;
          return (
            <g key={d.k}>
              <rect
                className={`bar ${d.k === highlight ? 'bar-highlight' : `bar-${tone}`}`}
                x={i * bw + 1}
                y={h - bh}
                width={Math.max(1, bw - 2)}
                height={bh}
                rx="2"
              >
                <title>{`${d.k}: ${d.v}`}</title>
              </rect>
              {i % Math.ceil(data.length / 6) === 0 && (
                <text className="bar-label" x={i * bw} y={h + 13}>
                  {d.k.slice(-5)}
                </text>
              )}
            </g>
          );
        })}
        <line className="bar-axis" x1="0" y1={h} x2={w} y2={h} />
      </svg>
      <figcaption>
        {label} (أعلى قيمة {max})
      </figcaption>
    </figure>
  );
}

const DAY_CSV_HEAD = [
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
];
/** How wide Excel draws each of those columns, in the same order. */
const DAY_XLSX_WIDTHS = [12, 8, 22, 16, 14, 18, 16, 16, 16, 10, 14, 10, 30, 14];

/** The slot a booking is for, in Cairo time: the one thing both files say about the time. */
function slotTime(b: Day['bookings'][number]) {
  const t = b.confirmedStartAt ?? b.preferredStartAt;
  return t ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }).format(new Date(t)) : '';
}

function exportCsv(day: Day) {
  const rows = day.bookings.map((b) => [
    day.date,
    slotTime(b),
    b.patientNameSnapshot,
    b.patientPhoneSnapshot,
    BOOKING_STATUS_AR[b.status] ?? 'حالة غير معروفة',
    b.service,
    b.doctor ?? '',
    b.clinic.name,
    b.branch.name,
    b.paymentMethod === 'ONLINE' ? 'أونلاين' : 'كاش',
    b.payment?.status ? (PAYMENT_STATUS_AR[b.payment.status] ?? 'غير معروف') : '',
    b.price ?? '',
    b.operationalNote ?? '',
    b.publicReference,
  ]);
  downloadCsv(`حجوزات-${day.date}.csv`, DAY_CSV_HEAD, rows);
}

/**
 * The same day for the workbook: the same columns and the same words, but the day typed as a date and the price typed as
 * a number, so Excel can sort by the day and total the money instead of reading both as text.
 */
function dayXlsxRows(day: Day): XlsxCell[][] {
  return day.bookings.map((b) => {
    const price = b.price === null || b.price === '' ? Number.NaN : Number(b.price);
    return [
      xlsxDay(day.date),
      { text: slotTime(b) },
      { text: b.patientNameSnapshot },
      { text: b.patientPhoneSnapshot },
      { text: BOOKING_STATUS_AR[b.status] ?? 'حالة غير معروفة' },
      { text: b.service },
      { text: b.doctor ?? '' },
      { text: b.clinic.name },
      { text: b.branch.name },
      { text: b.paymentMethod === 'ONLINE' ? 'أونلاين' : 'كاش' },
      { text: b.payment?.status ? (PAYMENT_STATUS_AR[b.payment.status] ?? 'غير معروف') : '' },
      Number.isFinite(price) ? { number: price, format: '#,##0.00' } : { text: '' },
      { text: b.operationalNote ?? '' },
      { text: b.publicReference },
    ];
  });
}

/** The day as a real workbook, built in the browser from the rows the page is showing. */
function exportXlsx(day: Day) {
  return downloadXlsx(`حجوزات-${day.date}.xlsx`, {
    name: 'الحجوزات',
    title: `حجوزات يوم ${day.date}`,
    columns: DAY_CSV_HEAD.map((header, i) => ({ header, width: DAY_XLSX_WIDTHS[i] })),
    rows: dayXlsxRows(day),
  });
}

export default function ReportsPanel({
  load,
  base,
  extra,
  switchesPath,
}: {
  load: Loader;
  base: string;
  extra?: string;
  switchesPath?: string;
}) {
  const today = cairoDayKey();
  const [date, setDate] = useState(today);
  const [preset, setPreset] = useState<Preset>('30');
  const [from, setFrom] = useState(addDaysKey(today, -29));
  const [to, setTo] = useState(today);
  const range =
    preset === '7'
      ? { from: addDaysKey(today, -6), to: today }
      : preset === '90'
        ? { from: addDaysKey(today, -89), to: today }
        : preset === 'week'
          ? { from: startOfWeekKey(today), to: today }
          : preset === 'month'
            ? { from: `${today.slice(0, 7)}-01`, to: today }
            : preset === 'custom'
              ? { from, to }
              : { from: addDaysKey(today, -29), to: today };
  const [day, setDay] = useState<Day | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [err, setErr] = useState('');
  const [exportError, setExportError] = useState('');
  // Which blocks the owner switched off in «تحكم الموقع». Empty until the answer arrives, so a slow call shows the
  // reports the clinic is used to rather than a screen that flickers as blocks disappear.
  const [hidden, setHidden] = useState<string[]>([]);
  const show = (key: string) => !hidden.includes(key);
  // Every percentage shows what it was divided by. «٦٤٪ إلغاء» beside a figure of 9 read as six cancellations out of nine;
  // the real base was 28 bookings.
  const baseLine = (key: 'cancel' | 'noShow' | 'expired') => {
    const n = stats?.rates.bases?.[key];
    return typeof n === 'number' ? <p className="report-note">من أصل {arabicDigits(n)}</p> : null;
  };
  // The clinic's own list when the caller knows which clinic this is (the owner's list is the ceiling inside it), and
  // the owner's list alone for a screen that is not tied to one clinic.
  const loadSwitches = useCallback(
    async (signal?: AbortSignal) => {
      if (typeof fetch !== 'function') return;
      try {
        const r = await fetch(switchesPath ?? '/api/v1/public/report-switches', { credentials: 'include', cache: 'no-store', signal });
        if (signal?.aborted) return;
        const data = (r.ok ? await r.json() : { hidden: [] }) as { hidden?: unknown };
        if (Array.isArray(data.hidden)) setHidden(data.hidden.filter((k): k is string => typeof k === 'string'));
      } catch {
        // A switch list that did not arrive leaves every report shown rather than hiding one for no reason.
      }
    },
    [switchesPath],
  );
  useCancelledRead(loadSwitches);
  const q = (o: string) => `${base}/${o}${extra ? (o.includes('?') ? '&' : '?') + extra : ''}`;
  const run = useCallback(
    async (signal?: AbortSignal) => {
      setErr('');
      const [d, s] = await Promise.all([
        load(q(`day?date=${date}`), 'GET', undefined, signal),
        load(q(`analytics?from=${range.from}&to=${range.to}`), 'GET', undefined, signal),
      ]);
      if (signal?.aborted) return;
      if (d.ok) setDay(d.data as Day);
      else {
        setDay(null);
        setErr('مقدرناش نحمّل حجوزات اليوم (أو دورك مش بيسمح).');
      }
      if (s.ok) setStats(s.data as Stats);
      else setStats(null);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [date, range.from, range.to, base, extra, load],
  );
  useCancelledRead(run);

  return (
    <section aria-label="التقارير" className="report">
      {show('today') && <h2>تقرير اليوم</h2>}
      <div className="report-toolbar">
        <label htmlFor="rep-date">اليوم</label>
        <DateField id="rep-date" label="اليوم" value={date} onChange={setDate} />
        <button type="button" onClick={() => setDate(cairoDayKey())}>
          النهارده
        </button>
      </div>
      {err && <p className="manage-message">{err}</p>}
      {day && show('today') && (
        <>
          <div className="report-cards">
            <div className="report-card report-tile">
              <p className="report-big">
                <Big value={day.totals.distinctPatients} />
              </p>
              <p>مريض (بدون إلغاءات)</p>
            </div>
            <div className="report-card report-tile">
              <p className="report-big">
                <Big value={day.totals.activeBookings} />
              </p>
              <p>حجز فعّال</p>
            </div>
            <div className="report-card report-tile">
              <p className="report-big">
                <Big value={day.totals.bookings} />
              </p>
              <p>كل الحجوزات</p>
            </div>
          </div>
          <p>
            {Object.entries(day.totals.byStatus)
              .map(([k, v]) => `${BOOKING_STATUS_AR[k] ?? k}: ${arabicDigits(v)}`)
              .join(' · ') || 'مفيش حجوزات في اليوم ده.'}
          </p>
          {day.hours.some((h) => h.bookings > 0) ? (
            <div className="report-card">
              <Bars
                label={`حجوزات يوم ${day.date} بالساعة (توقيت القاهرة)`}
                data={day.hours
                  .filter((h) => h.bookings > 0 || (h.hour >= 7 && h.hour <= 23))
                  .map((h) => ({ k: `${String(h.hour).padStart(2, '0')}:00`, v: h.bookings }))}
              />
            </div>
          ) : (
            <p className="manage-message">
              {day.totals.bookings > 0
                ? `كل حجوزات اليوم ده (${arabicDigits(day.totals.bookings)}) ملغية، فمفيش ساعات بتتعرض. الأرقام فوق بتوضّح الحجوزات اللي كانت متسجلة.`
                : 'اليوم ده مفيهوش أي حجز مسجل، فمفيش ساعات تتعرض.'}
            </p>
          )}
          {day.byBranch.length > 1 && (
            <p>{day.byBranch.map((b) => `${b.clinic} / ${b.branch}: ${arabicDigits(b.bookings)}`).join(' · ')}</p>
          )}
          {day.bookings.length > 0 && (
            <>
              <button type="button" onClick={() => exportCsv(day)}>
                تنزيل ملف (CSV)
              </button>
              <button type="button" onClick={() => void exportXlsx(day).then((ok) => setExportError(ok ? '' : XLSX_FAILED_AR))}>
                تنزيل ملف (Excel)
              </button>
            </>
          )}
          {exportError && <p className="manage-message">{exportError}</p>}
          {day.truncated && <p className="manage-message">النتائج كتير، ظاهر أول 1000 حجز بس.</p>}
          {show('todayList') && (
            <div className="results-list">
              {day.bookings.map((b) => (
                <article className="result-card" key={b.id}>
                  <h2>
                    {b.patientNameSnapshot} <span className="result-type">{BOOKING_STATUS_AR[b.status] ?? 'حالة غير معروفة'}</span>
                  </h2>
                  <p>
                    {b.confirmedStartAt
                      ? fmt.format(new Date(b.confirmedStartAt))
                      : b.preferredStartAt
                        ? `الوقت المفضل: ${fmt.format(new Date(b.preferredStartAt))}`
                        : ''}{' '}
                    · {b.service}
                    {b.doctor ? ` · ${b.doctor}` : ''}
                  </p>
                  <p>
                    {b.clinic.name} / {b.branch.name}
                  </p>
                  <p className="ltr-inline" dir="ltr">
                    {b.patientPhoneSnapshot} · {b.publicReference}
                  </p>
                  <p>
                    {b.paymentMethod === 'ONLINE' ? `دفع أونلاين: ${b.payment ? b.payment.status : 'لسه'}` : 'كاش في العيادة'}
                    {b.price !== null
                      ? ` · السعر ${formatPrice(b.price, b.payment?.currency ?? 'EGP')}${b.priceVerified === false ? ` · ${PRICE_UNVERIFIED_TAG_AR}` : ''}`
                      : ''}{' '}
                    · اتحجز {fmt.format(new Date(b.createdAt))}
                  </p>
                  {b.operationalNote && <p>ملاحظة: {b.operationalNote}</p>}
                  {b.cancellationReason && <p>سبب الإلغاء: {b.cancellationReason}</p>}
                </article>
              ))}
            </div>
          )}
        </>
      )}

      <h2>إحصائيات وتوقعات</h2>
      <div className="report-toolbar">
        <label htmlFor="rep-preset">الفترة</label>
        <select id="rep-preset" value={preset} onChange={(e) => setPreset(e.target.value as Preset)}>
          <option value="7">آخر ٧ أيام</option>
          <option value="30">آخر ٣٠ يوم</option>
          <option value="90">آخر ٩٠ يوم</option>
          <option value="week">الأسبوع ده</option>
          <option value="month">الشهر ده</option>
          <option value="custom">فترة مخصصة</option>
        </select>
        {preset === 'custom' && (
          <>
            <label htmlFor="rep-from">من</label>
            <DateField id="rep-from" label="من" value={from} onChange={setFrom} />
            <label htmlFor="rep-to">إلى</label>
            <DateField id="rep-to" label="إلى" value={to} onChange={setTo} />
          </>
        )}
        <span className="report-note">
          من {arabicDate(range.from)} إلى {arabicDate(range.to)}
        </span>
      </div>
      {stats && stats.totals.bookings === 0 && (
        <div className="report-card">
          <strong>
            مفيش حجوزات في الفترة من {arabicDate(stats.from)} إلى {arabicDate(stats.to)}
          </strong>
          <p className="report-note">
            الفترة دي مفيهاش أي حجز مسجل، فمفيش أرقام تتعرض. جرّب فترة تانية، أو اختار «فترة مخصصة» وحدد الأيام اللي فيها شغل.
          </p>
        </div>
      )}
      {stats && show('stats') && stats.totals.bookings > 0 && (
        <>
          <div className="report-card">
            <strong>ملاحظات</strong>
            <ul>
              {stats.insights.map((t) => (
                <li key={t}>{arabicDigits(t)}</li>
              ))}
            </ul>
          </div>
          <div className="report-cards">
            <div className="report-card report-tile">
              <p className="report-big">
                <Big value={stats.totals.bookings} />
              </p>
              <p>حجز في الفترة</p>
              <p className="report-note">منهم {arabicDigits(stats.totals.activeBookings)} فعّال</p>
            </div>
            <div className="report-card report-tile">
              <p className="report-big">
                <Big value={stats.totals.distinctPatients} />
              </p>
              <p>
                مريض ({arabicDigits(stats.totals.newPatients)} جديد، {arabicDigits(stats.totals.returningPatients)} راجع)
              </p>
            </div>
            {show('rates') && (
              <div className="report-card report-tile">
                <p className="report-big">{stats.rates.noShowPct === null ? '-' : `${arabicDigits(stats.rates.noShowPct)}٪`}</p>
                <p>عدم حضور</p>
                {baseLine('noShow')}
              </div>
            )}
            {show('rates') && (
              <div className="report-card report-tile">
                <p className="report-big">{stats.rates.cancelPct === null ? '-' : `${arabicDigits(stats.rates.cancelPct)}٪`}</p>
                <p>إلغاء</p>
                {baseLine('cancel')}
              </div>
            )}
            {stats.trendPct !== null && (
              <div className="report-card report-tile">
                <p className="report-big">
                  {stats.trendPct > 0 ? '+' : ''}
                  {arabicDigits(stats.trendPct)}٪
                </p>
                <p>الاتجاه عن الفترة اللي قبلها</p>
              </div>
            )}
          </div>
          <div className="report-card">
            <Bars label="الحجوزات كل يوم" highlight={date} data={stats.daily.map((d) => ({ k: d.date, v: d.bookings }))} />
          </div>
          <div className="report-card">
            <Bars label="متوسط الحجوزات حسب يوم الأسبوع" tone="soft" data={stats.weekdays.map((d) => ({ k: d.name, v: d.avgBookings }))} />
            <p className="report-note">{stats.weekdays.map((d) => `${d.name} ${arabicDigits(d.avgBookings)}`).join(' · ')}</p>
          </div>
          <div className="report-card">
            <Bars
              label="الحجوزات حسب الساعة (توقيت القاهرة)"
              tone="deep"
              data={stats.hours.map((h) => ({ k: `${String(h.hour).padStart(2, '0')}:00`, v: h.bookings }))}
            />
          </div>
          {show('peak') && (
            <div className="report-card">
              <strong>أوقات الزحمة: يوم الأسبوع × الساعة</strong>
              <PeakGrid peak={stats.peak} />
            </div>
          )}
          {show('services') && (
            <div className="report-card">
              <strong>الخدمات الأكثر حجزا</strong>
              {stats.services.map((s) => (
                <div key={s.name} className="service-bar-row">
                  <span>
                    {s.name}: {arabicDigits(s.bookings)} ({s.pct === null ? '-' : `${arabicDigits(s.pct)}٪`})
                  </span>
                  <div className="service-bar-track">
                    <div className="service-bar-fill" style={{ width: `${s.pct ?? 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
          {show('forecast') && (
            <div className="report-card">
              <strong>توقع الأيام الجاية</strong>
              <p className="report-note">
                {arabicDigits(stats.forecast.method)}.{' '}
                {stats.forecast.confidence === 'insufficient'
                  ? 'البيانات قليلة، فمفيش توقع دلوقتي.'
                  : stats.forecast.confidence === 'low'
                    ? 'ثقة منخفضة: بيانات قليلة.'
                    : 'ثقة متوسطة. ده تقدير مش ضمان.'}
              </p>
              <table className="report-table">
                <thead>
                  <tr>
                    <th>اليوم</th>
                    <th>محجوز</th>
                    <th>متوقع</th>
                    <th>المدى</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.forecast.items.map((f) => (
                    <tr key={f.date}>
                      <td>
                        {f.weekday} {arabicDate(f.date)}
                      </td>
                      <td>{arabicDigits(f.alreadyBooked)}</td>
                      <td>{f.expected === null ? '-' : arabicDigits(f.expected)}</td>
                      <td>{f.expected === null ? '-' : `${arabicDigits(f.low)}-${arabicDigits(f.high)}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {!show('today') && !show('stats') && (
        <p className="manage-message">التقارير متقفلة من إدارة الموقع دلوقتي. كلّم إدارة ميعاد لو محتاج تشوفها.</p>
      )}
    </section>
  );
}
