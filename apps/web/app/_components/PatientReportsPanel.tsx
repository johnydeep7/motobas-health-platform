'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { arabicDigits } from '../_lib/digits';
import { cairoDayKey } from '../_lib/cairo';

type Loader = (path: string) => Promise<{ ok: boolean; data: unknown }>;

type Report = {
  window: { from: string; to: string };
  filters: { q: string | null; minAge: number | null; maxAge: number | null; tagId: string | null; tagName: string | null };
  matched: number;
  truncated: boolean;
  totals: { visits: number; patients: number; genderUnknown: number; ageUnknown: number };
  byGender: { male: number; female: number; unknown: number };
  byAge: Array<{ key: string; labelAr: string; visits: number }>;
  byMonth: Array<{ key: string; labelAr: string; visits: number }>;
  byDay: Array<{ key: string; visits: number }>;
  byWeek: Array<{ key: string; visits: number }>;
  byHour: Array<{ hour: number; visits: number }>;
  topServices: Array<{ name: string; visits: number }>;
  topDoctors: Array<{ name: string; visits: number }>;
  byTag: Array<{ name: string; visits: number }>;
  rows: Array<{
    bookingId: string;
    publicReference: string;
    patientName: string;
    phoneTail: string;
    at: string;
    serviceName: string;
    doctorName: string | null;
    branchName: string;
    age: number | null;
    gender: 'MALE' | 'FEMALE' | null;
    diagnosisTag: string | null;
  }>;
};

const keyAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
const dayLabel = (key: string) => key.slice(5).split('-').reverse().join('/');
const GENDER_AR: Record<'MALE' | 'FEMALE', string> = { MALE: 'ذكر', FEMALE: 'أنثى' };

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
      setError('مقدرناش نقرا التقرير دلوقتي. جرّب تاني.');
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
    const head = ['رقم الحجز', 'المريض', 'آخر ٣ أرقام', 'التاريخ', 'السن', 'النوع', 'الخدمة', 'الطبيب', 'الفرع', 'وسم التشخيص'];
    const line = (cells: string[]) => cells.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',');
    const body = report.rows.map((row) =>
      line([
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
      ]),
    );
    // A byte-order mark so Excel reads the Arabic as Arabic and not as boxes.
    const csv = '\uFEFF' + [line(head), ...body].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `تقرير-${report.window.from}-${report.window.to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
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
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
            <tbody>
              {report.byAge.map((band) => (
                <Bar key={band.key} label={band.labelAr} value={band.visits} max={maxAgeBand} count={band.visits} />
              ))}
            </tbody>
          </table>

          <h3>بالساعة</h3>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
            <tbody>
              {report.byHour
                .filter((h) => h.visits > 0)
                .map((h) => (
                  <Bar key={h.hour} label={clock(h.hour)} value={h.visits} max={maxHour} count={h.visits} />
                ))}
            </tbody>
          </table>
          {report.byHour.every((h) => h.visits === 0) && <p className="note">مفيش زيارات في المدة دي.</p>}

          <h3>آخر الأيام</h3>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
            <tbody>
              {report.byDay.slice(0, 14).map((day) => (
                <Bar key={day.key} label={dayLabel(day.key)} value={day.visits} max={maxDay} count={day.visits} />
              ))}
            </tbody>
          </table>

          <div className="report-split" style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
            <div style={{ minWidth: 200, flex: 1 }}>
              <h3>بالشهر</h3>
              <ul>
                {report.byMonth.map((month) => (
                  <li key={month.key}>
                    {month.labelAr}: {arabicDigits(month.visits)}
                  </li>
                ))}
              </ul>
            </div>
            <div style={{ minWidth: 200, flex: 1 }}>
              <h3>بالأسبوع</h3>
              <ul>
                {report.byWeek.slice(0, 8).map((week) => (
                  <li key={week.key}>
                    {week.key}: {arabicDigits(week.visits)}
                  </li>
                ))}
              </ul>
            </div>
            <div style={{ minWidth: 200, flex: 1 }}>
              <h3>أعلى الخدمات</h3>
              <ul>
                {report.topServices.map((service) => (
                  <li key={service.name}>
                    {service.name}: {arabicDigits(service.visits)}
                  </li>
                ))}
              </ul>
            </div>
            <div style={{ minWidth: 200, flex: 1 }}>
              <h3>أعلى الأطباء</h3>
              <ul>
                {report.topDoctors.map((doctor) => (
                  <li key={doctor.name}>
                    {doctor.name}: {arabicDigits(doctor.visits)}
                  </li>
                ))}
              </ul>
            </div>
            {report.byTag.length > 0 && (
              <div style={{ minWidth: 200, flex: 1 }}>
                <h3>الحالات المشابهة</h3>
                <ul>
                  {report.byTag.map((tagRow) => (
                    <li key={tagRow.name}>
                      {tagRow.name}: {arabicDigits(tagRow.visits)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="section-heading">
            <h3>الزيارات</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={exportCsv} disabled={!report.rows.length}>
              تنزيل CSV
            </button>
          </div>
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
