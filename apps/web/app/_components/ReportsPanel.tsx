'use client';

import { useCallback, useEffect, useState } from 'react';

type Day = { date: string; hours: Array<{ hour: number; bookings: number }>; totals: { bookings: number; activeBookings: number; distinctPatients: number; byStatus: Record<string, number> }; byBranch: Array<{ branchId: string; branch: string; clinic: string; bookings: number }>; truncated: boolean;
  bookings: Array<{ id: string; publicReference: string; patientNameSnapshot: string; patientPhoneSnapshot: string; status: string; mode: string; confirmedStartAt: string | null; preferredStartAt: string | null; operationalNote: string | null; cancellationReason: string | null; createdAt: string; paymentMethod: string; service: string; doctor: string | null; clinic: { name: string }; branch: { name: string }; price: string | number | null; payment: { status: string; amountCents: number; currency: string } | null }> };
type Stats = { from: string; to: string; totals: { bookings: number; activeBookings: number; distinctPatients: number; returningPatients: number; newPatients: number; byStatus: Record<string, number> }; rates: { cancelPct: number | null; noShowPct: number | null; expiredPct: number | null };
  daily: Array<{ date: string; bookings: number }>; weekdays: Array<{ weekday: number; name: string; avgBookings: number }>; hours: Array<{ hour: number; bookings: number }>; services: Array<{ name: string; bookings: number; pct: number | null }>; trendPct: number | null;
  peak: { cells: Array<{ weekday: number; hour: number; n: number }>; max: number; weekdays: string[] };
  forecast: { method: string; confidence: 'insufficient' | 'low' | 'medium'; items: Array<{ date: string; weekday: string; alreadyBooked: number; expected: number | null; low: number; high: number }> }; insights: string[] };
export type Loader = (path: string) => Promise<{ ok: boolean; data: unknown }>;

const STATUS_AR: Record<string, string> = { PENDING: 'قيد المراجعة', CONFIRMED: 'مؤكد', CHECKED_IN: 'وصل', COMPLETED: 'اكتمل', CANCELLED: 'ملغي', NO_SHOW: 'لم يحضر', EXPIRED: 'منتهي', REJECTED: 'مرفوض' };
const fmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
const cairoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const addDaysKey = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Egyptian weeks start on Saturday. */
const startOfWeekKey = (iso: string) => addDaysKey(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 1) % 7));
type Preset = '7' | '30' | '90' | 'week' | 'month' | 'custom';

/** Weekday x hour grid of real bookings: where the traffic actually piles up. Empty cells stay blank, never filled in. */
function PeakGrid({ peak }: { peak: Stats['peak'] }) {
  const max = Math.max(1, peak.max); const hours = Array.from({ length: 24 }, (_, h) => h);
  return <div style={{ overflowX: 'auto' }}>
    <table style={{ borderCollapse: 'collapse', fontSize: 11, minWidth: 420 }}>
      <thead><tr><th />{hours.map((h) => <th key={h} style={{ padding: '0 2px', fontWeight: 400, color: '#475569' }}>{h % 3 === 0 ? h : ''}</th>)}</tr></thead>
      <tbody>{peak.weekdays.map((name, w) => <tr key={name}>
        <th style={{ textAlign: 'start', paddingInlineEnd: 6, whiteSpace: 'nowrap', fontWeight: 600 }}>{name}</th>
        {hours.map((h) => { const n = peak.cells.find((c) => c.weekday === w && c.hour === h)?.n ?? 0;
          return <td key={h} title={`${name} ${String(h).padStart(2, '0')}:00 — ${n} حجز`} style={{ width: 16, height: 16, padding: 0, background: n ? `rgba(15,118,110,${0.15 + 0.85 * (n / max)})` : '#f1f5f9', border: '1px solid #fff' }} />; })}</tr>)}</tbody>
    </table>
    <p style={{ fontSize: 12 }}>كل مربع ساعة، وكل صف يوم، والأغمق أكتر زحمة. أعلى قيمة {peak.max} حجز في ساعة واحدة. المربعات الفاضية معناها مفيش حجوزات في الساعة دي.</p>
  </div>;
}

