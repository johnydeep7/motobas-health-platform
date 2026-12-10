'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiBase } from '../_lib/api-base';
import { normalizeDigits } from '../_lib/digits';
import { arValidity, arMsg } from '../_lib/ar-validate';
import { loadSavedBooking, forgetSavedBooking } from '../_lib/saved-booking';
import { track } from '../_lib/track';
import AddToCalendar from '../_components/AddToCalendar';
import PatientReminders from '../_components/PatientReminders';
import { addressMapLink } from '../_lib/clinic';

type ManagedBooking = {
  publicReference: string;
  status: string;
  mode: string;
  createdAt: string;
  confirmedStartAt: string | null;
  confirmedEndAt: string | null;
  preferredStartAt: string | null;
  cancellationReason: string | null;
  paymentMethod?: string; payment?: { status: string; amountCents: number } | null;
  service?: { id: string; name: string; doctorName: string | null; clinicName: string; clinicPhone: string | null; address: string; price?: number | null; currency?: string } | null;
  history?: Array<{ kind: string; at: string; previousStartAt: string | null; note: string | null }>;
};
type Slot = { id: string; startsAt: string };
const payLabels: Record<string, string> = { PENDING: 'في انتظار الدفع', PAID: 'مدفوع أونلاين', FAILED: 'الدفع فشل', EXPIRED: 'انتهت مهلة الدفع', REFUND_DUE: 'مستحق رد المبلغ (العيادة هتتواصل معاك)', REFUNDED: 'تم رد المبلغ' };

const statusLabels: Record<string, string> = {
  PENDING: 'طلب الحجز قيد المراجعة', CONFIRMED: 'الحجز مؤكد', CHECKED_IN: 'تم تسجيل الوصول',
  COMPLETED: 'اكتملت الزيارة', CANCELLED: 'تم إلغاء الحجز', NO_SHOW: 'لم يتم الحضور',
  EXPIRED: 'انتهت صلاحية الطلب', REJECTED: 'تم رفض الطلب',
};

/** Every change to the booking, in the patient's words. */
const historyLabels: Record<string, string> = {
  created: 'تم إنشاء طلب الحجز', confirmed: 'تم تأكيد الموعد', rescheduled: 'تم تغيير الموعد',
  cancelled: 'تم إلغاء الحجز', completed: 'اكتملت الزيارة', no_show: 'لم يتم الحضور', expired: 'انتهت صلاحية الطلب',
};
const money = (amount: number, currency?: string) => `${amount.toLocaleString('ar-EG')} ${currency && currency !== 'EGP' ? currency : 'جنيه'}`;

