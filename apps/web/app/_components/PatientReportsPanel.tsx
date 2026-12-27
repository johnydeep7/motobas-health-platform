'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { arabicDigits } from '../_lib/digits';
import { cairoDayKey } from '../_lib/cairo';
import { downloadCsv } from '../_lib/csv';
import { downloadXlsx, XLSX_FAILED_AR, xlsxDay, type XlsxCell } from '../_lib/xlsx';

type Loader = (path: string) => Promise<{ ok: boolean; data: unknown }>;

type Count = { visits: number };
type KeyedCount = Count & { key: string };
type LabeledCount = KeyedCount & { labelAr: string };
type NamedCount = Count & { name: string };

/** One visit as the list shows it: which visit it was, and what is on file about the patient. */
type PatientRow = { bookingId: string; publicReference: string; patientName: string; phoneTail: string; at: string } & {
  serviceName: string;
  doctorName: string | null;
  branchName: string;
  age: number | null;
  gender: 'MALE' | 'FEMALE' | null;
  diagnosisTag: string | null;
};

/** What the page reads: the totals, the breakdowns, and the visits themselves. */
type Report = {
  window: { from: string; to: string };
  truncated: boolean;
  totals: { visits: number; patients: number; genderUnknown: number; ageUnknown: number };
  byGender: { male: number; female: number; unknown: number };
  byAge: LabeledCount[];
  byMonth: LabeledCount[];
  byDay: KeyedCount[];
  byWeek: KeyedCount[];
  byHour: Array<Count & { hour: number }>;
  topServices: NamedCount[];
  topDoctors: NamedCount[];
  byTag: NamedCount[];
  rows: PatientRow[];
};
const keyAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
const dayLabel = (key: string) => key.slice(5).split('-').reverse().join('/');
const GENDER_AR: Record<'MALE' | 'FEMALE', string> = { MALE: 'ذكر', FEMALE: 'أنثى' };

const PATIENT_CSV_HEAD = ['رقم الحجز', 'المريض', 'آخر ٣ أرقام', 'التاريخ', 'السن', 'النوع', 'الخدمة', 'الطبيب', 'الفرع', 'وسم التشخيص'];
/** How wide Excel draws each of those columns, in the same order. */
const PATIENT_XLSX_WIDTHS = [12, 22, 10, 12, 8, 8, 18, 16, 16, 18];

/** The visit rows as the file wants them: the same «غير محدد» the page shows, never a blank that reads as a zero. */
function patientCsvRows(report: Report) {
  return report.rows.map((row) => [
    row.publicReference,
    row.patientName,
    row.phoneTail,
    row.at.slice(0, 10),
    row.age === null ? 'غير محدد' : String(row.age),
    row.gender ? GENDER_AR[row.gender] : 'غير محدد',
    row.serviceName,
    row.doctorName ?? '',
    row.branchName,
    row.diagnosisTag ?? '',
  ]);
}

/**
 * The same visits for the workbook: the same columns and the same words, but a date typed as a date and an age typed as
 * a number, so the doctor can sort by the day and total the ages instead of reading them as text.
 */
function patientXlsxRows(report: Report): XlsxCell[][] {
  return report.rows.map((row) => [
    { text: row.publicReference },
    { text: row.patientName },
    { text: row.phoneTail },
    xlsxDay(row.at.slice(0, 10)),
    row.age === null ? { text: 'غير محدد' } : { number: row.age },
    { text: row.gender ? GENDER_AR[row.gender] : 'غير محدد' },
    { text: row.serviceName },
    { text: row.doctorName ?? '' },
    { text: row.branchName },
    { text: row.diagnosisTag ?? '' },
  ]);
}

/**
 * One table of bars. The three breakdowns that draw bars are the same table with different rows, so they are written
 * once: a change to how a bar looks reaches all three.
 */
