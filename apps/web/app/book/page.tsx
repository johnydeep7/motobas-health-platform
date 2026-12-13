'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiBase } from '../_lib/api-base';
import { apiClient } from '../_lib/api-client';
import { normalizeDigits, normalizePhone } from '../_lib/digits';
import { arValidity, arMsg } from '../_lib/ar-validate';
import { answerBookingChallenge } from '../_lib/booking-challenge';
import { markBookedNow } from '../_lib/announcements';
import { saveBookingHere } from '../_lib/saved-booking';
import AddToCalendar from '../_components/AddToCalendar';
import PatientReminders from '../_components/PatientReminders';
import TurnstileGate from '../_components/TurnstileGate';
import { addressMapLink } from '../_lib/clinic';
import { BOOKED_EVENT } from '../_components/InstallPrompt';
import { track } from '../_lib/track';
import { cairoDayKey, cairoHour, relativeDayLabel } from '../_lib/cairo';

type Slot = { id: string; startsAt: string; endsAt: string; remainingCapacity: number };
type ServiceDetail = { medicalService: { nameAr: string }; bookingMode: string; preparationInstructions: string | null; branch: { name: string; addressLine: string; phone: string | null; organizationId: string; organization: { name: string }; village: { nameAr: string } } };
type Result = { publicReference: string; manageToken: string; status: string; payment?: { checkoutUrl: string; amountCents: number; expiresAt: string } };
/** The booking notice, served by the API so the words on the page and the words stored on the booking are one string. */
type ConsentNotice = { version: string; title: string; intro: string; points: string[]; agreeLabel: string; privacyPath: string; privacyLabel: string };
const cairoDay = (ms: number) => cairoDayKey(new Date(ms));
/**
 * The days a patient may pick. Computed in the browser, never at build time.
 *
 * A request is for a day, and the clinic confirms the hour later, but the day still has to be one the API will accept
 * as a time ahead of now. Late in the Cairo evening there is no usable hour left today, so «today» is not offered at
 * all rather than offered and then refused: the list starts tomorrow. Direct booking keeps today, because its times
 * come from the clinic's published slots, which are all in the future by construction.
 */
const LAST_REQUEST_HOUR = 18;
export function bookableDays(mode: 'DIRECT' | 'REQUEST', now: Date = new Date()): string[] {
  const start = mode === 'REQUEST' && cairoHour(now) >= LAST_REQUEST_HOUR ? 1 : 0;
  return Array.from({ length: 10 }, (_, i) => cairoDay(now.getTime() + (i + start) * 86400_000));
}
const dayLabel = (d: string, i: number) => relativeDayLabel(d, i);
const timeFmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });

/**
 * The day the patient asked for, as an instant the API will accept.
 *
 * The clinic confirms the exact time later, so 10:00 is only a placeholder for the day; but it still has to be ahead of
 * now. Someone asking for "today" at four in the afternoon was sending a time that had already passed, and the request
 * came back refused with nothing a patient could act on. Today therefore moves to the next round hour plus two.
 */
export function preferredStartFor(day: string): string {
  const asked = new Date(`${day}T10:00:00+02:00`);
  if (asked.getTime() > Date.now()) return asked.toISOString();
  // Today, and 10:00 has gone: the next half hour plus an hour, still on the patient's own day.
  const soon = new Date(Date.now() + 3_600_000);
  soon.setMinutes(soon.getMinutes() <= 30 ? 30 : 60, 0, 0);
  return soon.toISOString();
}

/** Every call this page makes goes through the shared client: same credentials, same cache, same JSON shape. */
const api = apiClient();
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => api(path, 'POST', body, headers);
const get = (path: string) => api(path);

