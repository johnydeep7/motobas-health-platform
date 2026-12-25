'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiBase } from '../_lib/api-base';
import { apiClient } from '../_lib/api-client';
import { normalizeDigits, normalizePhone } from '../_lib/digits';
import { arValidity, arMsg } from '../_lib/ar-validate';

/** The phone the booking form accepts: 8 to 15 digits, with an optional leading + for a country code. */
const PHONE_PATTERN = /^\+?[0-9]{8,15}$/;
/** Today in Cairo, as YYYY-MM-DD: the latest a birth date field may offer. */
const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const phoneProblem = (value: string) =>
  value.trim() === ''
    ? 'اكتب رقم الموبايل.'
    : PHONE_PATTERN.test(value.trim())
      ? ''
      : 'الرقم ده ناقص. اكتب رقم موبايل صحيح زي 01012345678.';
import { answerBookingChallenge } from '../_lib/booking-challenge';
import { markBookedNow } from '../_lib/announcements';
import { saveBookingHere } from '../_lib/saved-booking';
import AddToCalendar from './AddToCalendar';
import PatientReminders from './PatientReminders';
import TurnstileGate from './TurnstileGate';
import { addressMapLink } from '../_lib/clinic';
import { formatPrice } from '../_lib/facility';
import { BOOKED_EVENT } from './InstallPrompt';
import { track } from '../_lib/track';
import { serverErrorText } from '../_lib/server-error';
import { cairoDayKey, cairoHour, relativeDayLabel } from '../_lib/cairo';
import SiteHeader from './SiteHeader';
import { PlaceName } from '../_lib/place-name';
import { type SiteTexts } from '../_lib/texts';
import BookingPass from './BookingPass';
import BookingCodeCard from './BookingCodeCard';
import WaitlistForm from './WaitlistForm';

type Slot = { id: string; startsAt: string; endsAt: string; remainingCapacity: number };
type ServiceDetail = {
  medicalService: { nameAr: string };
  bookingMode: string;
  preparationInstructions: string | null;
  branch: {
    name: string;
    addressLine: string;
    phone: string | null;
    organizationId: string;
    organization: { name: string };
    village: { nameAr: string };
  };
};
type Result = {
  publicReference: string;
  manageToken: string;
  status: string;
  payment?: { checkoutUrl: string; amountCents: number; expiresAt: string };
  /** «كود واتساب»: present only while the owner's switch is open. */
  verification?: { code: string; expiresAt: string; message?: string; whatsapp: { phone: string; url: string } | null };
};
/** The booking notice, served by the API so the words on the page and the words stored on the booking are one string. */
type ConsentNotice = {
  version: string;
  title: string;
  intro: string;
  points: string[];
  agreeLabel: string;
  privacyPath: string;
  privacyLabel: string;
};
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
/**
 * How many days a day key sits from today in Cairo: 0 today, 1 tomorrow, -1 yesterday.
 *
 * The list can start at tomorrow (a request made at or after LAST_REQUEST_HOUR), so the chip's label cannot come from
 * its position in the list: at 21:30 on 13 December the first chip is the 14th, and calling it «اليوم» tells the
 * patient the wrong day. Noon UTC keeps both keys stable whatever the offset does, so the difference is whole days.
 */
export function dayOffset(key: string, now: Date = new Date()): number {
  return Math.round((Date.parse(`${key}T12:00:00Z`) - Date.parse(`${cairoDayKey(now)}T12:00:00Z`)) / 86_400_000);
}
export const dayLabel = (key: string, now: Date = new Date()) => relativeDayLabel(key, dayOffset(key, now));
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

