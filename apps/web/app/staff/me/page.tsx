'use client';

import { useCallback, useEffect, useState } from 'react';
import LoginForm from '../../_components/LoginForm';
import type { LoginResult } from '../../_components/LoginForm';
import { STAFF_RECOVERY } from '../../_components/LoginForm';
import { apiClient, getCsrfToken, setCsrfToken } from '../../_lib/api-client';
import { BOOKING_MODE_AR, BOOKING_STATUS_AR } from '../../_lib/labels';
import { arabicDigits, arabicDateTime } from '../../_lib/digits';
import { RATING_SCALE, stars } from '../../_lib/ratings';
import { doctorName } from '../../_lib/names';
import { formatPrice } from '../../_lib/facility';
import SiteHeader from '../../_components/SiteHeader';
import DoctorVideosPanel from '../../_components/DoctorVideosPanel';
import VisitAttachmentsPanel from '../../_components/VisitAttachmentsPanel';

type Slot = { id: string; startsAt: string; endsAt: string; capacity: number; bookedCount: number };
type Schedule = { id: string; weekday: number; startTime: string; endTime: string; effectiveFrom: string; effectiveTo: string | null };
type Service = {
  id: string;
  isActive: boolean;
  bookingMode: string;
  durationMinutes: number | null;
  capacity: number;
  medicalService: { nameAr: string };
  branch: { name: string; organization: { name: string } };
  schedules: Schedule[];
};
type Me = {
  id: string;
  fullName: string;
  professionalBio: string | null;
  photoUrl: string | null;
  defaultAppointmentMinutes: number;
  verification: string;
  specialties: Array<{ specialty: { nameAr: string } }>;
  services: Service[];
  upcomingSlots: Slot[];
};
type DayItem = {
  id: string;
  publicReference: string;
  patientName: string;
  /** The doctor calls his own patient back, so the day list carries the whole number, not only the last four digits. */
  patientPhone?: string;
  phoneTail: string;
  time: string | null;
  status: string;
  mode: string;
  checkedIn: boolean;
  service: string;
  branch: string;
  branchId: string;
  organizationId: string;
};
type Patient = { name: string; phone?: string; phoneTail: string; visits: number; lastVisit: string | null };
/** One of his own past visits, with the short note he writes on it. */
type PastVisit = {
  id: string;
  publicReference: string;
  patientName: string;
  patientPhone?: string;
  phoneTail: string;
  status: string;
  mode: string;
  time: string | null;
  checkedIn: boolean;
  service: string;
  branch: string;
  note: string | null;
  noteUpdatedAt: string | null;
  /** «وسم التشخيص» on the note, when the doctor picked one from the owner's list. */
  diagnosisTag?: { id: string; nameAr: string } | null;
  /** «تذكير المتابعة»: what he promised this visit, or null when he set none. */
  followUp?: { intervalDays: number; dueOn: string; sentAt: string | null; cancelledAt: string | null; noteAr: string | null } | null;
  branchId?: string;
  organizationId?: string;
};
type Review = {
  id: string;
  rating: number;
  comment: string | null;
  patientLabel: string;
  createdAt: string;
  replyText: string | null;
  repliedAt: string | null;
};
type Summary = {
  date: string;
  doctor: {
    id: string;
    fullName: string;
    photoUrl: string | null;
    verification: string;
    specialties: string[];
    branches: Array<{ id: string; name: string; clinic: string; organizationId: string }>;
  };
  today: { bookings: number; completed: number; remaining: number; items: DayItem[] };
  numbers: {
    windowDays: number;
    today: { booked: number; completed: number };
    week: { completed: number; revenue: number };
    month: {
      booked: number;
      completed: number;
      cancelled: number;
      noShow: number;
      distinctPatients: number;
      returningPatients: number;
      revenue: number;
    };
    income: {
      basis: 'PER_VISIT' | 'SHARE';
      sharePercent: number | null;
      completedVisits: number;
      revenue: number;
      amount: number;
      unitPrice: number | null;
      averagePrice: number | null;
    };
  };
  patients: Patient[];
  reviews: { count: number; average: number | null; items: Review[] };
};

/* The name after «د.» comes from _lib/names, so the clinic's reviews panel writes his name the same way. */

const WD = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const slotFmt = new Intl.DateTimeFormat('ar-EG', {
  timeZone: 'Africa/Cairo',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const timeOnly = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });

