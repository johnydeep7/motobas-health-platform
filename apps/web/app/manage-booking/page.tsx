'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiClient } from '../_lib/api-client';
import { normalizeDigits } from '../_lib/digits';
import { arValidity, arMsg } from '../_lib/ar-validate';
import { loadSavedBooking, forgetSavedBooking } from '../_lib/saved-booking';
import { track } from '../_lib/track';
import { serverErrorText } from '../_lib/server-error';
import AddToCalendar from '../_components/AddToCalendar';
import PatientReminders from '../_components/PatientReminders';
import PatientFollowUp from '../_components/PatientFollowUp';
import PatientVisitAttachments from '../_components/PatientVisitAttachments';
import { addressMapLink, phoneDisplay } from '../_lib/clinic';
import { formatPrice, PRICE_UNVERIFIED_AR } from '../_lib/facility';
import SiteHeader from '../_components/SiteHeader';
import Breadcrumbs from '../_components/Breadcrumbs';
import { doctorName } from '../_lib/names';
import BookingPrint from '../_components/BookingPrint';
import { renderWhatsappMessage, whatsappLink } from '@motobas/contracts';
import { useWhatsappTemplates } from '../_lib/whatsapp-client';

const api = apiClient();

type ManagedBooking = {
  publicReference: string;
  status: string;
  mode: string;
  createdAt: string;
  confirmedStartAt: string | null;
  confirmedEndAt: string | null;
  preferredStartAt: string | null;
  cancellationReason: string | null;
  paymentMethod?: string;
  payment?: { status: string; amountCents: number } | null;
  service?: {
    id: string;
    name: string;
    doctorName: string | null;
    clinicName: string;
    /** The clinic's own name, beside the branch's, for the confirmation the patient sends. */
    clinicOrganization?: string | null;
    clinicPhone: string | null;
    /** «واتساب»: the number the confirmation opens, from the branch's own record; null = no button. */
    clinicWhatsapp?: string | null;
    address: string;
    price?: number | null;
    priceUnverified?: boolean;
    currency?: string;
  } | null;
  history?: Array<{ kind: string; at: string; previousStartAt: string | null; note: string | null }>;
  review?: { rating: number; comment: string | null; replyText: string | null; repliedAt: string | null; createdAt: string } | null;
  canReview?: boolean;
  /**
   * The clinic's cancellation window: how many hours before the visit it closes, and whether it is closed now. The page
   * says why before the patient presses anything; the server refuses the same way if the page is out of date.
   */
  cancellation?: { cutoffHours: number; closesAt: string | null; canCancel: boolean; reasonAr: string | null } | null;
  /**
   * «كود واتساب»: whether this booking still waits for its code. Absent while the owner's switch is closed, which is why
   * the block below simply does not appear on a site that never opened the feature.
   */
  code?: { required: boolean; status?: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'EXPIRED'; expiresAt?: string; attemptsLeft?: number } | null;
};
type Slot = { id: string; startsAt: string };
/** One visit in the patient's own log: this booking as it was, and the doctor's short note once he wrote one. */
type VisitLogEntry = {
  publicReference: string;
  status: string;
  mode: string;
  at: string;
  clinicName: string;
  serviceName: string;
  doctorName: string | null;
  price: number | null;
  priceUnverified?: boolean;
  currency?: string;
  note: { body: string; updatedAt: string } | null;
};
const payLabels: Record<string, string> = {
  PENDING: 'في انتظار الدفع',
  PAID: 'مدفوع إلكترونيًا',
  FAILED: 'فشل الدفع',
  EXPIRED: 'انتهت مهلة الدفع',
  REFUND_DUE: 'مستحق رد المبلغ (ستتواصل معك العيادة)',
  REFUNDED: 'تم رد المبلغ',
};

/** The tone of a status: the same three colours the site uses for open, waiting and closed. */
const statusTone = (status: string) =>
  status === 'CONFIRMED' || status === 'CHECKED_IN' || status === 'COMPLETED'
    ? 'is-confirmed'
    : status === 'CANCELLED' || status === 'NO_SHOW' || status === 'REJECTED' || status === 'EXPIRED'
      ? 'is-cancelled'
      : 'is-pending';