function BookForm({ texts }: { texts: SiteTexts }) {
  const params = useSearchParams();
  const serviceId = params.get('service') ?? '';
  const queryMode: 'DIRECT' | 'REQUEST' = params.get('mode') === 'REQUEST' ? 'REQUEST' : 'DIRECT';
  // A link from the home page's «مواعيد متاحة النهاردة» names the exact appointment, so the patient lands on it rather
  // than on the same service with the first free time picked for them. Each part is optional: a plain link still works.
  const wantedSlot = params.get('slot') ?? '';
  const wantedAt = params.get('at') ?? '';
  const wantedDate = params.get('date') ?? '';
  // The link decides how the page starts; the service itself decides what it can accept. A shared or stale link that
  // says DIRECT for a service that only takes requests would otherwise fail at the last step.
  const [mode, setMode] = useState<'DIRECT' | 'REQUEST'>(queryMode);
  const [days, setDays] = useState<string[]>([]);
  const [date, setDate] = useState('');
  const [slotsLoading, setSlotsLoading] = useState(mode === 'DIRECT');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotId, setSlotId] = useState('');
  const [name, setName] = useState('');
  // «تاريخ الميلاد» و«النوع»: asked once, quietly, and skipped without a thought. The clinic's reports are counted on
  // them, and a booking that leaves them empty still books and counts as «غير محدد».
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState('');
  // The two fields are new health data on real patients, so the owner's switch decides whether the page even asks. Off
  // is the default, and off means the box is not drawn at all - the API refuses the fields either way.
  const [factsOpen, setFactsOpen] = useState(false);
  useEffect(() => {
    let alive = true;
    void fetch(`${apiBase}/public/features`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { switches?: Record<string, unknown> } | null) => {
        if (alive) setFactsOpen(d?.switches?.VISIT_BIRTH_FACTS === true);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  // «بتحجز لحد تاني؟»: نفس الحجز، بس الاسم والرقم بتاع اللي هيروح العيادة، والتأكيد بيفضل مع اللي حجز.
  const [forSomeoneElse, setForSomeoneElse] = useState(false);
  const [phone, setPhone] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [vtoken, setVtoken] = useState('');
  const [otpOn, setOtpOn] = useState(true); // stays on (safe) until the server says verification is off
  useEffect(() => {
    void get('/bookings/otp/config')
      .then((r) => {
        if (r.ok) setOtpOn((r.data as { required?: boolean }).required !== false);
      })
      .catch(() => undefined);
  }, []);
  const [msg, setMsg] = useState('');
  const [botUrl, setBotUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<ServiceDetail | null>(null);
  const [receiptWhen, setReceiptWhen] = useState('');
  // The instant the request carries, so the confirmation can name the hour and not only the day.
  const [receiptAt, setReceiptAt] = useState('');
  /**
   * The exact time the patient pressed on the home page, kept only while it still belongs to the day being asked
   * for. Without this the request could name Tuesday's hour while the chips said Thursday, and the confirmation
   * had no time to show at all.
   */
  const [requestAt, setRequestAt] = useState(() => (wantedAt && Date.parse(wantedAt) > Date.now() ? wantedAt : ''));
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
      .then((r) => {
        if (!r.ok) return;
        const body = r.data as ConsentNotice;
        if (Array.isArray(body?.points) && typeof body.version === 'string' && typeof body.agreeLabel === 'string') setConsent(body);
      })
      .catch(() => undefined)
      .finally(() => setConsentLoading(false));
  };
  useEffect(() => {
    loadConsent();
  }, []);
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
  useEffect(() => {
    refreshChallenge();
  }, []);
  const [serviceMissing, setServiceMissing] = useState(false);
  // One BOOKING_STARTED per visit, however often the detail is re-read.
  const started = useRef(false);

  const [payMethod, setPayMethod] = useState<'CASH_AT_CLINIC' | 'ONLINE'>('CASH_AT_CLINIC');
  const [canOnline, setCanOnline] = useState(false);
  const [priceText, setPriceText] = useState('');
  useEffect(() => {
    if (!serviceId) return;
    void get(`/directory/services/${encodeURIComponent(serviceId)}`)
      .then((r) => {
        if (r.ok) {
          const d = r.data as ServiceDetail & { onlinePaymentAvailable?: boolean; price: string | number | null; currency: string | null };
          setDetail(d);
          setMode(d.bookingMode === 'REQUEST' ? 'REQUEST' : 'DIRECT');
          setCanOnline(!!d.onlinePaymentAvailable);
          setPriceText(d.price !== null ? formatPrice(d.price, d.currency) : '');
          // Funnel step: the patient opened the booking form for this service. Counted once per page load.
          if (!started.current) {
            started.current = true;
            track({ type: 'BOOKING_STARTED', organizationId: d.branch.organizationId });
          }
        } else {
          setServiceMissing(true);
        }
      })
      .catch(() => setServiceMissing(true));
  }, [serviceId]);
  useEffect(() => {
    const d = bookableDays(mode);
    setDays(d);
    // The day named in the link wins when it is one of the days this page may book, so a chip from the home page keeps
    // the appointment the patient actually pressed.
    setDate((current) => (d.includes(current) ? current : d.includes(wantedDate) ? wantedDate : d[0]));
  }, [mode, wantedDate]);
  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem('motobas.patient') ?? 'null') as { name: string; phone: string } | null;
      if (p) {
        setName((n) => n || p.name);
        setPhone((v) => v || p.phone);
      }
    } catch {
      /* ignore */
    }
  }, []);
  // A day other than the one the pressed time belongs to makes that time meaningless: drop it rather than send it.
  useEffect(() => {
    if (!requestAt || !date) return;
    if (cairoDay(Date.parse(requestAt)) !== date) setRequestAt('');
  }, [date, requestAt]);
  useEffect(() => {
    if (mode !== 'DIRECT' || !serviceId || !date) return;
    let live = true;
    setSlots([]);
    setSlotId('');
    setSlotsLoading(true);
    void get(`/directory/services/${encodeURIComponent(serviceId)}/slots?date=${date}`)
      .then((res) => {
        if (!live || !res.ok) return;
        const items = (res.data as { items: Slot[] }).items;
        setSlots(items);
        const asked = items.find((item) => item.id === wantedSlot);
        if (asked) setSlotId(asked.id);
        else if (items[0]) setSlotId(items[0].id);
      })
      .catch(() => undefined)
      .finally(() => {
        if (live) setSlotsLoading(false);
      });
    return () => {
      live = false;
    };
  }, [date, mode, serviceId, wantedSlot]);
  async function sendCode() {
    setBusy(true);
    setMsg('');
    setBotUrl('');
    const r = await post('/bookings/otp/request', { phone });
    setBusy(false);
    if (r.ok) {
      setCodeSent(true);
      setMsg('أرسلنا رمزًا إلى رقمك. اكتبه هنا.');
    } else if (r.status === 409 && (r.data as { code?: string }).code === 'TELEGRAM_NOT_LINKED') {
      setBotUrl(String((r.data as { botUrl?: string }).botUrl ?? ''));
      setMsg('افتح بوت تليجرام وشارك رقمك مرة واحدة، ثم عُد واطلب الرمز.');
    } else setMsg(r.status === 429 ? 'طلبات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.' : 'لم نتمكن من إرسال الرمز. راجع الرقم وحاول مرة أخرى.');
  }
  async function verify(c: string = code) {
    setBusy(true);
    setMsg('');
    const r = await post('/bookings/otp/verify', { phone, code: c });
    setBusy(false);
    if (r.ok) {
      setVtoken((r.data as { verificationToken: string }).verificationToken);
      setMsg('تم تأكيد الرقم.');
    } else setMsg('الرمز غير صحيح أو منتهي الصلاحية.');
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    const body: Record<string, unknown> = {
      branchServiceId: serviceId,
      mode,
      patientName: name,
      patientPhone: normalizePhone(phone),
      verificationToken: vtoken || undefined,
      paymentMethod: canOnline ? payMethod : 'CASH_AT_CLINIC',
      consentAccepted: agreed,
      consentVersion: consent?.version,
    };
    if (factsOpen && birthDate) body.patientBirthDate = birthDate;
    if (factsOpen && gender) body.patientGender = gender;
    if (mode === 'DIRECT') body.slotId = slotId;
    // A request carries the exact time the patient pressed when the link named one, and the day's placeholder otherwise.
    else body.preferredStartAt = requestAt && Date.parse(requestAt) > Date.now() ? requestAt : preferredStartFor(date);
    if (turnstileToken) body.turnstileToken = turnstileToken;
    // Fresh answer if the one prepared while typing is stale; an empty answer still books, on the API's tighter limits.
    const ready = challenge.current;
    const answer = ready.at !== 0 && Date.now() - ready.at < 60_000 ? ready.answer : await answerBookingChallenge(apiBase);
    challenge.current = { answer: {}, at: 0 };
    // This page says it is the site, so the booking is recorded as a web booking rather than guessed at the API.
    const r = await post('/bookings', body, { 'Idempotency-Key': idemKey, 'X-Client-App': 'web', ...answer });
    // Whatever happened, the next attempt needs a fresh token: the one just sent is spent.
    setTurnstileReset((n) => n + 1);
    refreshChallenge();
    setBusy(false);
    if (r.ok) {
      // The name and the number are remembered for the next booking on this device; the reference and the management
      // token are remembered too, so "إدارة الحجز" opens this booking instead of asking for the code again. All three
      // stay in this browser only, and the manage page has a button that forgets them.
      try {
        localStorage.setItem('motobas.patient', JSON.stringify({ name: name.trim(), phone }));
      } catch {
        /* ignore */
      }
      const created = r.data as Result;
      saveBookingHere(created.publicReference, created.manageToken);
      markBookedNow();
      // The last funnel step: a booking that really exists, with the channel the visitor arrived from.
      track({
        type: 'BOOKING_CONFIRMED',
        detail: created.status === 'CONFIRMED' ? 'CONFIRMED' : 'REQUEST',
        organizationId: detail?.branch.organizationId,
      });
      // The install offer listens for this: it appears on the confirmation screen, without a page reload.
      window.dispatchEvent(new Event(BOOKED_EVENT));
      setReceiptWhen(mode === 'DIRECT' ? (slots.find((s) => s.id === slotId)?.startsAt ?? '') : date);
      setReceiptAt(mode === 'DIRECT' ? (slots.find((s) => s.id === slotId)?.startsAt ?? '') : String(body.preferredStartAt ?? ''));
      setResult(created);
      return;
    }
    setVtoken('');
    const code = (r.data as { code?: string }).code;
    if (code === 'CONSENT_REQUIRED' || code === 'CONSENT_VERSION_MISMATCH') {
      // Either the box went back to unchecked, or the notice changed under this page: show the current words and ask again.
      setAgreed(false);
      loadConsent();
      setMsg(
        code === 'CONSENT_VERSION_MISMATCH'
          ? 'تم تحديث نص الموافقة. اقرأ النص الجديد ووافق عليه من جديد.'
          : 'يجب الموافقة على الملخص قبل الحجز.',
      );
      return;
    }
    setMsg(
      serverErrorText(
        r.data,
        r.status === 409
          ? 'تم حجز هذا الميعاد. اختر ميعادًا آخر.'
          : r.status === 429
            ? 'بلغت الحد الأقصى من الحجوزات على هذا الرقم. تواصل مع العيادة.'
            : r.status === 401
              ? 'انتهت صلاحية التحقق. اطلب رمزًا جديدًا.'
              : 'لم نتمكن من إتمام الحجز. راجع البيانات.',
      ),
    );
  }

  const chosenSlot = slots.find((s) => s.id === slotId);
  const visitDate = (v: string) =>
    v
      ? new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short' }).format(
          new Date(v.length === 10 ? `${v}T10:00:00+02:00` : v),
        )
      : 'غير محدد';
  const context = detail && (
    <div className="booking-summary" aria-label="الخدمة والعيادة">
      <p>
        <strong>الخدمة:</strong> {detail.medicalService.nameAr}
      </p>
      <p>
        <strong>العيادة:</strong> <PlaceName name={detail.branch.organization.name} /> · {detail.branch.name}
      </p>
      <p>
        <strong>العنوان:</strong> {detail.branch.addressLine}، {detail.branch.village.nameAr}
      </p>
      <p>
        <a
          className="chip"
          href={addressMapLink(detail.branch.organization.name, detail.branch.addressLine, detail.branch.village.nameAr)}
          target="_blank"
          rel="noopener noreferrer"
        >
          الاتجاهات على الخريطة
        </a>
      </p>
      {detail.preparationInstructions && (
        <p>
          <strong>قبل الزيارة:</strong> {detail.preparationInstructions}
        </p>
      )}
    </div>
  );
  async function keepBooking(share: boolean) {
    if (!result) return;
    const link = `${window.location.origin}/manage-booking#r=${encodeURIComponent(result.publicReference)}&t=${encodeURIComponent(result.manageToken)}`;
    const text = `هذه بيانات إدارة حجزك. لا تشاركها إلا مع من تثق به.\nرقم الحجز: ${result.publicReference}\nرمز الإدارة: ${result.manageToken}\n${link}`;
    try {
      if (share && navigator.share) {
        await navigator.share({ title: 'بيانات حجز خاصة', text });
        setSaveMsg('تم فتح خيارات المشاركة.');
      } else {
        await navigator.clipboard.writeText(text);
        setSaveMsg('تم نسخ بيانات الحجز والرابط. احفظها في مكان خاص.');
      }
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) setSaveMsg('لم نتمكن من النسخ أو المشاركة. احفظ الرقم والرمز في مكان خاص.');
    }
  }
  if (!serviceId)
    return (
      <div className="empty-state" role="status">
        <h2>اختر الخدمة أولًا</h2>
        <p>الحجز يبدأ من خدمة: ابحث عن التخصص أو اسم المكان، ثم اختر الخدمة والميعاد.</p>
        <p>
          <a className="btn btn-brand" href="/search">
            ابحث عن خدمة
          </a>
        </p>
      </div>
    );
  if (result)
    return (
      <div className="booking-summary">
        <h2>{result.status === 'CONFIRMED' ? 'تم تأكيد الحجز' : 'استلمنا طلب الحجز'}</h2>
        {context}
        <p>
          <strong>{mode === 'DIRECT' ? 'ميعاد الزيارة:' : 'اليوم المطلوب (غير مؤكد بعد):'}</strong>{' '}
          {mode === 'DIRECT'
            ? visitDate(receiptWhen)
            : receiptWhen
              ? `${new Date(`${receiptWhen}T12:00:00+02:00`).toLocaleDateString('ar-EG', { dateStyle: 'full', timeZone: 'Africa/Cairo' })}${receiptAt ? ` · ${timeFmt.format(new Date(receiptAt))}` : ''}`
              : 'غير محدد'}
        </p>
        {mode === 'REQUEST' && receiptAt && <p className="security-note">الميعاد النهائي بتأكده العيادة على رقمك.</p>}
        <p>
          رقم الحجز: <strong>{result.publicReference}</strong>
        </p>
        {/* «كود واتساب»: the six digits and the one button that sends them to the clinic, while the owner's switch is
            open. Nothing is drawn on a site that never opened it. */}
        {result.verification && <BookingCodeCard issued={result.verification} />}
        <p>
          رمز الإدارة:{' '}
          <strong className="token-value" dir="ltr">
            {result.manageToken}
          </strong>
        </p>
        <BookingPass
          reference={result.publicReference}
          token={result.manageToken}
          patientName={name}
          clinicName={detail?.branch.organization.name}
          when={mode === 'DIRECT' ? visitDate(receiptWhen) : null}
        />
        <div className="receipt-actions">
          <a className="btn btn-brand" href="/manage-booking">
            حجوزاتي · افتح الحجز دون رمز
          </a>
          {mode === 'DIRECT' && receiptWhen && (
            <AddToCalendar
              reference={result.publicReference}
              start={receiptWhen}
              summary={`زيارة: ${detail?.medicalService.nameAr ?? 'عيادة'} - ${detail?.branch.organization.name ?? ''}`}
              location={detail ? `${detail.branch.name}، ${detail.branch.addressLine}، ${detail.branch.village.nameAr}` : undefined}
              description={`رقم الحجز: ${result.publicReference}`}
            />
          )}
        </div>
        <PatientReminders reference={result.publicReference} token={result.manageToken} start={mode === 'DIRECT' ? receiptWhen : null} />
        <p className="security-note">الحجز محفوظ على هذا الجهاز، ويمكنك فتحه من «إدارة الحجز» دون كتابة الرمز مرة أخرى.</p>
        <div className="receipt-actions">
          <button type="button" className="btn btn-ghost" onClick={() => void keepBooking(false)}>
            انسخ بيانات الحجز
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => void keepBooking(true)}>
            مشاركة بيانات الإدارة الخاصة
          </button>
        </div>
        <p className="security-note">
          المشاركة الخاصة تتضمن رمز الإدارة، وتتيح لمن يستلمها تغيير الحجز أو إلغاءه. شاركها مع شخص موثوق فقط.
        </p>
        {saveMsg && (
          <p role="status" className="manage-message">
            {saveMsg}
          </p>
        )}
        <p className="receipt-line">
          <a
            className="btn btn-ghost"
            href={`/manage-booking#r=${encodeURIComponent(result.publicReference)}&t=${encodeURIComponent(result.manageToken)}`}
          >
            افتح صفحة إدارة الحجز (لتغيير الميعاد أو الإلغاء)
          </a>
        </p>
        <p className="receipt-line">
          <a
            className="btn btn-ghost"
            href={`https://wa.me/?text=${encodeURIComponent(`حجزي في ميعاد. رقم الحجز: ${result.publicReference}`)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            أرسل رقم الحجز على واتساب
          </a>
        </p>
        {result.payment && (
          <p className="receipt-line">
            <a className="btn btn-accent" href={result.payment.checkoutUrl} rel="noopener noreferrer">
              ادفع {(result.payment.amountCents / 100).toFixed(2)} جنيه الآن
            </a>
            <br />
            <span className="security-note">
              يُلغى الحجز إذا لم يتم الدفع خلال{' '}
              {Math.max(1, Math.round((new Date(result.payment.expiresAt).getTime() - Date.now()) / 60000))} دقيقة. وإذا دفعت ثم أردت
              الإلغاء، ستتواصل معك العيادة لرد المبلغ.
            </span>
          </p>
        )}
        {!result.payment && <p className="security-note">الدفع نقدًا في العيادة.</p>}
        <p className="security-note">رسالة واتساب تحمل رقم الحجز فقط. رمز الإدارة سري ولا يُرسل فيها.</p>
        <p className="security-note">
          احفظ الرقم والرمز الآن. يظهر الرمز مرة واحدة، وبه يمكنك إلغاء الحجز أو متابعته من صفحة إدارة الحجز. وإذا فُقد، تواصل مع العيادة.
        </p>
      </div>
    );
  const needsCode = otpOn && !vtoken;
  if (serviceMissing)
    return (
      <div className="empty-state" role="alert">
        <h2>هذه الخدمة غير موجودة أو غير متاحة للحجز الآن</h2>
        <p>قد يكون الرابط قديمًا أو أُزيلت الخدمة. حاول البحث عنها مرة أخرى.</p>
        <p>
          <a className="btn btn-brand" href="/search">
            ابحث عن خدمة أخرى
          </a>
        </p>
      </div>
    );
  if (detail?.bookingMode === 'CONTACT_ONLY')
    return (
      <div className="empty-state" role="alert">
        <h2>تُقدَّم هذه الخدمة بالتواصل مع المكان</h2>
        <p>
          لا يوجد حجز إلكتروني لهذه الخدمة. {detail.branch.organization.name}
          {detail.branch.phone ? (
            <>
              {' '}
              ·{' '}
              <a href={`tel:${detail.branch.phone}`} dir="ltr">
                {detail.branch.phone}
              </a>
            </>
          ) : null}
        </p>
        <p>
          <a className="btn btn-brand" href="/search">
            ابحث عن خدمة أخرى
          </a>
        </p>
      </div>
    );
  return (
    <form className="manage-form" onSubmit={submit}>
      {context}
      <p className="manage-message flush">
        {mode === 'DIRECT' ? 'حجز مباشر: اختر اليوم والميعاد.' : 'طلب حجز: اختر اليوم المناسب، وسيتصل بك المكان لتأكيد الوقت.'}
      </p>
      <span className="field-label" id="days-l">
        اختر اليوم
      </span>
      <div className="chips" role="radiogroup" aria-labelledby="days-l">
        {days.map((d) => (
          <button
            type="button"
            role="radio"
            aria-checked={d === date}
            className={`chip${d === date ? ' on' : ''}`}
            key={d}
            onClick={() => setDate(d)}
          >
            {dayLabel(d)}
          </button>
        ))}
      </div>
      {mode === 'REQUEST' && requestAt && (
        <p className="hint" role="status">
          الوقت المطلوب: <strong>{timeFmt.format(new Date(requestAt))}</strong> · العيادة بتأكد الميعاد النهائي على رقمك.
        </p>
      )}
      {mode === 'DIRECT' && (
        <>
          <span className="field-label" id="slots-l">
            المواعيد المتاحة
          </span>
          {slotsLoading ? (
            <p className="loading-note">جارٍ تحميل المواعيد...</p>
          ) : slots.length ? (
            <div className="chips" role="radiogroup" aria-labelledby="slots-l">
              {slots.map((s) => (
                <button
                  type="button"
                  role="radio"
                  aria-checked={slotId === s.id}
                  className={`chip${slotId === s.id ? ' on' : ''}`}
                  key={s.id}
                  onClick={() => setSlotId(s.id)}
                >
                  {timeFmt.format(new Date(s.startsAt))}
                </button>
              ))}
            </div>
          ) : (
            <div>
              <p className="manage-message">
                لا توجد مواعيد متاحة في هذا اليوم. جرّب يومًا آخر
                {detail?.branch.phone ? (
                  <>
                    , أو تواصل مع المكان على{' '}
                    <a href={`tel:${detail.branch.phone}`} dir="ltr">
                      {detail.branch.phone}
                    </a>
                  </>
                ) : null}
                .
              </p>
              {detail && date ? (
                <WaitlistForm branchServiceId={serviceId} dayKey={date} dayLabel={dayLabel(date)} consentVersion={consent?.version} />
              ) : null}
            </div>
          )}
          {chosenSlot && (
            <p className="hint" role="status">
              الميعاد المختار: <strong>{timeFmt.format(new Date(chosenSlot.startsAt))}</strong> · {dayLabel(date)}
            </p>
          )}
        </>
      )}
      <span className="field-label" id="pay-l">
        طريقة الدفع{priceText ? ` (سعر الخدمة ${priceText})` : ''}
      </span>
      <div className="chips" role="radiogroup" aria-labelledby="pay-l">
        <button
          type="button"
          role="radio"
          aria-checked={payMethod === 'CASH_AT_CLINIC' || !canOnline}
          className={`chip${payMethod === 'CASH_AT_CLINIC' || !canOnline ? ' on' : ''}`}
          onClick={() => setPayMethod('CASH_AT_CLINIC')}
        >
          نقدًا في العيادة
        </button>
        {canOnline && (
          <button
            type="button"
            role="radio"
            aria-checked={payMethod === 'ONLINE'}
            className={`chip${payMethod === 'ONLINE' ? ' on' : ''}`}
            onClick={() => setPayMethod('ONLINE')}
          >
            دفع أونلاين
          </button>
        )}
      </div>
      <label className="consent-agree" htmlFor="for-someone">
        <input
          id="for-someone"
          type="checkbox"
          checked={forSomeoneElse}
          onChange={(e) => setForSomeoneElse(e.target.checked)}
          data-for-someone
        />
        بحجز لحد تاني (والدي، والدتي، ابني…)
      </label>
      {forSomeoneElse && (
        <p className="hint" data-for-someone-hint>
          اكتب اسم ورقم اللي هيروح العيادة. التأكيد وكارت الحجز هيفضلوا معاك إنت، وتعرضهم هناك.
        </p>
      )}
      <label htmlFor="name">{forSomeoneElse ? 'اسم اللي هيحضر' : 'الاسم'}</label>
      <input
        id="name"
        autoComplete="name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        minLength={2}
        maxLength={120}
        required
        {...arValidity(arMsg.name)}
      />
      {factsOpen && (
        <div className="booking-facts">
          <p className="hint">لو حبيت، اكتب تاريخ الميلاد والنوع — بيساعدوا العيادة في تقاريرها، والحجز بيكمل من غيرهم عادي.</p>
          <label htmlFor="birthDate">تاريخ الميلاد (اختياري)</label>
          <input id="birthDate" type="date" value={birthDate} max={todayKey} onChange={(e) => setBirthDate(e.target.value)} />
          <label htmlFor="gender">النوع (اختياري)</label>
          <select id="gender" value={gender} onChange={(e) => setGender(e.target.value)}>
            <option value="">بدون تحديد</option>
            <option value="FEMALE">أنثى</option>
            <option value="MALE">ذكر</option>
          </select>
        </div>
      )}
      <label htmlFor="phone">{forSomeoneElse ? 'رقم موبايل اللي هيحضر' : 'رقم الموبايل'}</label>
      <input
        id="phone"
        autoComplete="tel"
        inputMode="tel"
        dir="ltr"
        value={phone}
        onChange={(e) => {
          setPhone(normalizeDigits(e.target.value));
          setVtoken('');
          setCodeSent(false);
          setPhoneTouched(true);
        }}
        pattern="\+?[0-9]{8,15}"
        required
        aria-invalid={phoneTouched && !!phoneProblem(phone)}
        aria-describedby={phoneTouched && phoneProblem(phone) ? 'phone-error' : undefined}
        className={phoneTouched && phoneProblem(phone) ? 'field-invalid' : undefined}
        {...arValidity(arMsg.phone)}
      />
      {phoneTouched && phoneProblem(phone) ? (
        <p className="field-error" id="phone-error" role="alert">
          {phoneProblem(phone)}
        </p>
      ) : null}
      {needsCode && (
        <>
          {!codeSent ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (phoneProblem(phone)) {
                  setPhoneTouched(true);
                  return;
                }
                void sendCode();
              }}
            >
              أرسل رمز التحقق
            </button>
          ) : (
            <>
              <label htmlFor="code">رمز التحقق (6 أرقام)</label>
              <input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                dir="ltr"
                value={code}
                onChange={(e) => {
                  const c = normalizeDigits(e.target.value).replace(/\D/g, '');
                  setCode(c);
                  if (c.length === 6) void verify(c);
                }}
                maxLength={6}
                required
                {...arValidity(arMsg.code)}
              />
              <button type="button" disabled={busy || code.length !== 6} onClick={() => void verify(code)}>
                تحقق
              </button>
            </>
          )}
        </>
      )}
      {!busy && (needsCode || (mode === 'DIRECT' && !slotId) || !consent || !detail) && (
        <p className="hint">
          {!detail
            ? 'الخدمة مش محمّلة. حدّث الصفحة.'
            : needsCode
              ? 'اكتب اسمك ورقمك وتحقق منه لإكمال الحجز.'
              : mode === 'DIRECT' && !slotId
                ? 'اختر ميعادًا.'
                : 'نص الموافقة مش محمّل. حدّث الصفحة.'}
        </p>
      )}
      <section className="consent-box" aria-labelledby="consent-h">
        <h2 id="consent-h">{consent?.title ?? 'قبل تأكيد الحجز'}</h2>
        {consent ? (
          <>
            <p>{consent.intro}</p>
            <ul>
              {consent.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
            <p>
              <a href={consent.privacyPath} target="_blank" rel="noopener noreferrer">
                {consent.privacyLabel}
              </a>
            </p>
            <label className="consent-agree" htmlFor="consent-agree">
              <input
                id="consent-agree"
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                {...arValidity(arMsg.consent)}
                required
              />
              <span>{consent.agreeLabel}</span>
            </label>
            {/* The one thing left before the button opens, said where the box is: a quiet line under the tick,
                not a warning above the whole card. It goes away the moment the box is ticked. */}
            {!agreed ? <p className="hint consent-agree-hint">{arMsg.consent}</p> : null}
          </>
        ) : (
          <p className="hint">{consentLoading ? 'جارٍ تحميل نص الموافقة...' : 'لم نتمكن من تحميل نص الموافقة. حدّث الصفحة لإكمال الحجز.'}</p>
        )}
      </section>
      <TurnstileGate onToken={setTurnstileToken} resetSignal={turnstileReset} />
      <button type="submit" disabled={busy || !detail || needsCode || (mode === 'DIRECT' && !slotId) || !consent || !agreed}>
        {mode === 'DIRECT' ? 'تأكيد الحجز' : 'أرسل طلب الحجز'}
      </button>
      {msg && (
        <p className="manage-message" role="alert">
          {msg}
        </p>
      )}
      {botUrl.startsWith('https://t.me/') && (
        <p>
          <a href={botUrl} target="_blank" rel="noreferrer">
            افتح بوت تليجرام
          </a>
        </p>
      )}
    </form>
  );
}

export default function BookFlow({ texts = {} }: { texts?: SiteTexts }) {
  return (
    <main className="shell manage-page">
      <SiteHeader />
      <section className="manage-panel">
        <h1 className="page-title">احجز ميعادك</h1>
        <Suspense fallback={<p>جارٍ التحميل...</p>}>
          <BookForm texts={texts} />
        </Suspense>
      </section>
    </main>
  );
}