/** Dependency-free SVG bar chart. Values are drawn left to right in date order; labels are sparse so 30 bars stay readable at 360px. */
function Bars({ data, label, color = '#0f766e', highlight }: { data: Array<{ k: string; v: number }>; label: string; color?: string; highlight?: string }) {
  const max = Math.max(1, ...data.map((d) => d.v)); const w = 300, h = 110, bw = w / Math.max(1, data.length);
  return <figure style={{ margin: 0 }}><svg viewBox={`0 0 ${w} ${h + 18}`} role="img" aria-label={label} style={{ width: '100%', maxWidth: 520 }}>
    {data.map((d, i) => { const bh = (d.v / max) * h; return <g key={d.k}><rect x={i * bw + 1} y={h - bh} width={Math.max(1, bw - 2)} height={bh} fill={d.k === highlight ? '#b45309' : color} rx="2"><title>{`${d.k}: ${d.v}`}</title></rect>
      {(i % Math.ceil(data.length / 6) === 0) && <text x={i * bw} y={h + 13} fontSize="9" fill="#475569">{d.k.slice(-5)}</text>}</g>; })}
    <line x1="0" y1={h} x2={w} y2={h} stroke="#cbd5e1" /></svg><figcaption style={{ fontSize: 13 }}>{label} (أعلى قيمة {max})</figcaption></figure>;
}

