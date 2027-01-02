'use client';

import { useCallback, useMemo, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';
import { arabicDigits, figure } from '../_lib/digits';
import { cairoDayKey } from '../_lib/cairo';
import { downloadCsv } from '../_lib/csv';
import { ReportBars, ReportCard, ReportFunnel, ReportSkeleton, ReportStat, ReportStats } from './ReportBlocks';
import { downloadXlsx, XLSX_FAILED_AR, xlsxDay, type XlsxCell } from '../_lib/xlsx';

type Loader = (path: string, method?: string, body?: unknown, signal?: AbortSignal) => Promise<{ ok: boolean; data: unknown }>;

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

/** What a clinic on the free plan reads: its own real numbers for this month, and where the full report opens. */
type LockedReport = {
  locked: true;
  message: string;
  summary: { month: string; visits: number; noShows: number; avgWaitMinutes: number | null };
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
  /**
   * The same filters over the window before this one. Absent or null when there is nothing honest to compare against:
   * the API sends it only when that window held enough visits for a percentage to mean something.
   */
  /** Where the bookings of this window ended up. Absent or null when nothing started in it. */
  funnel?: {
    started: number;
    steps: Array<{ key: 'started' | 'confirmed' | 'attended' | 'noShow'; labelAr: string; count: number; pct: number }>;
  } | null;
  comparison?: {
    window: { from: string; to: string };
    visits: { pct: number; direction: 'up' | 'down' | 'flat'; text: string };
    patients: { pct: number; direction: 'up' | 'down' | 'flat'; text: string };
  } | null;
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
  const [locked, setLocked] = useState<LockedReport | null>(null);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [busy, setBusy] = useState(false);

  const fetchReport = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      const params = new URLSearchParams({ from, to });
      if (q.trim()) params.set('q', q.trim());
      if (minAge) params.set('minAge', minAge);
      if (maxAge) params.set('maxAge', maxAge);
      if (tagId) params.set('tagId', tagId);
      const response = await load(`${base}/patients?${params.toString()}`, 'GET', undefined, signal);
      if (signal?.aborted) return;
      setBusy(false);
      if (!response.ok) {
        // The server's own words when it has them: a clinic on the free plan is told the reports start at the first
        // level, not handed a generic failure that reads like a broken page.
        const said = (response.data as { message?: string } | null)?.message;
        setError(typeof said === 'string' && said.trim() ? said : 'مقدرناش نقرا التقرير دلوقتي. جرّب تاني.');
        return;
      }
      setError('');
      const data = response.data as Report | LockedReport;
      if ((data as LockedReport)?.locked) {
        setLocked(data as LockedReport);
        setReport(null);
        return;
      }
      setLocked(null);
      setReport(data as Report);
    },
    [load, base, from, to, q, minAge, maxAge, tagId],
  );

  /**
   * The page's first read: the report for the filters it opened with, and the owner's tag list beside it. It follows
   * `load` and `tagsPath` only, so changing a filter never wipes what he typed — that is a fresh press, not a mount.
   */
  const firstRead = useCallback(
    async (signal?: AbortSignal) => {
      void fetchReport(signal);
      // The tag list is the owner's; a failure leaves the filter empty rather than blocking the page.
      const r = await load(tagsPath, 'GET', undefined, signal);
      if (signal?.aborted) return;
      if (r.ok) {
        const data = r.data as { tags?: Array<{ id: string; nameAr: string }> };
        setTags(Array.isArray(data?.tags) ? data.tags : []);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [load, tagsPath],
  );

  useCancelledRead(firstRead);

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

  /** «٣٠ يوم / ٩٠ يوم / سنة»: the same window the two date fields hold, set in one press. */
  const quickRange = (days: number) => {
    setTo(cairoDayKey());
    setFrom(keyAgo(days - 1));
  };
  const activeRange = [30, 90, 365].find((d) => from === keyAgo(d - 1) && to === cairoDayKey()) ?? null;

  if (error)
    return (
      <section className="manage-panel" data-patient-reports-error>
        <p className="note">{error}</p>
      </section>
    );

  if (locked)
    return (
      <section className="manage-panel" aria-label="تقارير العيادة" data-patient-reports-locked>
        <div className="section-heading">
          <h2>تقارير العيادة</h2>
          <span className="note">أرقام العيادة الحقيقية للشهر ده</span>
        </div>
        <div className="rep-stats">
          <div className="rep-stat">
            <strong>{figure(locked.summary.visits)}</strong>
            <span>زيارة الشهر ده</span>
          </div>
          <div className="rep-stat">
            <strong>{figure(locked.summary.noShows)}</strong>
            <span>ما حضروش</span>
          </div>
          <div className="rep-stat">
            <strong>{locked.summary.avgWaitMinutes === null ? '—' : figure(locked.summary.avgWaitMinutes)}</strong>
            <span>متوسط الانتظار (دقيقة)</span>
          </div>
        </div>
        <p className="note" data-reports-locked-message>
          🔒 {locked.message}
        </p>
      </section>
    );

  return (
    <section className="manage-panel" aria-label="تقارير العيادة" data-patient-reports>
      <div className="section-heading">
        <h2>تقارير العيادة</h2>
        <span className="rep-head-tools">
          {report && (
            <span data-reports-range className="note">
              {report.window.from} — {report.window.to}
            </span>
          )}
          <span className="rep-ranges" role="group" aria-label="مدة التقرير">
            {[
              { days: 30, label: '٣٠ يوم' },
              { days: 90, label: '٩٠ يوم' },
              { days: 365, label: 'سنة' },
            ].map((option) => (
              <button
                key={option.days}
                type="button"
                className={`chip btn-sm${activeRange === option.days ? ' on' : ''}`}
                aria-pressed={activeRange === option.days}
                onClick={() => quickRange(option.days)}
              >
                {option.label}
              </button>
            ))}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={exportCsv} disabled={!report?.rows.length}>
            تنزيل ملف (CSV)
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void exportExcel()} disabled={!report?.rows.length}>
            تنزيل ملف (Excel)
          </button>
        </span>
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
        <ReportSkeleton />
      ) : (
        <>
          <ReportStats>
            <ReportStat
              label="الزيارات"
              value={figure(report.totals.visits)}
              hint={`${arabicDigits(report.totals.patients)} مريض`}
              delta={report.comparison?.visits}
            />
            <ReportStat
              label="المرضى"
              value={figure(report.totals.patients)}
              hint="باسم ورقم مختلفين"
              delta={report.comparison?.patients}
            />
            <ReportStat
              label="ذكور / إناث"
              value={`${figure(report.byGender.male)} / ${figure(report.byGender.female)}`}
              hint={report.byGender.unknown ? `${arabicDigits(report.byGender.unknown)} غير محدد` : 'كل الزيارات مسجّلة'}
            />
            <ReportStat
              label="أعلى خدمة"
              value={report.topServices[0] ? figure(report.topServices[0].visits) : '—'}
              hint={report.topServices[0]?.name ?? 'مفيش زيارات'}
            />
          </ReportStats>
          {report.comparison ? (
            <p className="note" data-reports-comparison-window>
              المقارنة مع {report.comparison.window.from} — {report.comparison.window.to}، نفس الفلاتر ونفس عدد الأيام.
            </p>
          ) : null}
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

          {report.funnel ? (
            <ReportCard
              title="مسار الحجز"
              subtitle="كل حجز في المدة، ووصَل لفين"
              footer="الحجز اللي لسه مااتأكدش، أو اتلغى أو انتهت صلاحيته، داخل في «حجز بدأ» ومش داخل في «اتأكد»."
            >
              <ReportFunnel
                rows={report.funnel.steps.map((step) => ({
                  key: step.key,
                  label: step.labelAr,
                  count: step.count,
                  pct: step.pct,
                }))}
                started={report.funnel.started}
              />
            </ReportCard>
          ) : (
            <ReportCard title="مسار الحجز" subtitle="كل حجز في المدة، ووصَل لفين">
              <p className="rep-empty-inline">مفيش حجوزات في المدة دي.</p>
            </ReportCard>
          )}

          <ReportCard title="فئات السن" subtitle="الزيارات بحسب سن المريض في آخر يوم في المدة">
            <ReportBars
              rows={report.byAge.map((b) => ({ key: b.key, label: b.labelAr, value: b.visits }))}
              max={maxAgeBand}
              emptyLabel="مفيش زيارات فيها تاريخ ميلاد في المدة دي."
            />
          </ReportCard>

          <ReportCard title="بالساعة" subtitle="الزيارات بحسب ساعة اليوم في توقيت القاهرة">
            <ReportBars
              rows={report.byHour.filter((h) => h.visits > 0).map((h) => ({ key: String(h.hour), label: clock(h.hour), value: h.visits }))}
              max={maxHour}
              emptyLabel="مفيش زيارات في المدة دي."
            />
          </ReportCard>

          <ReportCard title="آخر الأيام" subtitle="آخر ١٤ يوم في المدة، الأحدث الأول">
            <ReportBars
              rows={report.byDay.slice(0, 14).map((d) => ({ key: d.key, label: dayLabel(d.key), value: d.visits }))}
              max={maxDay}
              emptyLabel="مفيش زيارات في آخر الأيام."
            />
          </ReportCard>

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
          </div>
          {exportError && <p className="note">{exportError}</p>}
          <p className="table-hint">اسحب لعرض باقي الأعمدة</p>
          <div className="table-scroll">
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
          </div>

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