const statusLabels: Record<string, string> = {
  PENDING: 'طلبك تحت المراجعة',
  CONFIRMED: 'الحجز مؤكد',
  CHECKED_IN: 'تم تسجيل الوصول',
  COMPLETED: 'انتهت الزيارة',
  CANCELLED: 'أُلغي الحجز',
  NO_SHOW: 'لم يحضر',
  EXPIRED: 'انتهت صلاحية الطلب',
  REJECTED: 'رُفض الطلب',
};

/** Every change to the booking, in the patient's words. */
const historyLabels: Record<string, string> = {
  created: 'أُنشئ طلب الحجز',
  confirmed: 'تأكد الميعاد',
  rescheduled: 'تغيّر الميعاد',
  cancelled: 'أُلغي الحجز',
  completed: 'انتهت الزيارة',
  no_show: 'لم يحضر',
  expired: 'انتهت صلاحية الطلب',
};
const money = (amount: number, currency?: string) => formatPrice(amount, currency);

import BookingTimeline from '../_components/BookingTimeline';
import BookingCodeCard from '../_components/BookingCodeCard';
import LiveTurn from '../_components/LiveTurn';

export default function ManageBookingPage() {
  // «واتساب»: the words the confirmation opens with, read once for the page.
  const whatsapp = useWhatsappTemplates();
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
  // What the patient says about the visit, once it has happened.
  const [rating, setRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  /** «سجل الزيارات»: the one visit this booking opened, once the same reference and code proved the booking. */
  const [visits, setVisits] = useState<VisitLogEntry[]>([]);

  const lookup = useCallback(async (ref: string, tok: string) => {
    setBusy(true);
    setMessage('');
    setBooking(null);
    try {
      const res = await api('/bookings/manage/lookup', 'POST', { publicReference: ref.trim(), manageToken: tok.trim() });
      if (!res.ok) throw new Error('لم نتمكن من العثور على الحجز. راجع رقم الحجز ورمز الإدارة.');
      setBooking(res.data as ManagedBooking);
      // The log is a second, optional read: with the owner's switch off the API answers 404 and nothing is drawn.
      try {
        const log = await api('/bookings/manage/visits', 'POST', { publicReference: ref.trim(), manageToken: tok.trim() });
        setVisits(log.ok ? ((log.data as { visits?: VisitLogEntry[] }).visits ?? []) : []);
      } catch {
        setVisits([]);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'حدثت مشكلة في الاتصال. حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  }, []);

  // The link written on the confirmation page keeps the secret after "#", which browsers never send to the server.
  // With no link, the booking this browser made is opened straight away: the patient booked once, and asking them to
  // copy a code they no longer have is the moment they give up and phone the clinic.
  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1));
    const r = h.get('r');
    const t = h.get('t');
    if (r && t) {
      setReference(r);
      setToken(t);
      void lookup(r, t);
      return;
    }
    const saved = loadSavedBooking();
    if (!saved) return;
    setReference(saved.reference);
    setToken(saved.token);
    setFromSaved(true);
    setShowForm(false);
    track({ type: 'SAVED_BOOKING_OPEN', detail: 'manage-page' });
    void lookup(saved.reference, saved.token);
  }, [lookup]);

  /**
   * The page keeps itself honest while the patient leaves it open: every ten seconds it re-reads the booking without a
   * spinner and without clearing what is on screen, so a code that runs out says so and a code the clinic confirmed turns
   * green on its own. A failed refresh changes nothing — the last good answer stays.
   */
  const openReference = booking?.publicReference ?? '';
  useEffect(() => {
    if (!openReference || !reference.trim() || !token.trim()) return;
    let stopped = false;
    const id = setInterval(() => {
      void (async () => {
        const res = await api('/bookings/manage/lookup', 'POST', { publicReference: reference.trim(), manageToken: token.trim() });
        if (!stopped && res.ok) setBooking(res.data as ManagedBooking);
      })();
    }, 10_000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [openReference, reference, token]);

  const forget = () => {
    forgetSavedBooking();
    setFromSaved(false);
    setShowForm(true);
    setBooking(null);
    setReference('');
    setToken('');
    setMessage('حُذف الحجز المحفوظ من هذا الجهاز. اكتب رقم الحجز ورمز الإدارة إذا احتجت العودة إليه.');
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void lookup(reference, token);
  }

  async function openMove() {
    if (!booking?.service) return;
    setMoving(true);
    setLoadingSlots(true);
    setSlots([]);
    setMessage('');
    try {
      const out: Slot[] = [];
      for (let i = 0; i <= 5 && out.length < 12; i++) {
        const d = new Date(Date.now() + i * 86_400_000);
        const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d);
        const res = await api(`/directory/services/${booking.service.id}/slots?date=${iso}`);
        if (res.ok) out.push(...(res.data as { items: Slot[] }).items);
      }
      setSlots(out.slice(0, 12));
      if (!out.length) setMessage('لا توجد مواعيد متاحة في الأيام القادمة. تواصل مع العيادة.');
    } catch {
      setMessage('حدثت مشكلة في الاتصال. حاول مرة أخرى.');
    } finally {
      setLoadingSlots(false);
    }
  }

  async function moveTo(slotId: string) {
    setBusy(true);
    setMessage('');
    try {
      const res = await api('/bookings/manage/reschedule', 'POST', {
        publicReference: reference.trim(),
        manageToken: token.trim(),
        slotId,
      });
      const data = res.data as { code?: string; clinicPhone?: string; message?: string };
      if (!res.ok)
        throw new Error(
          data.code === 'TOO_LATE_TO_CHANGE'
            ? `${serverErrorText(data, 'الإلغاء أو تغيير الميعاد من الموقع بيقفل قبل الزيارة.')}${data.clinicPhone ? ` تواصل مع العيادة على ${data.clinicPhone}.` : ''}`
            : serverErrorText(data, res.status === 409 ? 'تم حجز هذا الميعاد. اختر ميعادًا آخر.' : 'لم نتمكن من تغيير الميعاد.'),
        );
      setMoving(false);
      await lookup(reference, token);
      setMessage('تم تغيير الميعاد.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'حدثت مشكلة في الاتصال. حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!booking) return;
    setBusy(true);
    setMessage('');
    try {
      const res = await api('/bookings/manage/cancel', 'POST', {
        publicReference: reference.trim(),
        manageToken: token.trim(),
        reason: 'إلغاء من صفحة متابعة الحجز',
      });
      if (!res.ok) throw new Error(serverErrorText(res.data, 'لم نتمكن من إلغاء الحجز.'));
      setConfirmCancel(false);
      await lookup(reference, token);
      setMessage('أُلغي الحجز.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'حدثت مشكلة في الاتصال. حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  }

  async function sendReview() {
    if (!rating) {
      setMessage('اختار عدد النجوم الأول.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const res = await api('/bookings/manage/review', 'POST', {
        publicReference: reference.trim(),
        manageToken: token.trim(),
        rating,
        comment: reviewComment.trim() || undefined,
      });
      const data = res.data as { code?: string; message?: string };
      if (!res.ok)
        throw new Error(
          data.code === 'ALREADY_REVIEWED'
            ? 'الزيارة دي اتقيّمت قبل كده.'
            : data.code === 'VISIT_NOT_FINISHED'
              ? 'التقييم بيتفتح بعد الزيارة.'
              : 'لم نتمكن من حفظ التقييم.',
        );
      await lookup(reference, token);
      setMessage('شكرًا، وصل تقييمك للعيادة والدكتور.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'حدثت مشكلة في الاتصال. حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  }

  const date = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat('ar-EG', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(value))
      : 'غير محدد';
  const cancellable = booking && ['PENDING', 'CONFIRMED'].includes(booking.status) && (booking.cancellation?.canCancel ?? true);
  // Why the door is closed, in the clinic's own window: shown instead of the button, never after a failed press.
  const cancelClosed =
    booking && ['PENDING', 'CONFIRMED'].includes(booking.status) && booking.cancellation && !booking.cancellation.canCancel;
  const moved = !!booking?.history?.some((h) => h.kind === 'rescheduled');

  // The reference and the link are the two things the patient needs later, so they can copy them off this page.
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setMessage('تم نسخ رابط المتابعة. احفظه للعودة إلى الحجز في أي وقت.');
    } catch {
      setMessage('لم نتمكن من نسخ الرابط تلقائيًا. انسخه من شريط العنوان.');
    }
  }

  return (
    <main className={`shell manage-page${booking ? ' has-ticket' : ''}`}>
      <SiteHeader back={false} />
      <Breadcrumbs items={[{ label: 'الرئيسية', href: '/' }, { label: 'متابعة الحجز' }]} />
      <section className="manage-panel ticket-panel">
        <h1 className="page-title">متابعة الحجز</h1>
        {fromSaved && (
          <div className="manage-message" role="status">
            فتحنا الحجز الذي أجريته من هذا الجهاز. لا حاجة لكتابة الرمز مرة أخرى.
            <span className="inline-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setShowForm((v) => !v)}>
                {showForm ? 'إخفاء' : 'حجز آخر'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={forget}>
                احذف الحجز المحفوظ من الجهاز
              </button>
            </span>
          </div>
        )}
        {showForm && (
          <p className="intro">
            اكتب رقم الحجز ورمز الإدارة اللذين ظهرا لك في صفحة تأكيد الحجز بعد إتمام الحجز. رقم الحجز يبدأ بـ MTB-، ورمز الإدارة يثبت أن
            الحجز لك فلا يكفي الرقم وحده. لا ترسل الرمز لأحد، ولا تضعه في رسالة أو رابط عام.
          </p>
        )}
        {showForm && (
          <form className="manage-form" onSubmit={submit}>
            <label htmlFor="reference">رقم الحجز</label>
            <input
              id="reference"
              value={reference}
              onChange={(e) => setReference(normalizeDigits(e.target.value))}
              required
              minLength={10}
              maxLength={20}
              autoComplete="off"
              placeholder="MTB-XXXXXXXXXX"
              {...arValidity(arMsg.reference)}
            />
            <label htmlFor="token">رمز إدارة الحجز</label>
            <input
              id="token"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              required
              minLength={32}
              maxLength={100}
              autoComplete="off"
              dir="ltr"
              placeholder="الرمز من صفحة التأكيد"
              {...arValidity(arMsg.token)}
            />
            <button type="submit" disabled={busy}>
              {busy ? 'جارٍ التحقق...' : 'عرض حالة الحجز'}
            </button>
          </form>
        )}
        {message && (
          <p className="manage-message" role="status">
            {message}
          </p>
        )}
        {booking && (
          <section className="booking-summary" aria-live="polite">
            <h2>تفاصيل الحجز</h2>
            <p>
              <strong>رقم الحجز:</strong> <bdi>{booking.publicReference}</bdi>{' '}
              <button className="btn btn-ghost" type="button" onClick={() => void copyLink()}>
                انسخ رابط المتابعة
              </button>{' '}
              {/* «نسخة للطباعة»: the same card on paper, for a patient who wants the number and the code in their hand. */}
              <BookingPrint
                reference={booking.publicReference}
                token={token}
                clinicName={booking.service?.clinicOrganization ?? booking.service?.clinicName ?? null}
                branchName={booking.service?.clinicName ?? null}
                address={booking.service?.address ?? null}
                when={date(booking.confirmedStartAt ?? booking.preferredStartAt)}
                status={statusLabels[booking.status] ?? booking.status}
                serviceName={booking.service?.name ?? null}
                doctorName={booking.service?.doctorName ?? null}
              />
            </p>
            <p>
              <strong>الحالة:</strong>{' '}
              <span className={`status-pill ${statusTone(booking.status)}`}>{statusLabels[booking.status] ?? booking.status}</span>
              {moved && booking.status !== 'CANCELLED' ? ' · تغيّر الميعاد' : ''}
            </p>
            <BookingTimeline
              booking={{
                status: booking.status,
                confirmedStartAt: booking.confirmedStartAt,
                preferredStartAt: booking.preferredStartAt,
                cancellationReason: booking.cancellationReason,
                history: booking.history,
              }}
            />
            {/* «الطابور الحي»: where this booking stands in the clinic's list right now, when the clinic runs a queue. */}
            <LiveTurn reference={booking.publicReference} token={token} />
            {booking.code?.required && (
              <BookingCodeCard
                issued={null}
                status={booking.code}
                onRequestNew={() => api('/bookings/manage/code', 'POST', { publicReference: reference, manageToken: token })}
              />
            )}
            <p>
              <strong>السعر:</strong>{' '}
              {booking.service?.price != null
                ? money(booking.service.price, booking.service.currency)
                : booking.service?.priceUnverified
                  ? PRICE_UNVERIFIED_AR
                  : 'يُحدد في العيادة'}
            </p>
            <p>
              <strong>الدفع:</strong>{' '}
              {booking.paymentMethod === 'ONLINE' && booking.payment
                ? `${payLabels[booking.payment.status] ?? booking.payment.status} (${formatPrice(booking.payment.amountCents / 100, 'EGP')})`
                : 'نقدًا في العيادة'}
            </p>
            <p>
              <strong>نوع الحجز:</strong> {booking.mode === 'DIRECT' ? 'حجز مباشر' : 'طلب حجز'}
            </p>
            <p>
              <strong>ميعاد الزيارة:</strong> {date(booking.confirmedStartAt)}
              {booking.confirmedStartAt && booking.status !== 'CANCELLED' && (
                <>
                  {' '}
                  <AddToCalendar
                    reference={booking.publicReference}
                    start={booking.confirmedStartAt}
                    end={booking.confirmedEndAt}
                    summary={`زيارة: ${booking.service?.name ?? 'عيادة'}${booking.service?.clinicName ? ` - ${booking.service.clinicName}` : ''}`}
                    location={booking.service?.address}
                    description={`رقم الحجز: ${booking.publicReference}`}
                  />
                  {/* «واتساب»: the confirmation the patient sends the clinic, written for them. It only appears when
                      the clinic has a number WhatsApp can open; otherwise the page does not offer a dead button. */}
                  {booking.service?.clinicWhatsapp && (
                    <a
                      className="chip"
                      href={whatsappLink(
                        booking.service.clinicWhatsapp,
                        renderWhatsappMessage(whatsapp.bookingConfirm, {
                          clinic: booking.service.clinicOrganization ?? booking.service.clinicName,
                          branch: booking.service.clinicName,
                          service: booking.service.name,
                          reference: booking.publicReference,
                          when: date(booking.confirmedStartAt),
                        }),
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-manage-whatsapp
                    >
                      ابعت التأكيد للعيادة على واتساب
                    </a>
                  )}
                </>
              )}
            </p>
            {booking.status === 'CONFIRMED' && booking.confirmedStartAt && (
              <>
                <p className="inline-actions">
                  <a
                    className="btn btn-ghost"
                    href={addressMapLink(booking.service?.clinicName ?? 'العيادة', booking.service?.address ?? '', '')}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    الاتجاهات على الخريطة
                  </a>
                </p>
                <PatientReminders reference={booking.publicReference} token={token} start={booking.confirmedStartAt} />
              </>
            )}
            {booking.status === 'PENDING' && (
              <p>
                <strong>الميعاد المطلوب:</strong> {date(booking.preferredStartAt)}
              </p>
            )}
            {booking.cancellationReason && (
              <p>
                <strong>سبب الإلغاء:</strong> {booking.cancellationReason}
              </p>
            )}
            {booking.service && (
              <p>
                <strong>العيادة:</strong> {booking.service.clinicName} · {booking.service.name}
                {booking.service.doctorName ? ` · د. ${doctorName(booking.service.doctorName)}` : ''}
                <br />
                {booking.service.address}
                {booking.service.clinicPhone && (
                  <>
                    {' '}
                    ·{' '}
                    <a href={`tel:${booking.service.clinicPhone}`} dir="ltr">
                      {phoneDisplay(booking.service.clinicPhone)}
                    </a>
                  </>
                )}
              </p>
            )}
            {booking.history && booking.history.length > 0 && (
              <div className="booking-history">
                <h3>سجل الحجز</h3>
                <ol>
                  {booking.history.map((h, i) => (
                    <li key={`${h.kind}-${h.at}-${i}`}>
                      <strong>{historyLabels[h.kind] ?? h.kind}</strong>
                      {h.kind === 'rescheduled' && h.previousStartAt ? ` (كان ${date(h.previousStartAt)})` : ''}
                      {h.kind === 'cancelled' && h.note ? ` · السبب: ${h.note}` : ''}
                      <time dateTime={h.at}>{date(h.at)}</time>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {booking.status === 'CONFIRMED' && booking.service && !cancelClosed && (
              <button className="btn btn-brand" type="button" disabled={busy || loadingSlots} onClick={openMove}>
                غيّر الميعاد
              </button>
            )}
            {loadingSlots && (
              <p role="status" className="loading-note">
                جارٍ تحميل المواعيد...
              </p>
            )}
            {moving && (
              <div className="chips" role="group" aria-label="مواعيد متاحة">
                {slots.map((s) => (
                  <button type="button" className="chip" key={s.id} disabled={busy} onClick={() => moveTo(s.id)}>
                    {date(s.startsAt)}
                  </button>
                ))}
              </div>
            )}
            {cancelClosed && booking?.cancellation?.reasonAr && (
              <p className="note" role="note">
                {booking.cancellation.reasonAr}
              </p>
            )}
            {cancellable && !confirmCancel && (
              <button className="danger-button" type="button" disabled={busy} onClick={() => setConfirmCancel(true)}>
                إلغاء الحجز
              </button>
            )}
            {cancellable && confirmCancel && (
              <div role="group" aria-label="تأكيد إلغاء الحجز" className="booking-summary">
                <p>هل أنت متأكد من إلغاء الحجز؟ لا يمكن التراجع عن الإلغاء.</p>
                <div className="inline-actions">
                  <button type="button" className="danger-button" disabled={busy} onClick={cancel}>
                    نعم، ألغِ الحجز
                  </button>
                  <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setConfirmCancel(false)}>
                    لا، احتفظ بالحجز
                  </button>
                </div>
              </div>
            )}
            {booking.canReview && (
              <div className="booking-summary" aria-label="تقييم الزيارة">
                <h3>كيف كانت الزيارة؟</h3>
                <p className="note">تقييمك بيوصل للعيادة وللدكتور، وبيساعد اللي بعده.</p>
                <div className="inline-actions" role="group" aria-label="النجوم">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={n <= rating ? 'chip on' : 'chip'}
                      aria-pressed={n <= rating}
                      aria-label={`${n} من 5`}
                      onClick={() => setRating(n)}
                    >
                      ★
                    </button>
                  ))}
                </div>
                <label htmlFor="review-comment">كلمة عن الزيارة (اختياري)</label>
                <textarea
                  id="review-comment"
                  className="field-area"
                  rows={3}
                  maxLength={600}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                />
                <button type="button" className="btn btn-brand" disabled={busy || !rating} onClick={() => void sendReview()}>
                  أرسل التقييم
                </button>
              </div>
            )}
            {booking.review && (
              <div className="booking-summary">
                <h3>تقييمك</h3>
                <p>
                  {'★'.repeat(booking.review.rating)}
                  {'☆'.repeat(5 - booking.review.rating)}
                </p>
                {booking.review.comment && <p>{booking.review.comment}</p>}
                {booking.review.replyText && (
                  <p className="note">
                    <strong>رد العيادة:</strong> {booking.review.replyText}
                  </p>
                )}
              </div>
            )}
            {visits.length > 0 && (
              <div className="booking-summary" aria-label="سجل الزيارات">
                <h3>زيارتك</h3>
                <p className="note">
                  دي الزيارة اللي رقم الحجز ده بيفتحها، وملاحظة الدكتور عليها بعد ما الزيارة تخلص. الصفحة بتعرض الزيارة دي بس، مش كل
                  الحجوزات اللي اتعملت بنفس رقم الموبايل.
                </p>
                <ol>
                  {visits.map((v) => (
                    <li key={v.publicReference}>
                      <strong>{v.clinicName}</strong> · {v.serviceName}
                      {v.doctorName ? ` · د. ${doctorName(v.doctorName)}` : ''}
                      <br />
                      {date(v.at)} · {statusLabels[v.status] ?? v.status}
                      {' · '}
                      {v.price != null ? money(v.price, v.currency) : v.priceUnverified ? PRICE_UNVERIFIED_AR : 'يُحدد في العيادة'}
                      {v.note && (
                        <div className="note">
                          <strong>ملاحظة الدكتور:</strong> {v.note.body}
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {reference && token ? <PatientFollowUp reference={reference} token={token} /> : null}
            {reference && token ? <PatientVisitAttachments reference={reference} token={token} /> : null}
            <p className="security-note">هذه الصفحة لا تعرض اسم المريض أو رقم هاتفه. لا تحفظ رمز الإدارة على جهاز مشترك.</p>
            <p className="note">
              عايز تشوف كل زياراتك في كل العيادات في مكان واحد؟ <a href="/my-record">اعمل حساب المريض</a> وخلي العيادة تأكد رقمك أول زيارة.
            </p>
          </section>
        )}
      </section>
      <p className="note page-note">طلب الحجز المعلّق لا يعني تأكيد الميعاد. لا تتأكد الزيارة إلا بظهور حالة «الحجز مؤكد».</p>
    </main>
  );
}