function BookForm() {
  const params = useSearchParams();
  const serviceId = params.get('service') ?? '';
  const queryMode: 'DIRECT' | 'REQUEST' = params.get('mode') === 'REQUEST' ? 'REQUEST' : 'DIRECT';
  // The link decides how the page starts; the service itself decides what it can accept. A shared or stale link that
  // says DIRECT for a service that only takes requests would otherwise fail at the last step.
  const [mode, setMode] = useState<'DIRECT' | 'REQUEST'>(queryMode);
  const [days, setDays] = useState<string[]>([]);
  const [date, setDate] = useState('');
  const [slotsLoading, setSlotsLoading] = useState(mode === 'DIRECT');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotId, setSlotId] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [vtoken, setVtoken] = useState('');
  const [otpOn, setOtpOn] = useState(true); // stays on (safe) until the server says verification is off
  useEffect(() => { void get('/bookings/otp/config').then((r) => { if (r.ok) setOtpOn((r.data as { required?: boolean }).required !== false); }).catch(() => undefined); }, []);
  const [msg, setMsg] = useState('');
  const [botUrl, setBotUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<ServiceDetail | null>(null);
  const [receiptWhen, setReceiptWhen] = useState('');
  const [saveMsg, setSaveMsg] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [consent, setConsent] = useState<ConsentNotice | null>(null);
  const [consentLoading, setConsentLoading] = useState(true);
  const [agreed, setAgreed] = useState(false);
  // The notice is read from the API, not written into this page: the text the patient agrees to is exactly the text the
  // API stores with the booking. No notice, no booking: an agreement to words nobody was shown is not an agreement.
  const loadConsent = () => {
    setConsentLoading(true);
    void get('/bookings/consent')
      // A response that is not the notice leaves the page with no notice, which keeps the button disabled rather than
      // showing a half-rendered agreement.
      .then((r) => { if (!r.ok) return; const body = r.data as ConsentNotice; if (Array.isArray(body?.points) && typeof body.version === 'string' && typeof body.agreeLabel === 'string') setConsent(body); })
      .catch(() => undefined)
      .finally(() => setConsentLoading(false));
  };
  useEffect(() => { loadConsent(); }, []);
  const [idemKey] = useState(() => crypto.randomUUID() + crypto.randomUUID());
  // The Turnstile token, when the widget was ready before the patient pressed the button. Empty is a normal value:
  // the booking goes through either way, and the API treats a missing token as "no second opinion".
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  // The silent challenge is answered while the patient fills the form, so pressing the button feels instant.
  const challenge = useRef<{ answer: Record<string, string>; at: number }>({ answer: {}, at: 0 });
  const refreshChallenge = () => {
    void answerBookingChallenge(apiBase).then((answer) => {
      if (Object.keys(answer).length) challenge.current = { answer, at: Date.now() };
    });
  };
  useEffect(() => { refreshChallenge(); }, []);
  const [serviceMissing, setServiceMissing] = useState(false);
  // One BOOKING_STARTED per visit, however often the detail is re-read.
  const started = useRef(false);

  const [payMethod, setPayMethod] = useState<'CASH_AT_CLINIC' | 'ONLINE'>('CASH_AT_CLINIC');
  const [canOnline, setCanOnline] = useState(false);
  const [priceText, setPriceText] = useState('');
  useEffect(() => {
    if (!serviceId) return;
    void get(`/directory/services/${encodeURIComponent(serviceId)}`).then((r) => { if (r.ok) { const d = r.data as ServiceDetail & { onlinePaymentAvailable?: boolean; price: string | number | null }; setDetail(d); setMode(d.bookingMode === 'REQUEST' ? 'REQUEST' : 'DIRECT'); setCanOnline(!!d.onlinePaymentAvailable); setPriceText(d.price !== null ? `${d.price} جنيه` : '');
        // Funnel step: the patient opened the booking form for this service. Counted once per page load.
        if (!started.current) { started.current = true; track({ type: 'BOOKING_STARTED', organizationId: d.branch.organizationId }); }
      } else { setServiceMissing(true); } }).catch(() => setServiceMissing(true));
  }, [serviceId]);
  useEffect(() => { const d = bookableDays(mode); setDays(d); setDate((current) => (d.includes(current) ? current : d[0])); }, [mode]);
  useEffect(() => { try { const p = JSON.parse(localStorage.getItem('motobas.patient') ?? 'null') as { name: string; phone: string } | null; if (p) { setName((n) => n || p.name); setPhone((v) => v || p.phone); } } catch { /* ignore */ } }, []);
  useEffect(() => {
    if (mode !== 'DIRECT' || !serviceId || !date) return;
    let live = true; setSlots([]); setSlotId(''); setSlotsLoading(true);
    void get(`/directory/services/${encodeURIComponent(serviceId)}/slots?date=${date}`)
      .then((res) => { if (live && res.ok) { const items = (res.data as { items: Slot[] }).items; setSlots(items); if (items[0]) setSlotId(items[0].id); } })
      .catch(() => undefined).finally(() => { if (live) setSlotsLoading(false); });
    return () => { live = false; };
  }, [date, mode, serviceId]);
  async function sendCode() {
    setBusy(true); setMsg(''); setBotUrl('');
    const r = await post('/bookings/otp/request', { phone });
    setBusy(false);
    if (r.ok) { setCodeSent(true); setMsg('بعتنا رمز على رقمك. اكتبه هنا.'); }
    else if (r.status === 409 && (r.data as { code?: string }).code === 'TELEGRAM_NOT_LINKED') { setBotUrl(String((r.data as { botUrl?: string }).botUrl ?? '')); setMsg('افتح بوت تليجرام وشارك رقمك مرة واحدة، وبعدين ارجع واطلب الرمز.'); }
    else setMsg(r.status === 429 ? 'طلبات كتير. استنى دقيقة وجرّب تاني.' : 'مقدرناش نبعت الرمز. راجع الرقم وجرّب تاني.');
  }
  async function verify(c: string = code) {
    setBusy(true); setMsg('');
    const r = await post('/bookings/otp/verify', { phone, code: c });
    setBusy(false);
    if (r.ok) { setVtoken((r.data as { verificationToken: string }).verificationToken); setMsg('الرقم اتأكد.'); }
    else setMsg('الرمز غلط أو منتهي.');
  }
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg('');
    const body: Record<string, unknown> = { branchServiceId: serviceId, mode, patientName: name, patientPhone: normalizePhone(phone), verificationToken: vtoken || undefined, paymentMethod: canOnline ? payMethod : 'CASH_AT_CLINIC', consentAccepted: agreed, consentVersion: consent?.version };
    if (mode === 'DIRECT') body.slotId = slotId; else body.preferredStartAt = preferredStartFor(date);
    if (turnstileToken) body.turnstileToken = turnstileToken;
    // Fresh answer if the one prepared while typing is stale; an empty answer still books, on the API's tighter limits.
    const ready = challenge.current;
    const answer = ready.at !== 0 && Date.now() - ready.at < 60_000 ? ready.answer : await answerBookingChallenge(apiBase);
    challenge.current = { answer: {}, at: 0 };
    const r = await post('/bookings', body, { 'Idempotency-Key': idemKey, ...answer });
    // Whatever happened, the next attempt needs a fresh token: the one just sent is spent.
    setTurnstileReset((n) => n + 1);
    refreshChallenge();
    setBusy(false);
    if (r.ok) {
      // The name and the number are remembered for the next booking on this device; the reference and the management
      // token are remembered too, so "إدارة الحجز" opens this booking instead of asking for the code again. All three
      // stay in this browser only, and the manage page has a button that forgets them.
      try { localStorage.setItem('motobas.patient', JSON.stringify({ name: name.trim(), phone })); } catch { /* ignore */ }
      const created = r.data as Result;
      saveBookingHere(created.publicReference, created.manageToken);
      markBookedNow();
      // The last funnel step: a booking that really exists, with the channel the visitor arrived from.
      track({ type: 'BOOKING_CONFIRMED', detail: created.status === 'CONFIRMED' ? 'CONFIRMED' : 'REQUEST', organizationId: detail?.branch.organizationId });
      // The install offer listens for this: it appears on the confirmation screen, without a page reload.
      window.dispatchEvent(new Event(BOOKED_EVENT));
      setReceiptWhen(mode === 'DIRECT' ? slots.find((s) => s.id === slotId)?.startsAt ?? '' : date);
      setResult(created);
      return;
    }
    setVtoken('');
    const code = (r.data as { code?: string }).code;
    if (code === 'CONSENT_REQUIRED' || code === 'CONSENT_VERSION_MISMATCH') {
      // Either the box went back to unchecked, or the notice changed under this page: show the current words and ask again.
      setAgreed(false); loadConsent();
      setMsg(code === 'CONSENT_VERSION_MISMATCH' ? 'نص الموافقة اتحدّث. اقرأ الكلام الجديد ووافق عليه تاني.' : 'لازم توافق على الملخص قبل ما نحجز.');
      return;
    }
    setMsg(r.status === 409 ? 'الميعاد ده اتحجز. اختار ميعاد تاني.' : r.status === 429 ? 'وصلت للحد الأقصى من الحجوزات على الرقم ده. كلم العيادة.' : r.status === 401 ? 'التحقق خلص. اطلب رمز جديد.' : 'مقدرناش نكمّل الحجز. راجع البيانات.');
  }

  const visitDate = (v: string) => v ? new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short' }).format(new Date(v.length === 10 ? `${v}T10:00:00+02:00` : v)) : 'غير محدد';
  const context = detail && <div className="booking-summary" aria-label="الخدمة والعيادة">
    <p><strong>الخدمة:</strong> {detail.medicalService.nameAr}</p>
    <p><strong>العيادة:</strong> {detail.branch.organization.name} · {detail.branch.name}</p>
    <p><strong>العنوان:</strong> {detail.branch.addressLine}، {detail.branch.village.nameAr}</p>
    <p><a className="chip" href={addressMapLink(detail.branch.organization.name, detail.branch.addressLine, detail.branch.village.nameAr)} target="_blank" rel="noopener noreferrer">الاتجاهات على الخريطة</a></p>
    {detail.preparationInstructions && <p><strong>قبل الزيارة:</strong> {detail.preparationInstructions}</p>}
  </div>;
  async function keepBooking(share: boolean) {
    if (!result) return;
    const link = `${window.location.origin}/manage-booking#r=${encodeURIComponent(result.publicReference)}&t=${encodeURIComponent(result.manageToken)}`;
    const text = `دي بيانات إدارة حجزك. متشاركهاش غير مع حد تثق فيه.\nرقم الحجز: ${result.publicReference}\nرمز الإدارة: ${result.manageToken}\n${link}`;
    try {
      if (share && navigator.share) { await navigator.share({ title: 'بيانات حجز خاصة', text }); setSaveMsg('تم فتح خيارات المشاركة.'); }
      else { await navigator.clipboard.writeText(text); setSaveMsg('اتنسخت بيانات الحجز والرابط. احفظها في مكان خاص.'); }
    } catch (e) { if (!(e instanceof Error && e.name === 'AbortError')) setSaveMsg('مقدرناش ننسخ أو نشارك. احفظ الرقم والرمز في مكان خاص.'); }
  }
  if (!serviceId) return <p className="manage-message">اختار الخدمة من صفحة البحث الأول.</p>;
  if (result) return <div className="booking-summary"><h2>{result.status === 'CONFIRMED' ? 'الحجز اتأكد' : 'استلمنا طلب الحجز'}</h2>
    {context}
    <p><strong>{mode === 'DIRECT' ? 'ميعاد الزيارة:' : 'اليوم المطلوب (لسه مش مؤكد):'}</strong> {mode === 'DIRECT' ? visitDate(receiptWhen) : (receiptWhen ? new Date(`${receiptWhen}T12:00:00+02:00`).toLocaleDateString('ar-EG', { dateStyle: 'full', timeZone: 'Africa/Cairo' }) : 'غير محدد')}</p>
    <p>رقم الحجز: <strong>{result.publicReference}</strong></p>
    <p>رمز الإدارة: <strong dir="ltr" style={{ overflowWrap: 'anywhere', unicodeBidi: 'isolate' }}>{result.manageToken}</strong></p>
    <p className="chips">
      <a className="chip" href="/manage-booking">حجوزاتي · افتح الحجز من غير رمز</a>
      {mode === 'DIRECT' && receiptWhen && <AddToCalendar
        reference={result.publicReference}
        start={receiptWhen}
        summary={`زيارة: ${detail?.medicalService.nameAr ?? 'عيادة'} - ${detail?.branch.organization.name ?? ''}`}
        location={detail ? `${detail.branch.name}، ${detail.branch.addressLine}، ${detail.branch.village.nameAr}` : undefined}
        description={`رقم الحجز: ${result.publicReference}`}
      />}
    </p>
    <PatientReminders reference={result.publicReference} token={result.manageToken} start={mode === 'DIRECT' ? receiptWhen : null} />
    <p className="security-note">الحجز محفوظ على الجهاز ده، فتقدر تفتحه من «إدارة الحجز» من غير ما تكتب الرمز تاني.</p>
    <div className="chips"><button type="button" className="chip" onClick={() => void keepBooking(false)}>انسخ بيانات الحجز</button><button type="button" className="chip" onClick={() => void keepBooking(true)}>مشاركة بيانات الإدارة الخاصة</button></div>
    <p className="security-note">المشاركة الخاصة فيها رمز الإدارة وبتسمح للي يستلمها يغيّر أو يلغي الحجز. شاركها مع شخص موثوق فقط.</p>
    {saveMsg && <p role="status" className="manage-message">{saveMsg}</p>}
    <p><a className="chip" href={`/manage-booking#r=${encodeURIComponent(result.publicReference)}&t=${encodeURIComponent(result.manageToken)}`}>افتح صفحة إدارة الحجز (غيّر الميعاد أو الغي)</a></p>
    <p><a className="chip" href={`https://wa.me/?text=${encodeURIComponent(`حجزي في ميعاد. رقم الحجز: ${result.publicReference}`)}`} target="_blank" rel="noopener noreferrer">ابعت رقم الحجز على واتساب</a></p>
    {result.payment && <p><a className="chip on" href={result.payment.checkoutUrl} rel="noopener noreferrer">ادفع {(result.payment.amountCents / 100).toFixed(2)} جنيه دلوقتي</a><br /><span className="security-note">الحجز بيتلغي لو الدفع ما اتمش خلال {Math.max(1, Math.round((new Date(result.payment.expiresAt).getTime() - Date.now()) / 60000))} دقيقة. لو دفعت وعايز تلغي، العيادة هتتواصل معاك لرد المبلغ.</span></p>}
    {!result.payment && <p className="security-note">الدفع كاش في العيادة.</p>}
    <p className="security-note">رسالة واتساب فيها رقم الحجز بس. رمز الإدارة سري ومش بيتبعت فيها.</p>
    <p className="security-note">احفظ الرقم والرمز دلوقتي. الرمز بيظهر مرة واحدة وبه تقدر تلغي أو تتابع الحجز من صفحة إدارة الحجز. لو ضاع كلم العيادة.</p></div>;
  const needsCode = otpOn && !vtoken;
  if (serviceMissing) return <div className="manage-message" role="alert" style={{ marginTop: 0 }}>
    <strong>الخدمة دي مش موجودة أو مش متاحة للحجز دلوقتي.</strong>
    <p style={{ margin: '8px 0 0' }}>يمكن اللينك قديم أو الخدمة اتشالت. جرّب تدور عليها تاني.</p>
    <p style={{ margin: '12px 0 0' }}><a className="cta cta-brand" style={{ color: '#fff' }} href="/search">دوّر على خدمة تانية</a></p>
  </div>;
  if (detail?.bookingMode === 'CONTACT_ONLY') return <div className="manage-message" role="alert" style={{ marginTop: 0 }}>
    <strong>الخدمة دي بتتم بالتواصل مع المكان، مفيش حجز أونلاين عليها.</strong>
    <p style={{ margin: '8px 0 0' }}>{detail.branch.organization.name}{detail.branch.phone ? <> · <a href={`tel:${detail.branch.phone}`} dir="ltr">{detail.branch.phone}</a></> : null}</p>
    <p style={{ margin: '12px 0 0' }}><a className="cta cta-brand" style={{ color: '#fff' }} href="/search">دوّر على خدمة تانية</a></p>
  </div>;
  return <form className="manage-form" onSubmit={submit}>
    {context}
    <p className="manage-message" style={{ marginTop: 0 }}>{mode === 'DIRECT' ? 'حجز مباشر: اختار يوم وميعاد وخلاص.' : 'طلب حجز: اختار اليوم المناسب والمكان هيتصل بيك لتأكيد الوقت.'}</p>
    <span className="field-label" id="days-l">اختار اليوم</span>
    <div className="chips" role="radiogroup" aria-labelledby="days-l">{days.map((d, i) => <button type="button" role="radio" aria-checked={d === date} className={`chip${d === date ? ' on' : ''}`} key={d} onClick={() => setDate(d)}>{dayLabel(d, i)}</button>)}</div>
    {mode === 'DIRECT' && <>
      <span className="field-label" id="slots-l">المواعيد المتاحة</span>
      {slotsLoading ? <p className="manage-message">لحظة، بنجيب المواعيد...</p> : slots.length ? <div className="chips" role="radiogroup" aria-labelledby="slots-l">{slots.map((s) => <button type="button" role="radio" aria-checked={slotId === s.id} className={`chip${slotId === s.id ? ' on' : ''}`} key={s.id} onClick={() => setSlotId(s.id)}>{timeFmt.format(new Date(s.startsAt))}</button>)}</div> : <p className="manage-message">مفيش مواعيد متاحة في اليوم ده. جرّب يوم تاني{detail?.branch.phone ? <>, أو كلم المكان على <a href={`tel:${detail.branch.phone}`} dir="ltr">{detail.branch.phone}</a></> : null}.</p>}
    </>}
    <span className="field-label" id="pay-l">طريقة الدفع{priceText ? ` (سعر الخدمة ${priceText})` : ''}</span>
    <div className="chips" role="radiogroup" aria-labelledby="pay-l">
      <button type="button" role="radio" aria-checked={payMethod === 'CASH_AT_CLINIC' || !canOnline} className={`chip${payMethod === 'CASH_AT_CLINIC' || !canOnline ? ' on' : ''}`} onClick={() => setPayMethod('CASH_AT_CLINIC')}>كاش في العيادة</button>
      {canOnline && <button type="button" role="radio" aria-checked={payMethod === 'ONLINE'} className={`chip${payMethod === 'ONLINE' ? ' on' : ''}`} onClick={() => setPayMethod('ONLINE')}>دفع أونلاين</button>}
    </div>
    <label htmlFor="name">الاسم</label><input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={120} required {...arValidity(arMsg.name)} />
    <label htmlFor="phone">رقم الموبايل</label><input id="phone" autoComplete="tel" inputMode="tel" dir="ltr" value={phone} onChange={(e) => { setPhone(normalizeDigits(e.target.value)); setVtoken(''); setCodeSent(false); }} pattern="\+?[0-9]{8,15}" required {...arValidity(arMsg.phone)} />
    {needsCode && <>
      {!codeSent ? <button type="button" disabled={busy || !phone} onClick={() => void sendCode()}>ابعتلي رمز التحقق</button> : <>
        <label htmlFor="code">رمز التحقق (6 أرقام)</label><input id="code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" value={code} onChange={(e) => { const c = normalizeDigits(e.target.value).replace(/\D/g, ""); setCode(c); if (c.length === 6) void verify(c); }} maxLength={6} required {...arValidity(arMsg.code)} />
        <button type="button" disabled={busy || code.length !== 6} onClick={() => void verify(code)}>تحقق</button></>}
    </>}
    {(needsCode || (mode === 'DIRECT' && !slotId) || (!!consent && !agreed)) && !busy && <p className="hint">{needsCode ? 'اكتب اسمك ورقمك وتحقق منه عشان تكمل.' : mode === 'DIRECT' && !slotId ? 'اختار ميعاد.' : 'وافق على الملخص عشان تكمل.'}</p>}
    <section className="consent-box" aria-labelledby="consent-h">
      <h2 id="consent-h">{consent?.title ?? 'قبل ما تأكد الحجز'}</h2>
      {consent ? <>
        <p>{consent.intro}</p>
        <ul>{consent.points.map((point) => <li key={point}>{point}</li>)}</ul>
        <p><a href={consent.privacyPath} target="_blank" rel="noopener noreferrer">{consent.privacyLabel}</a></p>
        <label className="consent-agree" htmlFor="consent-agree">
          <input id="consent-agree" type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} required />
          <span>{consent.agreeLabel}</span>
        </label>
      </> : <p className="hint">{consentLoading ? 'لحظة، بنجيب نص الموافقة...' : 'مقدرناش نجيب نص الموافقة. حدّث الصفحة عشان تكمل.'}</p>}
    </section>
    <TurnstileGate onToken={setTurnstileToken} resetSignal={turnstileReset} />
    <button type="submit" disabled={busy || !detail || needsCode || (mode === 'DIRECT' && !slotId) || !consent || !agreed}>{mode === 'DIRECT' ? 'تأكيد الحجز' : 'ابعت طلب الحجز'}</button>
    {msg && <p className="manage-message" role="alert">{msg}</p>}
    {botUrl.startsWith('https://t.me/') && <p><a href={botUrl} target="_blank" rel="noreferrer">افتح بوت تليجرام</a></p>}
  </form>;
}

export default function BookPage() {
  return <main className="shell manage-page">
    <header className="topbar"><a href="/" className="brand">ميعاد</a><nav className="top-links"><a href="/search">البحث</a><a href="/manage-booking">إدارة الحجز</a></nav></header>
    <section className="manage-panel"><h1>احجز ميعادك</h1>
      <Suspense fallback={<p>لحظة...</p>}><BookForm /></Suspense></section>
  </main>;
}
