'use client';

import BookingModeNote from './BookingModeNote';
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
const phoneProblem = (value: string, t: (key: string) => string) =>
  value.trim() === '' ? t('book.phone.empty') : PHONE_PATTERN.test(value.trim()) ? '' : t('book.phone.invalid');
import { answerBookingChallenge } from '../_lib/booking-challenge';
import { markBookedNow } from '../_lib/announcements';
import { saveBookingHere } from '../_lib/saved-booking';
import AddToCalendar from './AddToCalendar';
import PatientReminders from './PatientReminders';
import TurnstileGate from './TurnstileGate';
import { addressMapLink, whatsappShareLink } from '../_lib/clinic';
import { formatPrice } from '../_lib/facility';
import { BOOKED_EVENT } from './InstallPrompt';
import { track } from '../_lib/track';
import { serverErrorText } from '../_lib/server-error';
import { cairoDayKey, cairoHour, relativeDayLabel } from '../_lib/cairo';
import SiteHeader from './SiteHeader';
import { PlaceName } from '../_lib/place-name';
import { textReader, type SiteTexts } from '../_lib/texts';
import BookingPass from './BookingPass';
import BookingPrint from './BookingPrint';
import { WHATSAPP_TEMPLATE_DEFAULTS, renderWhatsappMessage, whatsappLink } from '@motobas/contracts';
import type { WhatsappTemplates } from '../_lib/whatsapp';
import BookingCodeCard from './BookingCodeCard';
import WaitlistForm from './WaitlistForm';