export default function ManageBookingPage() {
  const [reference, setReference] = useState('');
  const [token, setToken] = useState('');
  const [booking, setBooking] = useState<ManagedBooking | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const [slots, setSlots] = useState<Slot[]>([]);
  const [moving, setMoving] = useState(false);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  /** True when this booking came from the reference the browser kept, so the code form can stay out of the way. */
  const [fromSaved, setFromSaved] = useState(false);
  const [showForm, setShowForm] = useState(true);

  const lookup = useCallback(async (ref: string, tok: string) => {
    setBusy(true); setMessage(''); setBooking(null);
    try {
      const response = await fetch(`${apiBase}/bookings/manage/lookup`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
        body: JSON.stringify({ publicReference: ref.trim(), manageToken: tok.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error('تعذر العثور على الحجز. راجع رقم الحجز ورمز الإدارة.');
      setBooking(data as ManagedBooking);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'حدث خطأ في الاتصال بالخدمة.'); }
    finally { setBusy(false); }
  }, []);

  // The link written on the confirmation page keeps the secret after "#", which browsers never send to the server.
  // With no link, the booking this browser made is opened straight away: the patient booked once, and asking them to
  // copy a code they no longer have is the moment they give up and phone the clinic.
  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1)); const r = h.get('r'); const t = h.get('t');
    if (r && t) { setReference(r); setToken(t); void lookup(r, t); return; }
    const saved = loadSavedBooking();
    if (!saved) return;
    setReference(saved.reference); setToken(saved.token);
    setFromSaved(true); setShowForm(false);
    track({ type: 'SAVED_BOOKING_OPEN', detail: 'manage-page' });
    void lookup(saved.reference, saved.token);
  }, [lookup]);

  const forget = () => {
    forgetSavedBooking();
    setFromSaved(false); setShowForm(true); setBooking(null); setReference(''); setToken('');
    setMessage('مسحنا الحجز المحفوظ من الجهاز. اكتب رقم الحجز ورمز الإدارة لو محتاج ترجع له.');
  };

  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void lookup(reference, token); }

  async function openMove() {
    if (!booking?.service) return; setMoving(true); setLoadingSlots(true); setSlots([]); setMessage('');
    try {
      const out: Slot[] = [];
      for (let i = 0; i <= 5 && out.length < 12; i++) {
        const d = new Date(Date.now() + i * 86_400_000);
        const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d);
        const res = await fetch(`${apiBase}/directory/services/${booking.service.id}/slots?date=${iso}`, { cache: 'no-store' });
        if (res.ok) out.push(...((await res.json()) as { items: Slot[] }).items);
      }
      setSlots(out.slice(0, 12)); if (!out.length) setMessage('مفيش مواعيد فاضية في الأيام الجاية. كلم العيادة.');
    } catch { setMessage('حدث خطأ في الاتصال بالخدمة.'); }
    finally { setLoadingSlots(false); }
  }

  async function moveTo(slotId: string) {
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`${apiBase}/bookings/manage/reschedule`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
        body: JSON.stringify({ publicReference: reference.trim(), manageToken: token.trim(), slotId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.code === 'TOO_LATE_TO_CHANGE' ? `ينفع تغيير الميعاد من الموقع قبل الزيارة بساعتين على الأقل. كلم العيادة${data.clinicPhone ? ' على ' + data.clinicPhone : ''}.` : response.status === 409 ? 'الميعاد ده اتحجز. اختار ميعاد تاني.' : 'تعذر تغيير الميعاد.');
      setMoving(false); await lookup(reference, token); setMessage('تم تغيير الميعاد.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'حدث خطأ في الاتصال بالخدمة.'); }
    finally { setBusy(false); }
  }

  async function cancel() {
    if (!booking) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`${apiBase}/bookings/manage/cancel`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
        body: JSON.stringify({ publicReference: reference.trim(), manageToken: token.trim(), reason: 'إلغاء من صفحة متابعة الحجز' }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message ?? 'تعذر إلغاء الحجز.');
      setConfirmCancel(false); await lookup(reference, token); setMessage('تم إلغاء الحجز.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'حدث خطأ في الاتصال بالخدمة.'); }
    finally { setBusy(false); }
  }

  const date = (value: string | null) => value ? new Intl.DateTimeFormat('ar-EG', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(value)) : 'غير محدد';
  const cancellable = booking && ['PENDING', 'CONFIRMED'].includes(booking.status);
  const moved = !!booking?.history?.some((h) => h.kind === 'rescheduled');

  // The reference and the link are the two things the patient needs later, so they can copy them off this page.
  async function copyLink() {
    try { await navigator.clipboard.writeText(window.location.href); setMessage('اتنسخ رابط المتابعة. احفظه عشان ترجع للحجز في أي وقت.'); }
    catch { setMessage('مقدرناش ننسخ الرابط تلقائيًا. انسخه من شريط العنوان.'); }
  }

  return <main className="shell manage-page">
    <header className="topbar"><a href="/" className="brand">دليل مطوبس الطبي</a><span>إدارة الحجز</span></header>
    <section className="manage-panel">
      <p className="eyebrow">الخدمات الذاتية للمريض</p>
      <h1>متابعة الحجز</h1>
      {fromSaved && <p className="manage-message" role="status">فتحنا الحجز اللي عملته من الجهاز ده. مفيش داعي تكتب الرمز تاني.
        <span className="chips" style={{ marginTop: 8 }}>
          <button type="button" className="chip" onClick={() => setShowForm((v) => !v)}>{showForm ? 'إخفاء' : 'حجز تاني'}</button>
          <button type="button" className="chip" onClick={forget}>امسح الحجز المحفوظ من الجهاز</button>
        </span>
      </p>}
      {showForm && <p className="intro">أدخل رقم الحجز ورمز الإدارة الذي ظهر لك عند إنشاء الحجز. لا ترسل الرمز لأي شخص ولا تضعه في رابط أو رسالة عامة.</p>}
      {showForm && <form className="manage-form" onSubmit={submit}>
        <label htmlFor="reference">رقم الحجز</label>
        <input id="reference" value={reference} onChange={e => setReference(normalizeDigits(e.target.value))} required minLength={10} maxLength={20} autoComplete="off" placeholder="MTB-XXXXXXXXXX" {...arValidity(arMsg.reference)} />
        <label htmlFor="token">رمز إدارة الحجز</label>
        <input id="token" type="password" value={token} onChange={e => setToken(e.target.value)} required minLength={32} maxLength={100} autoComplete="off" dir="ltr" {...arValidity(arMsg.token)} />
        <button type="submit" disabled={busy}>{busy ? 'جارٍ التحقق...' : 'عرض حالة الحجز'}</button>
      </form>}
      {message && <p className="manage-message" role="status">{message}</p>}
      {booking && <section className="booking-summary" aria-live="polite">
        <h2>تفاصيل الحجز</h2>
        <p><strong>رقم الحجز:</strong> <bdi>{booking.publicReference}</bdi> <button className="chip" type="button" onClick={() => void copyLink()}>انسخ رابط المتابعة</button></p>
        <p><strong>الحالة:</strong> {statusLabels[booking.status] ?? booking.status}{moved && booking.status !== 'CANCELLED' ? ' · اتغيّر الموعد' : ''}</p>
        <p><strong>السعر:</strong> {booking.service?.price != null ? money(booking.service.price, booking.service.currency) : 'يتحدد في العيادة'}</p>
        <p><strong>الدفع:</strong> {booking.paymentMethod === 'ONLINE' && booking.payment ? `${payLabels[booking.payment.status] ?? booking.payment.status} (${(booking.payment.amountCents / 100).toFixed(2)} جنيه)` : 'كاش في العيادة'}</p>
        <p><strong>نوع الحجز:</strong> {booking.mode === 'DIRECT' ? 'حجز مباشر' : 'طلب حجز'}</p>
        <p><strong>موعد الزيارة:</strong> {date(booking.confirmedStartAt)}
          {booking.confirmedStartAt && booking.status !== 'CANCELLED' && <> <AddToCalendar
            reference={booking.publicReference}
            start={booking.confirmedStartAt}
            end={booking.confirmedEndAt}
            summary={`زيارة: ${booking.service?.name ?? 'عيادة'}${booking.service?.clinicName ? ` - ${booking.service.clinicName}` : ''}`}
            location={booking.service?.address}
            description={`رقم الحجز: ${booking.publicReference}`}
          /></>}
        </p>
        {booking.status === 'CONFIRMED' && booking.confirmedStartAt && <>
          <p className="chips"><a className="chip" href={addressMapLink(booking.service?.clinicName ?? 'العيادة', booking.service?.address ?? '', '')} target="_blank" rel="noopener noreferrer">الاتجاهات على الخريطة</a></p>
          <PatientReminders reference={booking.publicReference} token={token} start={booking.confirmedStartAt} />
        </>}
        {booking.status === 'PENDING' && <p><strong>الموعد المطلوب:</strong> {date(booking.preferredStartAt)}</p>}
        {booking.cancellationReason && <p><strong>سبب الإلغاء:</strong> {booking.cancellationReason}</p>}
        {booking.service && <p><strong>العيادة:</strong> {booking.service.clinicName} · {booking.service.name}{booking.service.doctorName ? ` · د. ${booking.service.doctorName}` : ''}<br />{booking.service.address}{booking.service.clinicPhone && <> · <a href={`tel:${booking.service.clinicPhone}`}>{booking.service.clinicPhone}</a></>}</p>}
        {booking.history && booking.history.length > 0 && <div className="booking-history">
          <h3>اللي حصل على الحجز</h3>
          <ol>{booking.history.map((h, i) => <li key={`${h.kind}-${h.at}-${i}`}>
            <strong>{historyLabels[h.kind] ?? h.kind}</strong>
            {h.kind === 'rescheduled' && h.previousStartAt ? ` (كان ${date(h.previousStartAt)})` : ''}
            {h.kind === 'cancelled' && h.note ? ` · السبب: ${h.note}` : ''}
            <time dateTime={h.at}>{date(h.at)}</time>
          </li>)}</ol>
        </div>}
        {booking.status === 'CONFIRMED' && booking.service && <button className="chip" type="button" disabled={busy || loadingSlots} onClick={openMove}>غيّر الميعاد</button>}
        {loadingSlots && <p role="status" className="manage-message">جاري تحميل المواعيد المتاحة...</p>}
        {moving && <div className="chips" role="group" aria-label="مواعيد متاحة">{slots.map((s) => <button type="button" className="chip" key={s.id} disabled={busy} onClick={() => moveTo(s.id)}>{date(s.startsAt)}</button>)}</div>}
        {cancellable && !confirmCancel && <button className="danger-button" type="button" disabled={busy} onClick={() => setConfirmCancel(true)}>إلغاء الحجز</button>}
        {cancellable && confirmCancel && <div role="group" aria-label="تأكيد إلغاء الحجز" className="booking-summary"><p>متأكد إنك عايز تلغي الحجز؟ مش هينفع ترجع عن الإلغاء.</p><div className="chips"><button type="button" className="danger-button" disabled={busy} onClick={cancel}>أيوه، الغي الحجز</button><button type="button" className="chip" disabled={busy} onClick={() => setConfirmCancel(false)}>لا، احتفظ بالحجز</button></div></div>}
        <p className="security-note">هذه الصفحة لا تعرض اسم المريض أو رقم هاتفه. لا تحفظ رمز الإدارة على جهاز مشترك.</p>
      </section>}
    </section>
    <footer>حالة الطلب المعلق لا تعني تأكيد الموعد. لا تعتبر الزيارة مؤكدة إلا عند ظهور حالة «الحجز مؤكد».</footer>
  </main>;
}