const api = apiClient('');

/** A doctor's own page: his day, his numbers, the patients who come back to him, what they said about him, and his hours. */
export default function DoctorMePage() {
  const [checking, setChecking] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [bio, setBio] = useState('');
  const [photo, setPhoto] = useState('');
  const [minutes, setMinutes] = useState('20');
  const [hours, setHours] = useState({ weekday: '', start: '', end: '' });
  const [lineMsg, setLineMsg] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [replyFor, setReplyFor] = useState('');
  const [replyText, setReplyText] = useState('');
  /** His own completed visits and the note draft on each: the patient reads the saved note on their visit log. */
  const [past, setPast] = useState<PastVisit[]>([]);
  const [noteFor, setNoteFor] = useState('');
  const [noteText, setNoteText] = useState('');
  /** The tag picked for the note being written, and the owner's list it is picked from. */
  const [noteTag, setNoteTag] = useState('');
  const [tags, setTags] = useState<Array<{ id: string; nameAr: string }>>([]);
  // «أنت على باقة …»: one line, read once with the rest of the page, from the stages the panel owns.
  const [packageName, setPackageName] = useState('');
  /** «تذكير المتابعة»: the visit whose follow-up is being set, and the number of days he typed. */
  const [followUpFor, setFollowUpFor] = useState('');
  const [followUpDays, setFollowUpDays] = useState('14');
  /** «مرفقات الزيارة»: the visit whose files are open. */
  const [attachFor, setAttachFor] = useState('');

  const load = useCallback(async () => {
    const [r, s] = await Promise.all([api('/me/doctor'), api('/me/doctor/summary')]);
    if (r.ok) {
      const d = r.data as Me;
      setMe(d);
      setBio(d.professionalBio ?? '');
      setPhoto(d.photoUrl ?? '');
      setMinutes(String(d.defaultAppointmentMinutes ?? 20));
      setMsg('');
    } else
      setMsg(
        r.status === 404 ? 'الحساب ده مش مربوط بملف طبيب. اطلب من إدارة ميعاد تربطه بملفك.' : 'مقدرناش نحمّل بياناتك. جرّب تحديث الصفحة.',
      );
    if (s.ok && (s.data as Summary)?.today) setSummary(s.data as Summary);
    // «سجل الزيارات»: only what the owner switched on is drawn; with the switch off the API answers 404 and the list stays empty.
    const [p, t] = await Promise.all([api('/me/doctor/bookings?filter=past'), api('/me/doctor/diagnosis-tags')]);
    const mine = await api('/plan-stages/mine');
    if (mine.ok) {
      const first = ((mine.data as { stages?: Array<{ stageNameAr: string; priceText?: string | null }> }).stages ?? [])[0];
      // The name and the price are one line, read once: the price is null while the owner keeps prices off the site.
      setPackageName(first ? [first.stageNameAr, first.priceText].filter(Boolean).join(' · ') : '');
    }
    // The owner's tag list, read once: an empty list simply means he has not written one yet.
    if (t.ok) setTags(Array.isArray(t.data) ? (t.data as Array<{ id: string; nameAr: string }>) : []);
    setPast(p.ok ? ((p.data as { bookings?: PastVisit[] }).bookings ?? []).filter((b) => b.status === 'COMPLETED').slice(0, 20) : []);
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const r = await api('/auth/me');
        if (alive && r.ok) {
          setCsrfToken((r.data as { csrfToken?: string | null }).csrfToken ?? '');
          setSignedIn(true);
          await load();
        }
      } catch {
        /* not signed in */
      }
      if (alive) setChecking(false);
    })();
    return () => {
      alive = false;
    };
  }, [load]);

  /**
   * Ending the session from this page. A doctor's screen had no way out at all: the only links were back to the
   * bookings list, which sends a doctor straight back here. On a shared clinic computer that left the doctor signed in.
   */
  async function logout() {
    await api('/auth/logout', 'POST').catch(() => null);
    setCsrfToken('');
    setSignedIn(false);
    window.location.replace('/staff');
  }

  async function login(identifier: string, password: string): Promise<LoginResult> {
    setMsg('');
    let r: Awaited<ReturnType<typeof api>>;
    try {
      r = await api('/auth/login', 'POST', { identifier, password });
    } catch {
      return { ok: false, status: 0, networkError: true };
    }
    if (!r.ok) return { ok: false, status: r.status };
    setCsrfToken((r.data as { csrfToken?: string }).csrfToken ?? '');
    setSignedIn(true);
    await load();
    return { ok: true, status: r.status };
  }

  async function saveProfile() {
    setBusy(true);
    setMsg('');
    const r = await api('/me/doctor', 'PATCH', { professionalBio: bio, photoUrl: photo });
    setBusy(false);
    setMsg(r.ok ? 'اتحفظت بياناتك.' : 'مش اتحفظ. جرّب تاني.');
    if (r.ok) await load();
  }

  async function saveMinutes() {
    const n = Number(minutes);
    if (!Number.isInteger(n) || n < 5 || n > 240) {
      setMsg('مدة الكشف لازم تكون بين 5 و240 دقيقة.');
      return;
    }
    setBusy(true);
    setMsg('');
    const r = await api('/me/doctor', 'PATCH', { defaultAppointmentMinutes: n });
    setBusy(false);
    setMsg(r.ok ? 'اتحفظت مدة الكشف.' : 'مش اتحفظت. جرّب تاني.');
    if (r.ok) await load();
  }

  async function addHours(serviceId: string) {
    if (!hours.weekday || !hours.start || !hours.end) return;
    setBusy(true);
    setLineMsg('');
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
    const r = await api(`/me/doctor/services/${serviceId}/hours`, 'POST', {
      weekday: Number(hours.weekday),
      startTime: hours.start,
      endTime: hours.end,
      effectiveFrom: today,
    });
    setBusy(false);
    setLineMsg(
      r.ok
        ? 'اتسجلت ساعات العمل. اضغط «ولّد المواعيد» عشان تبقى متاحة للمرضى.'
        : r.status === 409
          ? 'فيه تعارض مع مواعيد تانية لنفس الخدمة.'
          : 'مش اتسجلت. اتأكد إن البداية قبل النهاية.',
    );
    if (r.ok) {
      setHours({ weekday: '', start: '', end: '' });
      await load();
    }
  }

  async function removeHours(serviceId: string, ruleId: string) {
    setBusy(true);
    setLineMsg('');
    const r = await api(`/me/doctor/services/${serviceId}/hours/${ruleId}`, 'DELETE');
    setBusy(false);
    setLineMsg(r.ok ? 'اتشالت ساعات العمل دي.' : 'مش اتحذفت. جرّب تاني.');
    if (r.ok) await load();
  }

  async function generate(serviceId: string) {
    setBusy(true);
    setLineMsg('');
    const from = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
    const to = new Date(Date.now() + 14 * 86400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
    const r = await api(`/me/doctor/services/${serviceId}/slots/generate`, 'POST', { fromDate: from, toDate: to });
    setBusy(false);
    const d = r.data as { inserted?: number; attempted?: number };
    setLineMsg(
      r.ok
        ? `اتولّد ${d.inserted ?? 0} ميعاد فاضي من ${d.attempted ?? 0}.`
        : 'مش اتعملوا. اتأكد إن فيه ساعات عمل مسجلة وإن مدة الكشف متظبطة على الخدمة.',
    );
    if (r.ok) await load();
  }

  /** «وصل» and «خلصت» from his own day: the same two actions the desk has, for his patients only. */
  async function mark(item: DayItem, action: 'check-in' | 'complete') {
    setBusy(true);
    setMsg('');
    const r = await api(`/bookings/organizations/${item.organizationId}/branches/${item.branchId}/${item.id}/${action}`, 'POST');
    setBusy(false);
    if (!r.ok) {
      setMsg(action === 'complete' ? 'مينفعش تقفل الزيارة قبل ميعادها بأكتر من ساعة.' : 'مقدرناش نسجل الوصول.');
      return;
    }
    await load();
  }

  async function reply(reviewId: string) {
    setBusy(true);
    setMsg('');
    const r = await api(`/me/doctor/reviews/${reviewId}/reply`, 'PATCH', { text: replyText });
    setBusy(false);
    if (!r.ok) {
      setMsg('مقدرناش نحفظ الرد. جرّب تاني.');
      return;
    }
    setReplyFor('');
    setReplyText('');
    await load();
  }

  async function saveNote(bookingId: string) {
    setBusy(true);
    setMsg('');
    const r = await api(`/me/doctor/bookings/${bookingId}/note`, 'PUT', { text: noteText, diagnosisTagId: noteTag || null });
    setBusy(false);
    if (!r.ok) {
      setMsg('مقدرناش نحفظ الملاحظة. جرّب تاني.');
      return;
    }
    setNoteFor('');
    setNoteText('');
    setNoteTag('');
    setMsg('اتحفظت الملاحظة، وهتظهر للمريض في سجل زياراته.');
    await load();
  }

  /** «تذكير المتابعة»: the number of days, or clearing it with an empty value. */
  async function saveFollowUp(bookingId: string, days: number | null) {
    setBusy(true);
    setMsg('');
    const r = await api(`/me/doctor/bookings/${bookingId}/follow-up`, 'PUT', { intervalDays: days });
    setBusy(false);
    if (!r.ok) {
      const body = r.data as { messageAr?: string; message?: string };
      setMsg(body.messageAr ?? 'مقدرناش نحفظ المتابعة.');
      return;
    }
    setFollowUpFor('');
    setMsg(days === null ? 'اتشال تذكير المتابعة.' : `هيتبعت تذكير متابعة بعد ${arabicDigits(days)} يوم.`);
    await load();
  }

  async function clearNote(bookingId: string) {
    setBusy(true);
    setMsg('');
    const r = await api(`/me/doctor/bookings/${bookingId}/note`, 'DELETE');
    setBusy(false);
    setMsg(r.ok ? 'اتشالت الملاحظة.' : 'مش اتحذفت. جرّب تاني.');
    if (r.ok) await load();
  }

  const n = summary?.numbers;
  /** The figure as arithmetic he can check, not only the name of the rule: visits, price, result. */
  const incomeLine = (income: Summary['numbers']['income']) => {
    if (!income.completedVisits) return 'لسه مفيش كشوف في الفترة دي.';
    const visits = arabicDigits(income.completedVisits);
    if (income.basis === 'SHARE')
      return `${arabicDigits(income.sharePercent ?? 0)}٪ من إيراد ${visits} كشف (${formatPrice(income.revenue, 'EGP')}) = ${formatPrice(income.amount, 'EGP')}`;
    if (income.unitPrice !== null) return `${visits} كشف × ${formatPrice(income.unitPrice, 'EGP')} = ${formatPrice(income.amount, 'EGP')}`;
    return `${visits} كشف بإجمالي ${formatPrice(income.revenue, 'EGP')}، يعني ${formatPrice(income.averagePrice ?? 0, 'EGP')} للكشف في المتوسط = ${formatPrice(income.amount, 'EGP')}`;
  };

  return (
    <main className="shell search-page">
      <SiteHeader
        extra={[{ href: '/staff', label: 'الحجوزات' }, ...(signedIn && me ? [{ href: '#doctor-hours', label: 'مواعيد العمل' }] : [])]}
        nav="none"
        cta={false}
      />
      {signedIn && (
        <p
          className="admin-session-row"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, margin: '0 0 10px' }}
        >
          <button
            type="button"
            className="danger-button"
            style={{ marginTop: 0 }}
            aria-label="خروج من صفحة الطبيب"
            onClick={() => void logout()}
          >
            خروج
          </button>
        </p>
      )}
      {checking && <p className="manage-message">جاري التحقق...</p>}
      {!checking && !signedIn && (
        <LoginForm
          title="دخول الأطباء"
          idLabel="الإيميل"
          idKind="email"
          submit={login}
          checking={checking}
          intro="سجّل دخولك بالإيميل وكلمة المرور اللي إدارة المكان عملتهم لك."
          recovery={STAFF_RECOVERY}
        />
      )}
      {!checking && signedIn && (
        <>
          {msg && <p className="manage-message">{msg}</p>}
          {me && (
            <>
              <section className="card panel-card doctor-head">
                {me.photoUrl && <img className="doctor-photo" src={me.photoUrl} alt={`صورة د. ${me.fullName}`} width={72} height={72} />}
                <div>
                  <p className="eyebrow">د. {doctorName(me.fullName)}</p>
                  {packageName && (
                    <p className="note" data-package-line>
                      أنت على باقة {packageName}.
                    </p>
                  )}
                  <p>
                    {me.specialties.map((s) => s.specialty.nameAr).join('، ') || 'بدون تخصص مسجل'} ·{' '}
                    {me.verification === 'VERIFIED' ? 'موثق' : 'لسه بيتأكد'}
                  </p>
                  {summary?.doctor && summary.doctor.branches.length > 0 && (
                    <p className="note">{summary.doctor.branches.map((b) => `${b.clinic} - ${b.name}`).join(' · ')}</p>
                  )}
                </div>
              </section>

              {summary?.today && (
                <>
                  <section className="card panel-card">
                    <h2>النهاردة</h2>
                    <ul className="stat-strip">
                      <li className="stat-tile">
                        <strong className="stat-figure">{arabicDigits(summary.today.bookings)}</strong>
                        <span>حجز</span>
                      </li>
                      <li className="stat-tile">
                        <strong className="stat-figure">{arabicDigits(summary.today.remaining)}</strong>
                        <span>لسه جايين</span>
                      </li>
                      <li className="stat-tile">
                        <strong className="stat-figure">{arabicDigits(summary.today.completed)}</strong>
                        <span>خلصوا</span>
                      </li>
                    </ul>
                    {summary.today.items.length === 0 ? (
                      <p>مفيش حجوزات عليك النهاردة. أول ما حد يحجز معاك هتلاقيه هنا.</p>
                    ) : (
                      <div className="results-list">
                        {summary.today.items.map((item) => (
                          <article className="card booking-card" key={item.id}>
                            <div className="booking-head">
                              <strong>
                                {item.time ? timeOnly.format(new Date(item.time)) : 'وقت مطلوب'} · {item.patientName}
                              </strong>
                              <span className="member-tag">{BOOKING_STATUS_AR[item.status] ?? item.status}</span>
                            </div>
                            <p className="note">
                              {item.service} · {item.branch} · رقم الحجز {item.publicReference} · تليفون المريض{' '}
                              <a href={`tel:${item.patientPhone ?? item.phoneTail}`} dir="ltr">
                                {arabicDigits(item.patientPhone ?? item.phoneTail)}
                              </a>
                            </p>
                            {['PENDING', 'CONFIRMED', 'CHECKED_IN'].includes(item.status) && (
                              <div className="inline-actions booking-actions">
                                {item.status !== 'CHECKED_IN' && (
                                  <button type="button" disabled={busy} onClick={() => void mark(item, 'check-in')}>
                                    وصل
                                  </button>
                                )}
                                <button type="button" disabled={busy} onClick={() => void mark(item, 'complete')}>
                                  خلصت
                                </button>
                              </div>
                            )}
                          </article>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="card panel-card">
                    <h2>أرقامك</h2>
                    <ul className="stat-strip">
                      <li className="stat-tile">
                        <strong className="stat-figure">{arabicDigits(n!.today.completed)}</strong>
                        <span>كشف النهاردة</span>
                      </li>
                      <li className="stat-tile">
                        <strong className="stat-figure">{arabicDigits(n!.week.completed)}</strong>
                        <span>كشف آخر ٧ أيام</span>
                      </li>
                      <li className="stat-tile">
                        <strong className="stat-figure">{arabicDigits(n!.month.completed)}</strong>
                        <span>كشف آخر {arabicDigits(n!.windowDays)} يوم</span>
                      </li>
                      <li className="stat-tile">
                        <strong className="stat-figure">{arabicDigits(n!.month.returningPatients)}</strong>
                        <span>مريض رجع لك</span>
                      </li>
                      <li className="stat-tile">
                        <strong className="stat-figure">{arabicDigits(n!.month.noShow)}</strong>
                        <span>مجاش</span>
                      </li>
                    </ul>
                    <p className="note">
                      من {arabicDigits(n!.month.distinctPatients)} مريض شفتهم في {arabicDigits(n!.windowDays)} يوم،{' '}
                      {arabicDigits(n!.month.returningPatients)} رجعوا لك تاني.
                    </p>
                    <div className="income-line">
                      <strong>دخلك من الكشوف: {formatPrice(n!.income.amount, 'EGP')}</strong>
                      <p className="note">
                        {n!.income.basis === 'SHARE'
                          ? 'طريقة الحساب: نسبة متفق عليها من إيراد الكشوف'
                          : 'طريقة الحساب: سعر الكشف كامل × عدد الكشوف'}
                      </p>
                      <p className="note">{incomeLine(n!.income)}</p>
                    </div>
                  </section>

                  <section className="card panel-card">
                    <h2>مرضاك ({arabicDigits(summary.patients.length)})</h2>
                    {summary.patients.length === 0 ? (
                      <p>لسه مفيش مرضى اتكشفوا عندك.</p>
                    ) : (
                      <div className="results-list">
                        {summary.patients.map((p) => (
                          <div className="member-card" key={`${p.name}-${p.phoneTail}`}>
                            <div className="member-top">
                              <strong>{p.name}</strong>
                              {p.visits >= 2 && <span className="member-tag">رجع لك {arabicDigits(p.visits)} مرات</span>}
                            </div>
                            <p className="note">
                              {p.visits >= 2 ? `آخر زيارة: ${p.lastVisit ? arabicDateTime(p.lastVisit) : '—'}` : 'أول زيارة'} ·{' '}
                              <a href={`tel:${p.phone ?? p.phoneTail}`} dir="ltr">
                                {arabicDigits(p.phone ?? p.phoneTail)}
                              </a>
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {past.length > 0 && (
                    <section className="card panel-card">
                      <h2>ملاحظات الزيارات</h2>
                      <p className="note">
                        اكتب على كل زيارة خلصت كلمتك: الحالة والكلام والوصية، في سطرين. المريض بيشوفها في سجل زياراته هو بس، ومحدش تاني.
                      </p>
                      <div className="results-list">
                        {past.map((v) => (
                          <div className="member-card" key={v.id}>
                            <div className="member-top">
                              <strong>{v.patientName}</strong>
                              <span className="member-tag">{v.time ? timeOnly.format(new Date(v.time)) : '—'}</span>
                            </div>
                            <p className="note">
                              {v.service} · {v.branch} · رقم الحجز {v.publicReference} · آخر ٣ أرقام {arabicDigits(v.phoneTail)}
                            </p>
                            {v.note ? (
                              <p className="note">
                                <strong>ملاحظتك:</strong> {v.note}
                                {v.diagnosisTag ? <span className="chip soft">{v.diagnosisTag.nameAr}</span> : null}
                              </p>
                            ) : (
                              <p className="note">لسه مفيش ملاحظة على الزيارة دي.</p>
                            )}
                            {noteFor === v.id ? (
                              <div>
                                <textarea
                                  className="field-area"
                                  aria-label="ملاحظتك على الزيارة"
                                  rows={3}
                                  maxLength={1200}
                                  value={noteText}
                                  onChange={(e) => setNoteText(e.target.value)}
                                  placeholder="الحالة، الكلام، والوصية في سطرين"
                                />
                                <label className="field-inline">
                                  <span>وسم التشخيص (اختياري)</span>
                                  <select value={noteTag} onChange={(e) => setNoteTag(e.target.value)}>
                                    <option value="">بدون وسم</option>
                                    {tags.map((tag) => (
                                      <option key={tag.id} value={tag.id}>
                                        {tag.nameAr}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <div className="inline-actions">
                                  <button
                                    type="button"
                                    className="btn btn-brand btn-sm"
                                    disabled={busy}
                                    onClick={() => void saveNote(v.id)}
                                  >
                                    حفظ الملاحظة
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => {
                                      setNoteFor('');
                                      setNoteText('');
                                    }}
                                  >
                                    إلغاء
                                  </button>
                                  {v.note && (
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      disabled={busy}
                                      onClick={() => void clearNote(v.id)}
                                    >
                                      امسح الملاحظة
                                    </button>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => {
                                  setNoteFor(v.id);
                                  setNoteText(v.note ?? '');
                                  setNoteTag(v.diagnosisTag?.id ?? '');
                                }}
                              >
                                {v.note ? 'عدّل الملاحظة' : 'اكتب ملاحظة'}
                              </button>
                            )}
                            <div className="inline-actions" style={{ marginTop: 6 }}>
                              {v.followUp && !v.followUp.cancelledAt ? (
                                <span className="note">
                                  متابعة بعد {arabicDigits(v.followUp.intervalDays)} يوم · {v.followUp.dueOn}
                                  {v.followUp.sentAt ? ' · اتبعت' : ''}
                                </span>
                              ) : (
                                <span className="note">مفيش تذكير متابعة على الزيارة دي.</span>
                              )}
                              {followUpFor === v.id ? (
                                <>
                                  <input
                                    className="field-inline"
                                    aria-label="بعد كام يوم"
                                    type="number"
                                    min={1}
                                    max={365}
                                    value={followUpDays}
                                    onChange={(e) => setFollowUpDays(e.target.value)}
                                  />
                                  <button
                                    type="button"
                                    className="btn btn-brand btn-sm"
                                    disabled={busy}
                                    onClick={() => void saveFollowUp(v.id, Number(followUpDays))}
                                  >
                                    حفظ المتابعة
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    disabled={busy}
                                    onClick={() => void saveFollowUp(v.id, null)}
                                  >
                                    شيلها
                                  </button>
                                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFollowUpFor('')}>
                                    إلغاء
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => {
                                    setFollowUpFor(v.id);
                                    setFollowUpDays(String(v.followUp?.intervalDays ?? 14));
                                  }}
                                >
                                  {v.followUp && !v.followUp.cancelledAt ? 'عدّل المتابعة' : 'متابعة بعد كام يوم'}
                                </button>
                              )}
                              {v.organizationId && v.branchId && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => setAttachFor(attachFor === v.id ? '' : v.id)}
                                >
                                  {attachFor === v.id ? 'إغلاق المرفقات' : 'المرفقات'}
                                </button>
                              )}
                            </div>
                            {attachFor === v.id && v.organizationId && v.branchId && (
                              <VisitAttachmentsPanel
                                call={api}
                                base={`/organizations/${v.organizationId}/branches/${v.branchId}/${v.id}/attachments`}
                                onClose={() => setAttachFor('')}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  <section className="card panel-card">
                    <h2>تقييمات المرضى</h2>
                    {summary.reviews.count === 0 ? (
                      <p>لسه محدش قيّمك. المريض بيقيّم بعد الزيارة من صفحة متابعة حجزه، والتقييم بيظهر هنا.</p>
                    ) : (
                      <>
                        <p className="note">
                          {arabicDigits(summary.reviews.count)} تقييم ·{' '}
                          <span aria-hidden="true">{stars(Math.round(summary.reviews.average ?? 0))}</span> المتوسط{' '}
                          {arabicDigits(summary.reviews.average ?? 0)} من {RATING_SCALE}
                        </p>
                        <div className="results-list">
                          {summary.reviews.items.map((r) => (
                            <div className="member-card" key={r.id}>
                              <div className="member-top">
                                <strong>
                                  {'★'.repeat(r.rating)}
                                  {'☆'.repeat(5 - r.rating)}
                                </strong>
                                <span className="member-tag">{r.patientLabel}</span>
                              </div>
                              {r.comment && <p>{r.comment}</p>}
                              <p className="note">{arabicDateTime(r.createdAt)}</p>
                              {r.replyText ? (
                                <p className="note">
                                  <strong>ردك:</strong> {r.replyText}
                                </p>
                              ) : replyFor === r.id ? (
                                <div className="inline-actions">
                                  <input
                                    className="field-inline"
                                    aria-label="ردك"
                                    value={replyText}
                                    maxLength={600}
                                    onChange={(e) => setReplyText(e.target.value)}
                                    placeholder="اكتب ردك للمريض"
                                  />
                                  <button type="button" disabled={busy || !replyText.trim()} onClick={() => void reply(r.id)}>
                                    حفظ الرد
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => {
                                      setReplyFor('');
                                      setReplyText('');
                                    }}
                                  >
                                    إلغاء
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => {
                                    setReplyFor(r.id);
                                    setReplyText('');
                                  }}
                                >
                                  رد على التقييم
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </section>
                </>
              )}

              <section className="card panel-card">
                <h2>بياناتك</h2>
                <label className="field-label" htmlFor="photo">
                  رابط صورتك (اختياري)
                </label>
                <input
                  className="field-inline"
                  id="photo"
                  dir="ltr"
                  value={photo}
                  maxLength={500}
                  onChange={(e) => setPhoto(e.target.value)}
                  placeholder="https://..."
                />
                <label className="field-label" htmlFor="bio">
                  نبذة عنك (بتظهر للمرضى)
                </label>
                <textarea className="field-area" id="bio" value={bio} onChange={(e) => setBio(e.target.value)} rows={4} maxLength={1500} />
                <button type="button" className="btn btn-brand btn-sm" onClick={() => void saveProfile()} disabled={busy}>
                  {busy ? 'جاري الحفظ...' : 'حفظ البيانات'}
                </button>
                <label className="field-label" htmlFor="mins">
                  مدة الكشف (بالدقايق)
                </label>
                <p className="note field-hint">دي المدة الافتراضية لكل ميعاد. الإدارة تقدر تغيّرها لكل خدمة لو حبت.</p>
                <input
                  className="field-narrow"
                  id="mins"
                  type="number"
                  min={5}
                  max={240}
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                />
                <button type="button" className="btn btn-brand btn-sm" onClick={() => void saveMinutes()} disabled={busy}>
                  حفظ المدة
                </button>
              </section>

              <section className="card panel-card">
                <h2>فيديوهات صفحتك</h2>
                <p className="note">
                  فيديو قصير بيظهر على صفحتك العامة. لينك يوتيوب بس، والصفحة مش بتحمّل حاجة منه غير لما المريض يدوس تشغيل.
                </p>
                <DoctorVideosPanel path="/me/doctor/videos" call={api} />
              </section>

              <section id="doctor-hours" className="card panel-card doctor-hours">
                <h2>خدماتك ومواعيد العمل</h2>
                {me.services.length === 0 && <p>لسه مفيش خدمات مربوطة بيك. إدارة المكان بتربط الخدمات بالفروع.</p>}
                {me.services.map((s) => (
                  <div className="service-row" key={s.id}>
                    <p>
                      <strong>{s.medicalService.nameAr}</strong> · {s.branch.organization.name} / {s.branch.name} ·{' '}
                      {BOOKING_MODE_AR[s.bookingMode] ?? s.bookingMode}
                      {s.durationMinutes ? ` · ${s.durationMinutes} دقيقة` : ''}
                      {s.isActive ? '' : ' · موقوفة'}
                    </p>
                    {s.schedules.length ? (
                      <div>
                        {s.schedules.map((h) => (
                          <p key={h.id}>
                            {WD[h.weekday]} {h.startTime}-{h.endTime}{' '}
                            <button type="button" className="btn-link" disabled={busy} onClick={() => void removeHours(s.id, h.id)}>
                              شيل
                            </button>
                          </p>
                        ))}
                      </div>
                    ) : (
                      <p>مفيش ساعات عمل مسجلة للخدمة دي.</p>
                    )}
                    <div className="inline-actions">
                      <select
                        className="field-inline"
                        aria-label="اليوم"
                        value={hours.weekday}
                        onChange={(e) => setHours({ ...hours, weekday: e.target.value })}
                      >
                        <option value="">اختار اليوم</option>
                        {WD.map((w, i) => (
                          <option key={w} value={i}>
                            {w}
                          </option>
                        ))}
                      </select>
                      <input
                        className="field-inline"
                        aria-label="من"
                        type="time"
                        value={hours.start}
                        onChange={(e) => setHours({ ...hours, start: e.target.value })}
                      />
                      <input
                        className="field-inline"
                        aria-label="إلى"
                        type="time"
                        value={hours.end}
                        onChange={(e) => setHours({ ...hours, end: e.target.value })}
                      />
                      <button
                        type="button"
                        className="btn btn-brand btn-sm"
                        disabled={busy || !hours.weekday || !hours.start || !hours.end}
                        onClick={() => void addHours(s.id)}
                      >
                        أضف ساعات عمل
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void generate(s.id)}>
                        ولّد المواعيد (14 يوم)
                      </button>
                    </div>
                  </div>
                ))}
                {lineMsg && <p className="manage-message">{lineMsg}</p>}
              </section>

              <section className="card panel-card">
                <h2>المواعيد الفاضية الجاية (14 يوم)</h2>
                {me.upcomingSlots.length ? (
                  <p>
                    {me.upcomingSlots.map((s) => (
                      <span key={s.id} className="chip">
                        {slotFmt.format(new Date(s.startsAt))}
                        {s.capacity > 1 ? ` (${s.capacity - s.bookedCount} متاح)` : ''}
                      </span>
                    ))}
                  </p>
                ) : (
                  <p>مفيش مواعيد فاضية متاحة للحجز دلوقتي. المواعيد بتتولد من مواعيد العمل المسجلة، فلما تتسجل هتظهر هنا.</p>
                )}
              </section>
            </>
          )}
        </>
      )}
    </main>
  );
}