function BarTable({ rows, max }: { rows: Array<{ key: string; label: string; count: number }>; max: number }) {
  return (
    <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
      <tbody>
        {rows.map((row) => (
          <Bar key={row.key} label={row.label} value={row.count} max={max} count={row.count} />
        ))}
      </tbody>
    </table>
  );
}

/**
 * One column of counts: a heading and its rows. Every breakdown on the page is the same shape, so it is written once
 * instead of five times, and a new breakdown cannot drift into a different look.
 */
function CountList({ title, items }: { title: string; items: Array<{ key: string; label: string; visits: number }> }) {
  return (
    <div style={{ minWidth: 200, flex: 1 }}>
      <h3>{title}</h3>
      <ul>
        {items.map((item) => (
          <li key={item.key}>
            {item.label}: {arabicDigits(item.visits)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One bar, drawn as a plain div: no chart library, and it reads on a phone. */
function Bar({ value, max, label, count }: { value: number; max: number; label: string; count: number }) {
  return (
    <tr>
      <th style={{ textAlign: 'start', fontWeight: 400, whiteSpace: 'nowrap' }}>{label}</th>
      <td style={{ width: '100%' }}>
        <span
          style={{
            display: 'inline-block',
            height: 10,
            width: `${max > 0 ? Math.max((value / max) * 100, value ? 3 : 0) : 0}%`,
            background: '#0f766e',
            borderRadius: 3,
            verticalAlign: 'middle',
          }}
        />{' '}
        {arabicDigits(count)}
      </td>
    </tr>
  );
}

/**
 * «التقارير»: the clinic's visits, in one screen.
 *
 * Every number on this page comes from the same set of visits, filtered once: the search, the age range and the
 * diagnosis tag narrow the visits, and the headline, the charts and the list all count exactly those. That is why the
 * page never shows a total that its own chart disagrees with.
 *
 * A patient whose sex or birth date was never written is not dropped and not guessed: the page says how many visits are
 * «غير محدد» beside the split, so a total is never read as complete when it is not.
 */
export default function PatientReportsPanel({
  load,
  base,
  tagsPath,
}: {
  load: Loader;
  base: string;
  /** Where the diagnosis tags come from, so the filter offers the owner's list and nothing else. */
  tagsPath: string;
}) {
  const [from, setFrom] = useState(keyAgo(29));
  const [to, setTo] = useState(cairoDayKey());
  const [q, setQ] = useState('');
  const [minAge, setMinAge] = useState('');
  const [maxAge, setMaxAge] = useState('');
  const [tagId, setTagId] = useState('');
  const [tags, setTags] = useState<Array<{ id: string; nameAr: string }>>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [busy, setBusy] = useState(false);

  const fetchReport = useCallback(async () => {
    setBusy(true);
    const params = new URLSearchParams({ from, to });
    if (q.trim()) params.set('q', q.trim());
    if (minAge) params.set('minAge', minAge);
    if (maxAge) params.set('maxAge', maxAge);
    if (tagId) params.set('tagId', tagId);
    const response = await load(`${base}/patients?${params.toString()}`);
    setBusy(false);
    if (!response.ok) {
      // The server's own words when it has them: a clinic on the free plan is told the reports start at the first
      // level, not handed a generic failure that reads like a broken page.
      const said = (response.data as { message?: string } | null)?.message;
      setError(typeof said === 'string' && said.trim() ? said : 'مقدرناش نقرا التقرير دلوقتي. جرّب تاني.');
      return;
    }
    setError('');
    setReport(response.data as Report);
  }, [load, base, from, to, q, minAge, maxAge, tagId]);

  useEffect(() => {
    void fetchReport();
    // The tag list is the owner's; a failure leaves the filter empty rather than blocking the page.
    void load(tagsPath).then((r) => {
      if (r.ok) {
        const data = r.data as { tags?: Array<{ id: string; nameAr: string }> };
        setTags(Array.isArray(data?.tags) ? data.tags : []);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The visits as a file the clinic can open in Excel, with the same filters the page is showing. */
  const exportCsv = () => {
    if (!report) return;
    downloadCsv(`تقرير-${report.window.from}-${report.window.to}.csv`, PATIENT_CSV_HEAD, patientCsvRows(report));
  };

  /** The same visits as a workbook: real columns, real numbers and real dates rather than a text file named .xlsx. */
  const exportExcel = async () => {
    if (!report) return;
    setExportError('');
    const ok = await downloadXlsx(`تقرير-${report.window.from}-${report.window.to}.xlsx`, {
      name: 'الزيارات',
      title: `تقرير المرضى من ${report.window.from} إلى ${report.window.to}`,
      columns: PATIENT_CSV_HEAD.map((header, i) => ({ header, width: PATIENT_XLSX_WIDTHS[i] })),
      rows: patientXlsxRows(report),
    });
    if (!ok) setExportError(XLSX_FAILED_AR);
  };

  const maxHour = useMemo(() => Math.max(1, ...(report?.byHour ?? []).map((h) => h.visits)), [report]);
  const maxDay = useMemo(() => Math.max(1, ...(report?.byDay ?? []).slice(0, 14).map((d) => d.visits)), [report]);
  const maxAgeBand = useMemo(() => Math.max(1, ...(report?.byAge ?? []).map((a) => a.visits)), [report]);

  if (error)
    return (
      <section className="manage-panel" data-patient-reports-error>
        <p className="note">{error}</p>
      </section>
    );

  return (
    <section className="manage-panel" aria-label="تقارير العيادة" data-patient-reports>
      <div className="section-heading">
        <h2>تقارير العيادة</h2>
        {report && (
          <span data-reports-range>
            {report.window.from} — {report.window.to}
          </span>
        )}
      </div>

      <div className="dir-filter-row" role="group" aria-label="فلاتر التقرير" style={{ flexWrap: 'wrap', gap: 6 }}>
        <label>
          <span>من</span>
          <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label="من تاريخ" />
        </label>
        <label>
          <span>إلى</span>
          <input type="date" value={to} max={cairoDayKey()} onChange={(e) => setTo(e.target.value)} aria-label="إلى تاريخ" />
        </label>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="اسم المريض أو رقم الموبايل"
          aria-label="بحث بالاسم أو الرقم"
        />
        <label>
          <span>السن من</span>
          <input type="number" min={0} max={120} value={minAge} onChange={(e) => setMinAge(e.target.value)} aria-label="السن من" />
        </label>
        <label>
          <span>إلى</span>
          <input type="number" min={0} max={120} value={maxAge} onChange={(e) => setMaxAge(e.target.value)} aria-label="السن إلى" />
        </label>
        <select value={tagId} onChange={(e) => setTagId(e.target.value)} aria-label="وسم التشخيص">
          <option value="">كل الحالات</option>
          {tags.map((tag) => (
            <option key={tag.id} value={tag.id}>
              {tag.nameAr}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-brand btn-sm" disabled={busy} onClick={() => void fetchReport()}>
          {busy ? 'جاري الحساب…' : 'اعرض'}
        </button>
      </div>

      {!report ? (
        <p className="note">جاري تحميل التقرير…</p>
      ) : (
        <>
          <p data-reports-totals>
            {arabicDigits(report.totals.visits)} زيارة · {arabicDigits(report.totals.patients)} مريض · ذكور{' '}
            {arabicDigits(report.byGender.male)} · إناث {arabicDigits(report.byGender.female)} · غير محدد{' '}
            {arabicDigits(report.byGender.unknown)}
          </p>
          <p className="note" data-reports-finished-only>
            التقرير بيعد الزيارات اللي خلصت بس — الحجز اللي لسه مأكدش أو اللي ملغى مش داخل في الأرقام.
          </p>
          {report.totals.genderUnknown > 0 && (
            <p className="note" data-reports-gender-unknown>
              فيه {arabicDigits(report.totals.genderUnknown)} زيارة من غير نوع مسجّل، فمجموع الذكور والإناث أقل من إجمالي الزيارات.
            </p>
          )}
          {report.totals.ageUnknown > 0 && (
            <p className="note" data-reports-age-unknown>
              فيه {arabicDigits(report.totals.ageUnknown)} زيارة من غير تاريخ ميلاد، مش داخلة في فئات السن.
            </p>
          )}
          {report.truncated && (
            <p className="note">الزيارات في المدة دي أكتر من اللي التقرير بيقراه في مرة واحدة، فالأرقام مش كاملة. قلّل المدة.</p>
          )}

          <h3>فئات السن</h3>
          <BarTable rows={report.byAge.map((b) => ({ key: b.key, label: b.labelAr, count: b.visits }))} max={maxAgeBand} />

          <h3>بالساعة</h3>
          <BarTable
            rows={report.byHour.filter((h) => h.visits > 0).map((h) => ({ key: String(h.hour), label: clock(h.hour), count: h.visits }))}
            max={maxHour}
          />
          {report.byHour.every((h) => h.visits === 0) && <p className="note">مفيش زيارات في المدة دي.</p>}

          <h3>آخر الأيام</h3>
          <BarTable rows={report.byDay.slice(0, 14).map((d) => ({ key: d.key, label: dayLabel(d.key), count: d.visits }))} max={maxDay} />

          <div className="report-split" style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
            <CountList title="بالشهر" items={report.byMonth.map((m) => ({ key: m.key, label: m.labelAr, visits: m.visits }))} />
            <CountList title="بالأسبوع" items={report.byWeek.slice(0, 8).map((w) => ({ key: w.key, label: w.key, visits: w.visits }))} />
            <CountList title="أعلى الخدمات" items={report.topServices.map((s) => ({ key: s.name, label: s.name, visits: s.visits }))} />
            <CountList title="أعلى الأطباء" items={report.topDoctors.map((d) => ({ key: d.name, label: d.name, visits: d.visits }))} />
            {report.byTag.length > 0 && (
              <CountList title="الحالات المشابهة" items={report.byTag.map((t) => ({ key: t.name, label: t.name, visits: t.visits }))} />
            )}
          </div>

          <div className="section-heading">
            <h3>الزيارات</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={exportCsv} disabled={!report.rows.length}>
              تنزيل ملف (CSV)
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void exportExcel()} disabled={!report.rows.length}>
              تنزيل ملف (Excel)
            </button>
          </div>
          {exportError && <p className="note">{exportError}</p>}
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'start' }}>المريض</th>
                <th style={{ textAlign: 'start' }}>التاريخ</th>
                <th style={{ textAlign: 'start' }}>السن</th>
                <th style={{ textAlign: 'start' }}>النوع</th>
                <th style={{ textAlign: 'start' }}>الخدمة</th>
                <th style={{ textAlign: 'start' }}>الوسم</th>
              </tr>
            </thead>
            <tbody>
              {report.rows.slice(0, 200).map((row) => (
                <tr key={row.bookingId}>
                  <td>
                    {row.patientName} <span className="note">{row.publicReference}</span>
                  </td>
                  <td>{row.at.slice(0, 10)}</td>
                  <td>{row.age === null ? 'غير محدد' : arabicDigits(row.age)}</td>
                  <td>{row.gender ? GENDER_AR[row.gender] : 'غير محدد'}</td>
                  <td>{row.serviceName}</td>
                  <td>{row.diagnosisTag ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* «مرفقات الأشعة والتحاليل»: the place is here and stays closed until the owner's consent and legal review
              is settled. Nothing is uploaded, nothing is read, and no patient file is touched. */}
          <section className="manage-panel" aria-disabled="true" data-reports-attachments-placeholder>
            <h3>مرفقات الأشعة والتحاليل</h3>
            <p className="note">مؤجلة لحد ما قرار الموافقة والمراجعة القانونية يخلص. المكان محفوظ هنا، ومفيش أي بيانات بتتجمع.</p>
          </section>
        </>
      )}
    </section>
  );
}
