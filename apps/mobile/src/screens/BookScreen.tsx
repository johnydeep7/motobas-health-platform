import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import {
  bookingNotice,
  BookingNotice,
  createBooking,
  COLD_START_TIMEOUT_MS,
  Created,
  getService,
  isTimeout,
  listSlots,
  otpConfig,
  otpRequest,
  otpVerify,
  Service,
  ServiceDetail,
  Slot,
  trackEvent,
} from '../api';
import { markBooked, saveBooking, savePatient } from '../storage';
import { serverErrorText } from '../errors';
import { AfterBookingOffers } from '../announcements';
import { MedicalNotice } from '../legal';
import {
  Btn,
  Card,
  Chip,
  ChipRow,
  Field,
  Loading,
  Notice,
  T,
  Waking,
  colors,
  dayLabel,
  fmtDateTime,
  fmtTime,
  nextDays,
  space,
  type,
} from '../ui';
import { formatPrice } from '../facility';

const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;
/** Arabic-Indic digits to ASCII, so ٠١٠... is accepted like 010... */
const normalizeDigits = (v: string) => v.replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) - (d >= '\u06F0' ? 0x06f0 : 0x0660)));

const newKey = () => Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join('');

/** Cairo calendar day (YYYY-MM-DD) of an instant, so a slot picked on the place page opens on its own day. */
const cairoDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