/** Spreadsheet-safe CSV (leading = + - @ are neutralised so a patient name cannot run as a formula). UTF-8 BOM so Excel reads Arabic. */
function exportCsv(day: Day) {
  const cell = (v: unknown) => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
  const head = ['التاريخ', 'الوقت', 'الاسم', 'الموبايل', 'الحالة', 'الخدمة', 'الدكتور', 'العيادة', 'الفرع', 'الدفع', 'حالة الدفع', 'السعر', 'ملاحظة', 'مرجع'];
  const time = (b: Day['bookings'][number]) => { const t = b.confirmedStartAt ?? b.preferredStartAt; return t ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }).format(new Date(t)) : ''; };
  const rows = day.bookings.map((b) => [day.date, time(b), b.patientNameSnapshot, b.patientPhoneSnapshot, STATUS_AR[b.status] ?? b.status, b.service, b.doctor ?? '', b.clinic.name, b.branch.name, b.paymentMethod === 'ONLINE' ? 'أونلاين' : 'كاش', b.payment?.status ?? '', b.price ?? '', b.operationalNote ?? '', b.publicReference]);
  const blob = new Blob(['\ufeff' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `bookings-${day.date}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function ReportsPanel({ load, base, extra }: { load: Loader; base: string; extra?: string }) {
  const today = cairoToday();
  const [date, setDate] = useState(today);
  const [preset, setPreset] = useState<Preset>('30'); const [from, setFrom] = useState(addDaysKey(today, -29)); const [to, setTo] = useState(today);
  const range = preset === '7' ? { from: addDaysKey(today, -6), to: today }
    : preset === '90' ? { from: addDaysKey(today, -89), to: today }
      : preset === 'week' ? { from: startOfWeekKey(today), to: today }
        : preset === 'month' ? { from: `${today.slice(0, 7)}-01`, to: today }
          : preset === 'custom' ? { from, to } : { from: addDaysKey(today, -29), to: today };
  const [day, setDay] = useState<Day | null>(null); const [stats, setStats] = useState<Stats | null>(null); const [err, setErr] = useState('');
  const q = (o: string) => `${base}/${o}${extra ? (o.includes('?') ? '&' : '?') + extra : ''}`;
  const run = useCallback(async () => {
    setErr('');
    const [d, s] = await Promise.all([load(q(`day?date=${date}`)), load(q(`analytics?from=${range.from}&to=${range.to}`))]);
    if (d.ok) setDay(d.data as Day); else { setDay(null); setErr('تعذر تحميل حجوزات اليوم (أو دورك مش بيسمح).'); }
    if (s.ok) setStats(s.data as Stats); else setStats(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, range.from, range.to, base, extra, load]);
  useEffect(() => { void run(); }, [run]);

  const card: React.CSSProperties = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 12, margin: '8px 0' };
  const big: React.CSSProperties = { fontSize: 26, fontWeight: 700, margin: 0 };
  return <section aria-label="التقارير" style={{ margin: '16px 0' }}>
    <h2>تقرير اليوم</h2>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <label htmlFor="rep-date">اليوم</label><input id="rep-date" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      <button type="button" onClick={() => setDate(cairoToday())}>النهارده</button>
    </div>
    {err && <p className="manage-message">{err}</p>}
    {day && <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ ...card, flex: 1, minWidth: 110 }}><p style={big}>{day.totals.distinctPatients}</p><p>مريض (بدون إلغاءات)</p></div>
        <div style={{ ...card, flex: 1, minWidth: 110 }}><p style={big}>{day.totals.activeBookings}</p><p>حجز فعّال</p></div>
        <div style={{ ...card, flex: 1, minWidth: 110 }}><p style={big}>{day.totals.bookings}</p><p>كل الحجوزات</p></div>
      </div>
      <p>{Object.entries(day.totals.byStatus).map(([k, v]) => `${STATUS_AR[k] ?? k}: ${v}`).join(' · ') || 'مفيش حجوزات في اليوم ده.'}</p>
      {day.hours.some((h) => h.bookings > 0)
        ? <div style={card}><Bars label={`حجوزات يوم ${day.date} بالساعة (توقيت القاهرة)`} data={day.hours.filter((h) => h.bookings > 0 || (h.hour >= 7 && h.hour <= 23)).map((h) => ({ k: `${String(h.hour).padStart(2, '0')}:00`, v: h.bookings }))} /></div>
        : <p className="manage-message">{day.totals.bookings > 0
          ? `كل حجوزات اليوم ده (${day.totals.bookings}) ملغية، فمفيش ساعات بتتعرض. الأرقام فوق بتوضّح الحجوزات اللي كانت متسجلة.`
          : 'اليوم ده مفيهوش أي حجز مسجل، فمفيش ساعات تتعرض.'}</p>}
      {day.byBranch.length > 1 && <p>{day.byBranch.map((b) => `${b.clinic} / ${b.branch}: ${b.bookings}`).join(' · ')}</p>}
      {day.bookings.length > 0 && <button type="button" onClick={() => exportCsv(day)}>تنزيل كملف Excel (CSV)</button>}
      {day.truncated && <p className="manage-message">النتائج كتير، ظاهر أول 1000 حجز بس.</p>}
      <div className="results-list">{day.bookings.map((b) => <article className="result-card" key={b.id}>
        <h2>{b.patientNameSnapshot} <span className="result-type">{STATUS_AR[b.status] ?? b.status}</span></h2>
        <p>{b.confirmedStartAt ? fmt.format(new Date(b.confirmedStartAt)) : b.preferredStartAt ? `الوقت المفضل: ${fmt.format(new Date(b.preferredStartAt))}` : ''} · {b.service}{b.doctor ? ` · ${b.doctor}` : ''}</p>
        <p>{b.clinic.name} / {b.branch.name}</p>
        <p dir="ltr" style={{ textAlign: 'right' }}>{b.patientPhoneSnapshot} · {b.publicReference}</p>
        <p>{b.paymentMethod === 'ONLINE' ? `دفع أونلاين: ${b.payment ? b.payment.status : 'لسه'}` : 'كاش في العيادة'}{b.price !== null ? ` · السعر ${b.price}` : ''} · اتحجز {fmt.format(new Date(b.createdAt))}</p>
        {b.operationalNote && <p>ملاحظة: {b.operationalNote}</p>}{b.cancellationReason && <p>سبب الإلغاء: {b.cancellationReason}</p>}
      </article>)}</div>
    </>}

    <h2>إحصائيات وتوقعات</h2>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <label htmlFor="rep-preset">الفترة</label>
      <select id="rep-preset" value={preset} onChange={(e) => setPreset(e.target.value as Preset)}>
        <option value="7">آخر 7 أيام</option><option value="30">آخر 30 يوم</option><option value="90">آخر 90 يوم</option>
        <option value="week">الأسبوع ده</option><option value="month">الشهر ده</option><option value="custom">فترة مخصصة</option>
      </select>
      {preset === 'custom' && <>
        <label htmlFor="rep-from">من</label><input id="rep-from" type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
        <label htmlFor="rep-to">إلى</label><input id="rep-to" type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />
      </>}
      <span style={{ fontSize: 13, color: '#475569' }}>من {range.from} إلى {range.to}</span>
    </div>
    {stats && stats.totals.bookings === 0 && <div style={card}>
      <strong>مفيش حجوزات في الفترة من {stats.from} إلى {stats.to}</strong>
      <p style={{ fontSize: 13 }}>الفترة دي مفيهاش أي حجز مسجل، فمفيش أرقام تتعرض. جرّب فترة تانية، أو اختار «فترة مخصصة» وحدد الأيام اللي فيها شغل.</p>
    </div>}
    {stats && stats.totals.bookings > 0 && <>
      <div style={card}><strong>ملاحظات</strong><ul>{stats.insights.map((t) => <li key={t}>{t}</li>)}</ul></div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ ...card, flex: 1, minWidth: 110 }}><p style={big}>{stats.totals.activeBookings}</p><p>حجز في الفترة</p></div>
        <div style={{ ...card, flex: 1, minWidth: 110 }}><p style={big}>{stats.totals.distinctPatients}</p><p>مريض ({stats.totals.newPatients} جديد، {stats.totals.returningPatients} راجع)</p></div>
        <div style={{ ...card, flex: 1, minWidth: 110 }}><p style={big}>{stats.rates.noShowPct ?? '-'}{stats.rates.noShowPct !== null && '%'}</p><p>عدم حضور</p></div>
        <div style={{ ...card, flex: 1, minWidth: 110 }}><p style={big}>{stats.rates.cancelPct ?? '-'}{stats.rates.cancelPct !== null && '%'}</p><p>إلغاء</p></div>
        {stats.trendPct !== null && <div style={{ ...card, flex: 1, minWidth: 110 }}><p style={big}>{stats.trendPct > 0 ? '+' : ''}{stats.trendPct}%</p><p>الاتجاه عن الفترة اللي قبلها</p></div>}
      </div>
      <div style={card}><Bars label="الحجوزات كل يوم" highlight={date} data={stats.daily.map((d) => ({ k: d.date, v: d.bookings }))} /></div>
      <div style={card}><Bars label="متوسط الحجوزات حسب يوم الأسبوع" color="#1d4ed8" data={stats.weekdays.map((d) => ({ k: d.name, v: d.avgBookings }))} />
        <p style={{ fontSize: 12 }}>{stats.weekdays.map((d) => `${d.name} ${d.avgBookings}`).join(' · ')}</p></div>
      <div style={card}><Bars label="الحجوزات حسب الساعة (توقيت القاهرة)" color="#7c3aed" data={stats.hours.map((h) => ({ k: `${String(h.hour).padStart(2, '0')}:00`, v: h.bookings }))} /></div>
      <div style={card}><strong>أوقات الزحمة: يوم الأسبوع × الساعة</strong><PeakGrid peak={stats.peak} /></div>
      <div style={card}><strong>الخدمات الأكثر حجزا</strong>{stats.services.map((s) => <div key={s.name} style={{ margin: '6px 0' }}><span>{s.name}: {s.bookings} ({s.pct}%)</span><div style={{ background: '#e2e8f0', borderRadius: 6 }}><div style={{ width: `${s.pct ?? 0}%`, background: '#0f766e', height: 8, borderRadius: 6 }} /></div></div>)}</div>
      <div style={card}><strong>توقع الأيام الجاية</strong>
        <p style={{ fontSize: 13 }}>{stats.forecast.method}. {stats.forecast.confidence === 'insufficient' ? 'البيانات قليلة، فمفيش توقع دلوقتي.' : stats.forecast.confidence === 'low' ? 'ثقة منخفضة: بيانات قليلة.' : 'ثقة متوسطة. ده تقدير مش ضمان.'}</p>
        <table style={{ width: '100%', fontSize: 14 }}><thead><tr><th>اليوم</th><th>محجوز</th><th>متوقع</th><th>المدى</th></tr></thead><tbody>{stats.forecast.items.map((f) => <tr key={f.date}><td>{f.weekday} {f.date.slice(5)}</td><td>{f.alreadyBooked}</td><td>{f.expected ?? '-'}</td><td>{f.expected === null ? '-' : `${f.low}-${f.high}`}</td></tr>)}</tbody></table></div>
    </>}
  </section>;
}
