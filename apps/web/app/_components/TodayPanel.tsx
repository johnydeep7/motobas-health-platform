'use client';

import { useCallback, useEffect, useState } from 'react';
import { phoneIsMobile, phoneTel, whatsappTo } from '../_lib/clinic';

/**
 * «شاشة اليوم»: the first thing reception sees when the panel opens.
 *
 * One day at a time, the next patient on top, and one tap for each thing the desk actually does: the patient arrived,
 * the patient did not come, call them, or send the WhatsApp reminder from the clinic's own phone. Nothing new is stored
 * here: the day comes from the same endpoint the reports use, and every action is the same booking action the list
 * already had.
 */
type DayBooking = {
  id: string;
  publicReference: string;
  patientNameSnapshot: string;
  patientPhoneSnapshot: string;
  status: string;
  mode: string;
  preferredStartAt: string | null;
  confirmedStartAt: string | null;
  service: string;
  doctor: string | null;
};
type DayReport = {
  date?: string;
  totals?: { bookings?: number; activeBookings?: number; distinctPatients?: number; byStatus?: Record<string, number> };
  bookings?: DayBooking[];
};

type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: Record<string, unknown> }>;

const STATUS_AR: Record<string, string> = { PENDING: 'قيد المراجعة', CONFIRMED: 'مؤكد', CHECKED_IN: 'وصل', COMPLETED: 'تمت الزيارة', CANCELLED: 'ملغي', NO_SHOW: 'لم يحضر', EXPIRED: 'منتهي', REJECTED: 'مرفوض' };
const timeOnly = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });
const dayKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d);
const dayLabel = (key: string, offset: number) => offset === 0 ? 'اليوم' : offset === 1 ? 'بكرة' : offset === -1 ? 'إمبارح'
  : new Date(`${key}T12:00:00+02:00`).toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric' });