type Slot = { id: string; startsAt: string; endsAt: string; remainingCapacity: number };
type ServiceDetail = {
  medicalService: { nameAr: string };
  bookingMode: string;
  /** What the API says a patient can do here: BOOKABLE, REQUEST, CONTACT_ONLY or NO_SLOTS. */
  bookingState?: string;
  preparationInstructions: string | null;
  branch: {
    name: string;
    addressLine: string;
    phone: string | null;
    /** «واتساب»: the number this branch answers on, resolved by the API; null means there is no chat to open. */
    whatsapp?: string | null;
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

function BookForm({ texts, whatsapp = WHATSAPP_TEMPLATE_DEFAULTS }: { texts: SiteTexts; whatsapp?: WhatsappTemplates }) {
  const t = textReader(texts);
  const fill = (sentence: string, vars: Record<string, string>) => sentence.replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? '');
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
  // The patient just joined the waiting list: the form below is for another day, so it starts folded.
  const [joined, setJoined] = useState(false);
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
  /** «احفظ رقمي»: off unless this patient ticks it, and it never saves a name. */
  const [rememberPhone, setRememberPhone] = useState(false);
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
          // The service decides how the page starts, with one exception: a direct service that has published nothing has
          // no time to offer, and the patient arrived from «اطلب حجز». Honouring that link is the difference between a
          // request the clinic can answer and a form with an empty slot list.
          const nothingToPick = d.bookingState === 'NO_SLOTS';
          setMode(d.bookingMode === 'REQUEST' || (queryMode === 'REQUEST' && nothingToPick) ? 'REQUEST' : 'DIRECT');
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
  // Nothing is filled in from this device. A booking page is often a shared one — a reception tablet, a net café — and a
  // name or a number left from the last patient would make the next booking in someone else's name. The form starts
  // empty, and only the number is ever offered again, and only when that patient asked for it (see `rememberPhone`).
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('motobas.patient') ?? 'null') as { phone?: string } | null;
      // The number he asked us to keep, and only the number: the box stays ticked so he can see what is stored and untick
      // it. A name is never read back, whatever an older version of this page left on the device.
      if (saved?.phone) {
        setPhone((current) => current || saved.phone!);
        setRememberPhone(true);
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
        // The slot list is read defensively: a reply with no `items` (an older API, a proxy page, a 200 that is not the
        // shape expected) must leave the day empty rather than throw on a page a patient is standing on.
        const items = (res.data as { items?: Slot[] }).items ?? [];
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
      setMsg(t('book.code.sent'));
    } else if (r.status === 409 && (r.data as { code?: string }).code === 'TELEGRAM_NOT_LINKED') {
      setBotUrl(String((r.data as { botUrl?: string }).botUrl ?? ''));
      setMsg(t('book.code.telegram'));
    } else setMsg(r.status === 429 ? t('book.code.tooMany') : t('book.code.sendFailed'));
  }
  async function verify(c: string = code) {
    setBusy(true);
    setMsg('');
    const r = await post('/bookings/otp/verify', { phone, code: c });
    setBusy(false);
    if (r.ok) {
      setVtoken((r.data as { verificationToken: string }).verificationToken);
      setMsg(t('book.code.confirmed'));
    } else setMsg(t('book.code.wrong'));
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
      // Only the number, and only if he ticked «احفظ رقمي». A name is never written: the next patient on this device
      // must not find someone else's name waiting in the field. The reference and the management token are remembered
      // separately, so "إدارة الحجز" opens this booking without asking for the code again.
      try {
        if (rememberPhone) localStorage.setItem('motobas.patient', JSON.stringify({ name: '', phone }));
        else localStorage.removeItem('motobas.patient');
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
    if (code === 'BOOKING_SERVICE_MODE_ONLY' && (r.data as { mode?: string }).mode === 'DIRECT') {
      // A time appeared between opening the page and sending it: the place takes bookings on published times now, so the
      // patient picks one here instead of reading a refusal with nothing to do next.
      setMode('DIRECT');
      setMsg(t('book.error.slotsOpened'));
      return;
    }
    if (code === 'CONSENT_REQUIRED' || code === 'CONSENT_VERSION_MISMATCH') {
      // Either the box went back to unchecked, or the notice changed under this page: show the current words and ask again.
      setAgreed(false);
      loadConsent();
      setMsg(code === 'CONSENT_VERSION_MISMATCH' ? t('book.error.consentUpdated') : t('book.error.consentRequired'));
      return;
    }
    setMsg(
      serverErrorText(
        r.data,
        r.status === 409
          ? t('book.error.slotTaken')
          : r.status === 429
            ? t('book.error.limit')
            : r.status === 401
              ? t('book.error.verifyExpired')
              : t('book.error.generic'),
      ),
    );
  }

  const chosenSlot = slots.find((s) => s.id === slotId);
  const visitDate = (v: string) =>
    v
      ? new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short' }).format(
          new Date(v.length === 10 ? `${v}T10:00:00+02:00` : v),
        )
      : t('book.unspecified');
  const context = detail && (
    <div className="booking-summary" aria-label={t('book.summary.aria')}>
      <p>
        <strong>{t('book.summary.service')}</strong> {detail.medicalService.nameAr}
      </p>
      <p>
        <strong>{t('book.summary.clinic')}</strong> <PlaceName name={detail.branch.organization.name} />
        {/* The branch line is there to say which branch, so it only earns its place when it says something the
            organisation's name does not: a single-branch clinic names both rows the same, and the summary read
            «عيادة د. سامي عبد العاطي - باطنة · عيادة د. سامي عبد العاطي - باطنة». */}
        {detail.branch.name.trim() !== detail.branch.organization.name.trim() ? ` · ${detail.branch.name}` : ''}
      </p>
      <p>
        <strong>{t('book.summary.address')}</strong> {detail.branch.addressLine}، {detail.branch.village.nameAr}
      </p>
      <p>
        <a
          className="chip"
          href={addressMapLink(detail.branch.organization.name, detail.branch.addressLine, detail.branch.village.nameAr)}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('book.summary.directions')}
        </a>
      </p>
      {detail.preparationInstructions && (
        <p>
          <strong>{t('book.summary.before')}</strong> {detail.preparationInstructions}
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
        await navigator.share({ title: t('book.share.title'), text });
        setSaveMsg(t('book.share.opened'));
      } else {
        await navigator.clipboard.writeText(text);
        setSaveMsg(t('book.share.copied'));
      }
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) setSaveMsg(t('book.share.failed'));
    }
  }
  if (!serviceId)
    return (
      <div className="empty-state" role="status">
        <h2>{t('book.empty.title')}</h2>
        <p>{t('book.empty.body')}</p>
        <p>
          <a className="btn btn-brand" href="/search">
            {t('book.empty.cta')}
          </a>
        </p>
      </div>
    );
  if (result) {
    // Everything below the visit row needs the booking's own reference and manage code: the pass, the reminders, the
    // copy and share buttons, the manage link, and the words that tell the patient to keep them. A response that omits
    // either one must not leave a sentence asking for something that is not on the page.
    const hasCredentials = Boolean(result.publicReference && result.manageToken);
    return (
      <div className="booking-summary">
        <h2>{result.status === 'CONFIRMED' ? t('book.receipt.confirmed') : t('book.receipt.requested')}</h2>
        {context}
        <p>
          <strong>{mode === 'DIRECT' ? t('book.receipt.visit') : t('book.receipt.requestedDay')}</strong>{' '}
          {mode === 'DIRECT'
            ? visitDate(receiptWhen)
            : receiptWhen
              ? `${new Date(`${receiptWhen}T12:00:00+02:00`).toLocaleDateString('ar-EG', { dateStyle: 'full', timeZone: 'Africa/Cairo' })}${receiptAt ? ` · ${timeFmt.format(new Date(receiptAt))}` : ''}`
              : t('book.unspecified')}
        </p>
        {mode === 'REQUEST' && receiptAt && <p className="security-note">{t('book.receipt.finalNote')}</p>}
        {result.publicReference ? (
          <p>
            {t('book.receipt.reference')} <strong>{result.publicReference}</strong>
          </p>
        ) : null}
        {/* «كود واتساب»: the six digits and the one button that sends them to the clinic, while the owner's switch is
            open. Nothing is drawn on a site that never opened it. */}
        {result.verification && <BookingCodeCard issued={result.verification} />}
        {result.manageToken ? (
          <p>
            {t('book.receipt.manageCode')}{' '}
            <strong className="token-value" dir="ltr">
              {result.manageToken}
            </strong>
          </p>
        ) : null}
        {hasCredentials ? (
          <BookingPass
            reference={result.publicReference}
            token={result.manageToken}
            patientName={name}
            clinicName={detail?.branch.organization.name}
            when={mode === 'DIRECT' ? visitDate(receiptWhen) : null}
          />
        ) : null}
        <div className="receipt-actions">
          <a className="btn btn-brand" href="/manage-booking">
            {t('book.receipt.mine')}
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
        {hasCredentials ? (
          <>
            <PatientReminders
              reference={result.publicReference}
              token={result.manageToken}
              start={mode === 'DIRECT' ? receiptWhen : null}
            />
            <p className="security-note">{t('book.receipt.saved')}</p>
            <div className="receipt-actions">
              <button type="button" className="btn btn-ghost" onClick={() => void keepBooking(false)}>
                {t('book.receipt.copy')}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => void keepBooking(true)}>
                {t('book.receipt.sharePrivate')}
              </button>
            </div>
            <p className="security-note">{t('book.receipt.shareWarn')}</p>
          </>
        ) : null}
        {saveMsg && (
          <p role="status" className="manage-message">
            {saveMsg}
          </p>
        )}
        {hasCredentials ? (
          <p className="receipt-line">
            <a
              className="btn btn-ghost"
              href={`/manage-booking#r=${encodeURIComponent(result.publicReference)}&t=${encodeURIComponent(result.manageToken)}`}
            >
              {t('book.receipt.manage')}
            </a>
          </p>
        ) : null}
        {hasCredentials ? (
          <>
            <p className="receipt-line">
              {/* «واتساب»: one tap opens the clinic's own chat with the confirmation already written. With no number to open,
                the button says «شارك» and shares the booking number to whoever the patient chooses — the words come from
                the panel's templates like every other WhatsApp message, so the label and the sentence never promise a chat
                that does not exist. */}
              <a
                className="btn btn-ghost"
                href={
                  detail?.branch.whatsapp
                    ? whatsappLink(
                        detail.branch.whatsapp,
                        renderWhatsappMessage(whatsapp.bookingConfirm, {
                          clinic: detail.branch.organization.name,
                          branch: detail.branch.name,
                          service: detail.medicalService.nameAr,
                          reference: result.publicReference,
                          when: mode === 'DIRECT' ? visitDate(receiptWhen) : '',
                        }),
                      )
                    : whatsappShareLink(renderWhatsappMessage(whatsapp.bookingShare, { reference: result.publicReference }))
                }
                target="_blank"
                rel="noopener noreferrer"
                data-receipt-whatsapp
              >
                {detail?.branch.whatsapp ? 'ابعت التأكيد للعيادة على واتساب' : t('book.receipt.whatsapp')}
              </a>
              <BookingPrint
                reference={result.publicReference}
                token={result.manageToken}
                patientName={name}
                clinicName={detail?.branch.organization.name}
                branchName={detail?.branch.name}
                address={detail ? `${detail.branch.addressLine}، ${detail.branch.village.nameAr}` : null}
                when={mode === 'DIRECT' ? visitDate(receiptWhen) : null}
                status={result.status === 'CONFIRMED' ? 'حجز مؤكد' : 'طلب حجز — في انتظار تأكيد العيادة'}
                serviceName={detail?.medicalService.nameAr}
              />
            </p>
          </>
        ) : null}
        {result.payment && (
          <p className="receipt-line">
            <a className="btn btn-accent" href={result.payment.checkoutUrl} rel="noopener noreferrer">
              {fill(t('book.receipt.pay'), { amount: (result.payment.amountCents / 100).toFixed(2) })}
            </a>
            <br />
            <span className="security-note">
              {fill(t('book.receipt.payWindow'), {
                minutes: String(Math.max(1, Math.round((new Date(result.payment.expiresAt).getTime() - Date.now()) / 60000))),
              })}
            </span>
          </p>
        )}
        {!result.payment && <p className="security-note">{t('book.receipt.cash')}</p>}
        {hasCredentials ? (
          <>
            <p className="security-note">{t('book.receipt.waOnlyRef')}</p>
            <p className="security-note">{t('book.receipt.keepNow')}</p>
          </>
        ) : null}
      </div>
    );
  }
  const needsCode = otpOn && !vtoken;
  if (serviceMissing)
    return (
      <div className="empty-state" role="alert">
        <h2>{t('book.missing.title')}</h2>
        <p>{t('book.missing.body')}</p>
        <p>
          <a className="btn btn-brand" href="/search">
            {t('book.missing.cta')}
          </a>
        </p>
      </div>
    );
  if (detail?.bookingMode === 'CONTACT_ONLY')
    return (
      <div className="empty-state" role="alert">
        <h2>{t('book.phoneOnly.title')}</h2>
        <p>
          {t('book.phoneOnly.body')} {detail.branch.organization.name}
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
            {t('book.missing.cta')}
          </a>
        </p>
      </div>
    );
  // Everything under the day's list: how to pay, who it is for, and the button that confirms it. It is one
  // node so the page can fold it away once the patient has joined the waiting list instead.
  /**
   * What is still missing before the booking can be sent, in the order the patient meets it. This only names fields: the
   * submit rules themselves are unchanged, and the button keeps its own `disabled` condition below.
   */
  const missing: string[] = [];
  if (!detail) missing.push(t('book.hint.preparing'));
  if (mode === 'DIRECT' && !slotId) missing.push(t('book.field.slot'));
  if (name.trim().length < 2) missing.push(forSomeoneElse ? t('book.field.nameOther') : t('book.field.name'));
  if (!phone.trim() || phoneProblem(phone, t)) missing.push(forSomeoneElse ? t('book.field.phoneOther') : t('book.field.phone'));
  if (needsCode) missing.push(t('book.field.code'));
  if (consent && !agreed) missing.push(t('book.field.consent'));

  const bookingFields = (
    <>
      <span className="field-label" id="pay-l">
        {t('book.payment.method')}
        {priceText ? fill(t('book.payment.priceNote'), { price: priceText }) : ''}
      </span>
      <div className="chips" role="radiogroup" aria-labelledby="pay-l">
        <button
          type="button"
          role="radio"
          aria-checked={payMethod === 'CASH_AT_CLINIC' || !canOnline}
          className={`chip${payMethod === 'CASH_AT_CLINIC' || !canOnline ? ' on' : ''}`}
          onClick={() => setPayMethod('CASH_AT_CLINIC')}
        >
          {t('book.payment.cash')}
        </button>
        {canOnline && (
          <button
            type="button"
            role="radio"
            aria-checked={payMethod === 'ONLINE'}
            className={`chip${payMethod === 'ONLINE' ? ' on' : ''}`}
            onClick={() => setPayMethod('ONLINE')}
          >
            {t('book.payment.online')}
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
        {t('book.other.label')}
      </label>
      {forSomeoneElse && (
        <p className="hint" data-for-someone-hint>
          {t('book.other.hint')}
        </p>
      )}
      <label htmlFor="name">{forSomeoneElse ? t('book.field.nameOther') : t('book.field.name')}</label>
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
          <p className="hint">{t('book.field.birthHint')}</p>
          <label htmlFor="birthDate">{t('book.field.birth')}</label>
          <input id="birthDate" type="date" value={birthDate} max={todayKey} onChange={(e) => setBirthDate(e.target.value)} />
          <label htmlFor="gender">{t('book.field.gender')}</label>
          <select id="gender" value={gender} onChange={(e) => setGender(e.target.value)}>
            <option value="">{t('book.gender.none')}</option>
            <option value="FEMALE">{t('book.gender.female')}</option>
            <option value="MALE">{t('book.gender.male')}</option>
          </select>
        </div>
      )}
      <label htmlFor="phone">{forSomeoneElse ? t('book.field.phoneOther') : t('book.field.phone')}</label>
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
        aria-invalid={phoneTouched && !!phoneProblem(phone, t)}
        aria-describedby={phoneTouched && phoneProblem(phone, t) ? 'phone-error' : undefined}
        className={phoneTouched && phoneProblem(phone, t) ? 'field-invalid' : undefined}
        {...arValidity(arMsg.phone)}
      />
      {phoneTouched && phoneProblem(phone, t) ? (
        <p className="field-error" id="phone-error" role="alert">
          {phoneProblem(phone, t)}
        </p>
      ) : null}
      <label className="checkbox-row" htmlFor="remember-phone">
        <input id="remember-phone" type="checkbox" checked={rememberPhone} onChange={(e) => setRememberPhone(e.target.checked)} />
        <span>{t('book.rememberPhone')}</span>
      </label>
      {needsCode && (
        <>
          {!codeSent ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (phoneProblem(phone, t)) {
                  setPhoneTouched(true);
                  return;
                }
                void sendCode();
              }}
            >
              {t('book.sendCode')}
            </button>
          ) : (
            <>
              <label htmlFor="code">{t('book.field.code')}</label>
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
                {t('book.verify')}
              </button>
            </>
          )}
        </>
      )}
      {/* «لسه ناقص: …» — one line under the last field and above the button, naming exactly what is still missing, so the
          dim button never leaves a patient guessing. It is a list of names, not a sentence, so it stays short on a
          phone and disappears the moment the last field is filled. */}
      <section className="consent-box" aria-labelledby="consent-h">
        <h2 id="consent-h">{consent?.title ?? t('book.consent.title')}</h2>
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
          // While the notice is on its way the page is preparing the booking, not failing at it: the error sentence
          // is for a load that finished with nothing.
          <p className="hint">{consentLoading ? t('book.hint.preparing') : t('book.consent.failed')}</p>
        )}
      </section>
      <TurnstileGate onToken={setTurnstileToken} resetSignal={turnstileReset} />
      {/* The confirm button rides at the bottom of the screen on a phone: the form is long (day, slot, payment, name,
          phone, consent), and a patient who has filled it should not have to hunt for the button at the end of it.
          It is the same button, sticky in the form's own flow, so it is the last thing on the page and always in
          reach. */}
      {/* «إزاي الميعاد بيتأكد»: the last thing read before the button, because it decides what the patient expects
          after tapping it. */}
      <p className="book-mode-line">
        <BookingModeNote mode={mode} />
      </p>
      {/* The booking page carries the notice the policy's §9 promises: what a visit's notes and attachments are, and
          who reads them. One line, next to the button that sends the booking, not buried in a footer. */}
      <p className="note" data-visit-records-notice>
        ملاحظات الدكتور والمرفقات بتتحفظ على الزيارة، وبيشوفها العيادة اللي كتبتها، وبتظهر ليك في سجل زياراتك لما يبقى عندك حساب.
      </p>
      <div className="book-submit-bar" data-book-submit-bar>
        {!busy && missing.length > 0 && (
          <p className="form-missing" data-form-missing role="status">
            <b>{t('book.missing.line')}</b> {missing.join(' · ')}
          </p>
        )}
        <button type="submit" disabled={busy || !detail || needsCode || (mode === 'DIRECT' && !slotId) || !consent || !agreed}>
          {mode === 'DIRECT' ? t('book.submit.confirm') : t('book.submit.request')}
        </button>
      </div>
      {msg && (
        <p className="manage-message" role="alert">
          {msg}
        </p>
      )}
      {botUrl.startsWith('https://t.me/') && (
        <p>
          <a href={botUrl} target="_blank" rel="noreferrer">
            {t('book.openTelegram')}
          </a>
        </p>
      )}
    </>
  );

  return (
    <form className="manage-form" onSubmit={submit}>
      {context}
      <p className="manage-message flush">{mode === 'DIRECT' ? t('book.mode.direct') : t('book.mode.request')}</p>
      <span className="field-label" id="days-l">
        {t('book.pickDay')}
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
          {t('book.requestedTime')} <strong>{timeFmt.format(new Date(requestAt))}</strong> · {t('book.requestedNote')}
        </p>
      )}
      {/* «مفيش مواعيد منشورة»: the service books on published times and has none, so a slot list can only ever be empty.
          The patient is offered the request instead of a phone call, in place, without going back to the place page. */}
      {mode === 'DIRECT' && detail?.bookingState === 'NO_SLOTS' && (
        <div className="mode-warning" role="status" data-no-slots-request>
          <p>
            <strong>{t('book.noslots.title')}</strong> {t('book.noslots.body')}
          </p>
          <button type="button" onClick={() => setMode('REQUEST')}>
            {t('book.noslots.cta')}
          </button>
        </div>
      )}
      {mode === 'DIRECT' && (
        <>
          <span className="field-label" id="slots-l">
            {t('book.slots.title')}
          </span>
          {slotsLoading ? (
            <p className="loading-note">{t('book.slots.loading')}</p>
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
                {t('book.slots.empty')}
                {detail?.branch.phone ? (
                  <>
                    , {t('book.slots.emptyOr')}{' '}
                    <a href={`tel:${detail.branch.phone}`} dir="ltr">
                      {detail.branch.phone}
                    </a>
                  </>
                ) : null}
                .
              </p>
              {detail && date ? (
                <WaitlistForm
                  branchServiceId={serviceId}
                  dayKey={date}
                  dayLabel={dayLabel(date)}
                  consentVersion={consent?.version}
                  onJoined={() => setJoined(true)}
                />
              ) : null}
            </div>
          )}
          {chosenSlot && (
            <p className="hint" role="status">
              {t('book.slot.chosen')} <strong>{timeFmt.format(new Date(chosenSlot.startsAt))}</strong> · {dayLabel(date)}
            </p>
          )}
        </>
      )}
      {joined ? (
        <details className="book-more" data-book-more>
          <summary>عايز تحجز يوم تاني؟</summary>
          <p className="hint">إنت مسجل في قايمة الانتظار. الفورم ده لسه شغال عادي لو عايز تحجز يوم تاني.</p>
          {bookingFields}
        </details>
      ) : (
        bookingFields
      )}
    </form>
  );
}

export default function BookFlow({
  texts = {},
  whatsapp = WHATSAPP_TEMPLATE_DEFAULTS,
}: {
  texts?: SiteTexts;
  whatsapp?: WhatsappTemplates;
}) {
  const t = textReader(texts);
  return (
    <main className="shell manage-page">
      <SiteHeader />
      <section className="manage-panel">
        <h1 className="page-title">{t('book.page.title')}</h1>
        <Suspense fallback={<p>{t('book.loading')}</p>}>
          <BookForm texts={texts} whatsapp={whatsapp} />
        </Suspense>
      </section>
    </main>
  );
}