export default function BookScreen({
  service,
  presetSlot,
  onDone,
  onBack,
}: {
  service: Service;
  /** A slot the customer already tapped on a place or clinic page; it is preselected with its own day. */
  presetSlot?: { id: string; startsAt: string };
  onDone: () => void;
  onBack: () => void;
}) {
  useState(() => {
    if (service.branch.organizationId) void trackEvent({ type: 'PROVIDER_VIEW', organizationId: service.branch.organizationId });
  });
  const days = nextDays(14); // the same 14-day window the place page offers slots from
  const [date, setDate] = useState(() => (presetSlot ? cairoDay(presetSlot.startsAt) : days[0]));
  const preset = useRef(presetSlot);
  const [detail, setDetail] = useState<ServiceDetail | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotErr, setSlotErr] = useState('');
  const [slotPhase, setSlotPhase] = useState<'loading' | 'waking' | 'idle' | 'error'>('loading');
  /** True until a slot list arrives: the first call may have to wait for the free host to wake up. */
  const slotCold = useRef(true);
  const [slotRetry, setSlotRetry] = useState(0);
  const [slotId, setSlotId] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [vtoken, setVtoken] = useState('');
  const [otpOn, setOtpOn] = useState(true); // stays on (safe) until the server says verification is off
  useEffect(() => {
    void otpConfig().then((r) => {
      if (r.ok) setOtpOn(r.data.required !== false);
    });
  }, []);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const [botUrl, setBotUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [done, setDone] = useState<Created | null>(null);
  const [confirmedStartAt, setConfirmedStartAt] = useState('');
  const [requestedDay, setRequestedDay] = useState('');
  const [online, setOnline] = useState(false);
  const idem = useRef(newKey()); // one key per attempt: retries never double-book
  const direct = service.bookingMode === 'DIRECT';
  // The booking notice, read from the API: the app shows exactly the words the API stores with the booking.
  const [notice, setNotice] = useState<BookingNotice | null>(null);
  const [agreed, setAgreed] = useState(false);
  const loadNotice = () => {
    void bookingNotice().then((r) => {
      if (r.ok && Array.isArray(r.data?.points)) setNotice(r.data);
    });
  };
  useEffect(() => {
    loadNotice();
  }, []);

  // The service's own record supplies the clinic, its address and the preparation note, so the confirmation can repeat them.
  useEffect(() => {
    void getService(service.id).then((r) => {
      if (r.ok) setDetail(r.data);
    });
  }, [service.id]);
  // Nothing is filled in from this device: the last patient's name and number stay out of the next booking, so a phone
  // handed to someone else in a clinic queue does not book in the wrong name. The saved record is still used by
  // «حجوزاتي» to name the person's own bookings, never to prefill this form.
  useEffect(() => {
    if (!direct) return;
    setSlots([]);
    setSlotId('');
    setSlotErr('');
    setSlotPhase('loading');
    const slow = setTimeout(() => setSlotPhase((p) => (p === 'loading' ? 'waking' : p)), 3000);
    void listSlots(service.id, date, slotCold.current ? COLD_START_TIMEOUT_MS : undefined).then((r) => {
      clearTimeout(slow);
      if (r.ok) {
        slotCold.current = false;
        setSlots(r.data.items);
        setSlotPhase('idle');
        const wanted = preset.current && r.data.items.find((s) => s.id === preset.current!.id);
        if (wanted) {
          setSlotId(wanted.id);
          preset.current = undefined;
        } else if (r.data.items.length) setSlotId(r.data.items[0].id);
      } else {
        setSlotErr(isTimeout(r) ? 'الموقع مش بيرد دلوقتي. جرّب تاني بعد شوية.' : 'مقدرناش نحمّل المواعيد. جرّب تاني.');
        setSlotPhase('error');
      }
    });
  }, [date, direct, service.id, slotRetry]);

  const phoneOk = /^\+?[0-9]{8,15}$/.test(normalizeDigits(phone).replace(/[\s()-]/g, ''));
  async function sendCode() {
    setBusy(true);
    setMsg('');
    setBotUrl('');
    const r = await otpRequest(normalizeDigits(phone).replace(/[\s()-]/g, ''));
    setBusy(false);
    if (r.ok) {
      setCodeSent(true);
      setMsg('بعتنا رمز التحقق على رقمك.');
    } else if (r.status === 409 && (r.data as { code?: string }).code === 'TELEGRAM_NOT_LINKED') {
      setBotUrl(String((r.data as { botUrl?: string }).botUrl ?? ''));
      setMsg('افتح بوت تليجرام وشارك رقمك مرة واحدة، وبعدين ارجع واطلب الرمز.');
    } else setMsg(r.status === 429 ? 'طلبات كتير. استنى دقيقة وجرّب تاني.' : r.status === 0 ? 'مفيش اتصال.' : 'مقدرناش نبعت الرمز.');
  }
  async function verify(c: string = code) {
    setBusy(true);
    setMsg('');
    const r = await otpVerify(normalizeDigits(phone).replace(/[\s()-]/g, ''), c);
    setBusy(false);
    if (r.ok) {
      setVtoken(r.data.verificationToken);
      setMsg('تم التحقق من الرقم.');
    } else setMsg('الرمز غلط أو منتهي.');
  }
  async function submit() {
    setBusy(true);
    setMsg('');
    const body: Record<string, unknown> = {
      branchServiceId: service.id,
      mode: service.bookingMode,
      patientName: name.trim(),
      patientPhone: normalizeDigits(phone).replace(/[\s()-]/g, ''),
      verificationToken: vtoken || undefined,
      paymentMethod: service.onlinePaymentAvailable && online ? 'ONLINE' : 'CASH_AT_CLINIC',
      operationalNote: note.trim() || undefined,
      consentAccepted: agreed,
      consentVersion: notice?.version,
    };
    if (direct) body.slotId = slotId;
    else body.preferredStartAt = new Date(`${date}T10:00:00+02:00`).toISOString();
    const r = await createBooking(body, idem.current);
    setBusy(false);
    if (r.ok) {
      void savePatient({ name: name.trim(), phone: normalizeDigits(phone).replace(/[\s()-]/g, '') });
      // A real booking on this phone: it is what lets a "download the app" style announcement wait for something real.
      void markBooked();
      if (r.data.manageToken)
        await saveBooking({ ref: r.data.publicReference, token: r.data.manageToken, savedAt: new Date().toISOString() });
      setConfirmedStartAt(direct ? (slots.find((s) => s.id === slotId)?.startsAt ?? '') : '');
      setRequestedDay(direct ? '' : date);
      setDone(r.data);
      return;
    }
    const code = (r.data as { code?: string } | undefined)?.code;
    if (code === 'CONSENT_REQUIRED' || code === 'CONSENT_VERSION_MISMATCH') {
      setAgreed(false);
      loadNotice();
      setMsg('اقرأ ملخص البيانات ووافق عليه عشان نكمل.');
      return;
    }
    setVtoken('');
    setCodeSent(false);
    setCode('');
    setMsg(
      serverErrorText(
        r.data,
        r.status === 409
          ? 'الميعاد اتحجز. اختار ميعاد تاني.'
          : r.status === 429
            ? 'وصلت للحد الأقصى من الحجوزات على الرقم ده. كلم العيادة.'
            : r.status === 401
              ? 'التحقق خلص. اطلب رمز جديد.'
              : r.status === 0
                ? 'مفيش اتصال.'
                : 'مقدرناش نكمّل الحجز. راجع البيانات.',
      ),
    );
  }

  /** Who the visit is with and where, taken from the service's own record when it has loaded. */
  const context = (
    <Card>
      <T bold size={type.display}>
        {detail?.medicalService.nameAr ?? service.medicalService.nameAr}
      </T>
      <T muted size={type.small}>
        {detail
          ? `${detail.branch.organization.name} · ${detail.branch.name}`
          : `${service.branch.organization.name} · ${service.branch.name}`}
      </T>
      {detail ? (
        <T muted size={type.small}>
          {detail.branch.addressLine}، {detail.branch.village.nameAr}
        </T>
      ) : null}
      {detail?.preparationInstructions ? (
        <T muted size={type.small}>
          قبل الزيارة: {detail.preparationInstructions}
        </T>
      ) : null}
    </Card>
  );

  if (done)
    return (
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Card>
          <T bold size={20}>
            {done.status === 'CONFIRMED' ? 'الحجز اتأكد' : 'استلمنا طلب الحجز'}
          </T>
          {context}
          <T bold>
            {confirmedStartAt
              ? `ميعاد الزيارة: ${fmtDateTime(confirmedStartAt)}`
              : requestedDay
                ? `اليوم المطلوب (لسه مش مؤكد): ${new Date(`${requestedDay}T12:00:00+02:00`).toLocaleDateString('ar-EG', { dateStyle: 'full', timeZone: 'Africa/Cairo' })}`
                : ''}
          </T>
          <T>رقم الحجز: {done.publicReference}</T>
          {done.payment ? (
            <>
              <Btn
                label={`ادفع ${formatPrice(done.payment.amountCents / 100, 'EGP')} دلوقتي`}
                onPress={() => void Linking.openURL(done.payment!.checkoutUrl)}
              />
              <T muted>الحجز بيتلغي لو الدفع ما اتمش في المهلة. لو دفعت وعايز تلغي، العيادة هتتواصل معاك لرد المبلغ.</T>
            </>
          ) : (
            <T muted>الدفع كاش في العيادة.</T>
          )}
          <T muted>اتحفظ في "حجوزاتي" على الموبايل، ومنها تقدر تتابعه أو تلغيه.</T>
          <AfterBookingOffers />
          <MedicalNotice />
          <Btn label="حجوزاتي" onPress={onDone} />
        </Card>
      </ScrollView>
    );

  const ready = name.trim().length >= 2 && phoneOk && (!otpOn || !!vtoken) && (!direct || !!slotId) && !!notice && agreed;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: space.md }} keyboardShouldPersistTaps="handled">
      {/* The site's small back link, not a full-width button: the button took a band of every screen. */}
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="رجوع"
        onPress={onBack}
        hitSlop={8}
        style={{ alignSelf: 'flex-end', flexDirection: 'row-reverse', alignItems: 'center', gap: 4, minHeight: 32 }}
      >
        <T size={type.h3} style={{ color: colors.brand }}>
          ‹
        </T>
        <T size={type.small} style={{ color: colors.brand }}>
          رجوع
        </T>
      </Pressable>
      {context}
      <T bold size={type.h2}>
        اختار اليوم
      </T>
      {/* Fourteen days wrapped into six rows of chips took the whole first screen and pushed the form below it. The site
        keeps the days in one row you swipe, so the day you pick is one gesture away and the form stays on screen. */}
      <ChipRow>
        {days.map((d) => (
          <Chip key={d} label={dayLabel(d)} active={d === date} onPress={() => setDate(d)} />
        ))}
      </ChipRow>
      {direct ? (
        slotPhase === 'waking' ? (
          <Waking />
        ) : slotErr ? (
          <>
            <Notice text={slotErr} />
            <Btn label="إعادة المحاولة" kind="ghost" onPress={() => setSlotRetry((n) => n + 1)} />
          </>
        ) : slotPhase === 'loading' ? (
          <Loading />
        ) : slots.length ? (
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
            {slots.map((sl) => (
              <Chip key={sl.id} label={fmtTime(sl.startsAt)} active={sl.id === slotId} onPress={() => setSlotId(sl.id)} />
            ))}
          </View>
        ) : (
          <Notice text="مفيش مواعيد متاحة في اليوم ده." />
        )
      ) : (
        <Notice text="ده طلب حجز: المنشأة هتأكد معاك الوقت المناسب بعد ما تبعت الطلب." />
      )}
      <T bold>طريقة الدفع{service.price != null ? ` (سعر الكشف ${formatPrice(service.price, 'EGP')})` : ''}</T>
      <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
        <Chip label="كاش في العيادة" active={!online || !service.onlinePaymentAvailable} onPress={() => setOnline(false)} />
        {service.onlinePaymentAvailable ? <Chip label="دفع أونلاين" active={online} onPress={() => setOnline(true)} /> : null}
      </View>
      <Field label="الاسم" value={name} onChangeText={setName} maxLength={120} />
      <Field
        label="رقم الموبايل"
        value={phone}
        onChangeText={(v) => {
          setPhone(normalizeDigits(v));
          setVtoken('');
          setCodeSent(false);
        }}
        keyboardType="phone-pad"
      />
      {otpOn &&
        !vtoken &&
        (!codeSent ? (
          <Btn label="ابعتلي رمز التحقق" onPress={() => void sendCode()} disabled={!phoneOk} busy={busy} />
        ) : (
          <>
            <Field
              label="رمز التحقق (6 أرقام)"
              value={code}
              onChangeText={(v) => {
                const c = v.replace(/\D/g, '');
                setCode(c);
                if (c.length === 6) void verify(c);
              }}
              keyboardType="number-pad"
              maxLength={6}
              autoComplete="sms-otp"
              textContentType="oneTimeCode"
            />
            <Btn label="تحقق" onPress={() => void verify(code)} disabled={code.length !== 6} busy={busy} />
          </>
        ))}
      {showNote ? (
        <Field label="ملاحظة (اختياري)" value={note} onChangeText={setNote} maxLength={300} />
      ) : (
        <Btn label="إضافة ملاحظة" kind="ghost" onPress={() => setShowNote(true)} />
      )}
      <Notice text={msg} />
      {botUrl ? <Btn label="افتح بوت تليجرام" onPress={() => void Linking.openURL(botUrl)} /> : null}
      <Card>
        <T bold size={15}>
          {notice?.title ?? 'قبل ما تأكد الحجز'}
        </T>
        {notice ? (
          <>
            <T muted size={13}>
              {notice.intro}
            </T>
            {notice.points.map((point) => (
              <T key={point} muted size={13}>
                • {point}
              </T>
            ))}
            <Chip label={notice.agreeLabel} active={agreed} onPress={() => setAgreed(!agreed)} />
          </>
        ) : (
          <T muted size={13}>
            جاري تحميل نص الموافقة...
          </T>
        )}
      </Card>
      {!ready && !busy ? (
        <T muted>
          {otpOn && !vtoken
            ? 'اكتب اسمك ورقمك وتحقق منه عشان تكمل.'
            : !phoneOk
              ? 'اكتب رقم موبايل صحيح.'
              : !slotId && direct
                ? 'اختار ميعاد.'
                : name.trim().length < 2
                  ? 'اكتب اسمك.'
                  : 'وافق على ملخص البيانات عشان تكمل.'}
        </T>
      ) : null}
      <MedicalNotice />
      <Btn label="تأكيد الحجز" onPress={() => void submit()} disabled={!ready} busy={busy} />
    </ScrollView>
  );
}