export default function TodayPanel({ call, organizationId, branchId, clinicName, onChanged }: {
  call: Call;
  organizationId: string;
  branchId: string;
  clinicName: string;
  /** The list behind the day screen reloads from the same event, so both views agree after an action. */
  onChanged?: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const [days] = useState(() => {
    const today = new Date();
    return [-1, 0, 1, 2, 3, 4, 5].map((n) => {
      const d = new Date(today.getTime() + n * 86_400_000);
      return { key: dayKey(d), offset: n };
    });
  });
  const [report, setReport] = useState<DayReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [busyId, setBusyId] = useState('');

  const selected = days.find((d) => d.offset === offset) ?? days[1];

  const load = useCallback(async (date: string) => {
    setLoading(true);
    const r = await call(`/bookings/organizations/${organizationId}/branches/${branchId}/day?date=${date}`);
    setLoading(false);
    if (r.ok) setReport(r.data as unknown as DayReport);
    else { setReport(null); setMsg('تعذر تحميل حجوزات اليوم.'); }
  }, [branchId, call, organizationId]);

  useEffect(() => { void load(selected.key); }, [load, selected.key]);

  const act = async (b: DayBooking, action: 'check-in' | 'no-show') => {
    if (action === 'no-show' && !window.confirm(`تسجيل إن ${b.patientNameSnapshot} ماحضرش؟`)) return;
    setBusyId(b.id); setMsg('');
    const r = await call(`/bookings/organizations/${organizationId}/branches/${branchId}/${b.id}/${action}`, 'POST');
    setBusyId('');
    if (!r.ok) { setMsg(action === 'check-in' ? 'مينفعش تسجل الوصول للحجز ده.' : 'مينفعش تسجل الغياب للحجز ده.'); return; }
    setMsg(action === 'check-in' ? `اتسجل وصول ${b.patientNameSnapshot}.` : `اتسجل إن ${b.patientNameSnapshot} ماحضرش.`);
    await load(selected.key);
    onChanged?.();
  };

  const reminder = (b: DayBooking) => {
    const when = b.confirmedStartAt ? timeOnly.format(new Date(b.confirmedStartAt)) : b.preferredStartAt ? timeOnly.format(new Date(b.preferredStartAt)) : '';
    return `تذكير بموعدك في ${clinicName}. رقم الحجز: ${b.publicReference}.${when ? ` الموعد: ${when}.` : ''}`;
  };

  const day = report?.bookings ?? [];
  const byStatus = report?.totals?.byStatus ?? {};
  const now = Date.now();
  const next = offset === 0 ? day.find((b) => b.status === 'CONFIRMED' && b.confirmedStartAt && new Date(b.confirmedStartAt).getTime() >= now - 30 * 60_000) : undefined;
  // The next patient is the card on top, so the list below carries everybody else: no booking appears twice.
  const rows = next ? day.filter((b) => b.id !== next.id) : day;

  return <div className="today-screen">
    <div className="chips" role="group" aria-label="الأيام">
      {days.map((d) => <button key={d.key} type="button" className={`chip${d.offset === offset ? ' on' : ''}`} aria-pressed={d.offset === offset} onClick={() => { setOffset(d.offset); setMsg(''); }}>{dayLabel(d.key, d.offset)}</button>)}
    </div>
    {msg && <p className="manage-message" role="status">{msg}</p>}
    {loading ? <p className="manage-message">جاري تحميل حجوزات اليوم...</p> : <>
      <p className="today-totals" role="status">
        {report?.totals?.activeBookings ?? 0} حجز في اليوم ده
        {byStatus.CHECKED_IN ? ` · وصل ${byStatus.CHECKED_IN}` : ''}
        {byStatus.PENDING ? ` · مستني تأكيد ${byStatus.PENDING}` : ''}
        {byStatus.COMPLETED ? ` · خلصوا ${byStatus.COMPLETED}` : ''}
        {byStatus.NO_SHOW ? ` · ماجوش ${byStatus.NO_SHOW}` : ''}
      </p>
      {next && <article className="result-card result-card-focus" data-booking={next.id}>
        <h2>الجاي: {next.patientNameSnapshot} <span className="result-type">{next.confirmedStartAt ? timeOnly.format(new Date(next.confirmedStartAt)) : ''}</span></h2>
        <p>{next.service}{next.doctor ? ` · د. ${next.doctor}` : ''}</p>
        <p dir="ltr" style={{ textAlign: 'right' }}>{next.patientPhoneSnapshot} · {next.publicReference}</p>
        <div className="result-meta">
          <button type="button" disabled={busyId === next.id} onClick={() => void act(next, 'check-in')}>وصل</button>
          <button type="button" disabled={busyId === next.id} onClick={() => void act(next, 'no-show')}>لم يحضر</button>
          <a className="chip" href={phoneTel(next.patientPhoneSnapshot)}>اتصل</a>
          {phoneIsMobile(next.patientPhoneSnapshot) && <a className="chip" href={whatsappTo(next.patientPhoneSnapshot, reminder(next))} target="_blank" rel="noopener noreferrer">تذكير</a>}
        </div>
      </article>}
      {rows.length ? <div className="results-list">{rows.map((b) => {
        const start = b.confirmedStartAt ?? b.preferredStartAt;
        return <article className="result-card" key={b.id} data-booking={b.id}>
          <h2>{b.patientNameSnapshot} <span className="result-type">{STATUS_AR[b.status] ?? b.status}</span></h2>
          <p>{start ? `${timeOnly.format(new Date(start))}${b.confirmedStartAt ? '' : ' (مقترح)'}` : 'من غير وقت'} · {b.service}{b.doctor ? ` · د. ${b.doctor}` : ''}</p>
          <p dir="ltr" style={{ textAlign: 'right' }}>{b.patientPhoneSnapshot} · {b.publicReference}</p>
          <div className="result-meta">
            {b.status === 'CONFIRMED' && <button type="button" disabled={busyId === b.id} onClick={() => void act(b, 'check-in')}>وصل</button>}
            {(b.status === 'CONFIRMED' || b.status === 'CHECKED_IN') && <button type="button" disabled={busyId === b.id} onClick={() => void act(b, 'no-show')}>لم يحضر</button>}
            <a className="chip" href={phoneTel(b.patientPhoneSnapshot)}>اتصل</a>
            {phoneIsMobile(b.patientPhoneSnapshot) && ['PENDING', 'CONFIRMED'].includes(b.status) && <a className="chip" href={whatsappTo(b.patientPhoneSnapshot, reminder(b))} target="_blank" rel="noopener noreferrer">تذكير</a>}
          </div>
        </article>;
      })}</div> : <div className="empty-state">
        <h2>مفيش حجوزات في اليوم ده</h2>
        <p>الحجوزات الجديدة بتظهر هنا أول ما المريض يحجز، ومعاها إشعار في الجرس. تقدر كمان تسجل حجز تليفون من «حجز تليفون».</p>
      </div>}
    </>}
  </div>;
}
