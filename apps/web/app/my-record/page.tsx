'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiClient, setCsrfToken } from '../_lib/api-client';
import { arabicDigits, arabicDate, arabicDateTime, normalizeDigits } from '../_lib/digits';
import { formatPrice, PRICE_UNVERIFIED_AR } from '../_lib/facility';
import { doctorName } from '../_lib/names';
import { phoneDisplay } from '../_lib/clinic';
import { PASSWORD_RULE_AR, typedPasswordProblem } from '../_lib/password';
import SiteHeader from '../_components/SiteHeader';

/**
 * «ملفي»: the patient's own account and record.
 *
 * The page is one of two things at a time. Before signing in it is a form: open an account, or sign in to one. After
 * signing in it is the record, and the record is honest about its own state — an account whose number no clinic has
 * confirmed yet shows why, and shows nothing else. Booking without an account stays exactly as it was; nothing here is
 * on the booking path.
 *
 * The wording is the owner's product voice: formal Arabic, and it says plainly what the file is and what it is not.
 */
const api = apiClient();

type Visit = {
  publicReference: string;
  patientName: string;
  status: string;
  mode: string;
  at: string;
  createdAt: string;
  facilityId: string;
  facilityName: string;
  clinicName: string;
  serviceName: string;
  doctorName: string | null;
  price: number | null;
  priceUnverified: boolean;
  currency: string;
  note: { body: string; updatedAt: string } | null;
};
type RecordData = {
  verified: boolean;
  verifiedAt: string | null;
  verifiedClinic: { branchName: string; facilityName: string } | null;
  /** True while the file is the issuing clinic's alone, because the account runs on that clinic's temporary password. */
  temporaryPassword?: boolean;
  temporaryIssuedBy?: { facilityName: string | null; branchName: string | null; issuedAt: string } | null;
  count: number;
  clinics: number;
  firstVisitAt: string | null;
  lastVisitAt: string | null;
  visits: Visit[];
};
type ResetNotice = { at: string; clinicName: string | null; facilityName: string | null };
type Me = {
  fullName: string;
  phone: string;
  verified: boolean;
  verifiedAt: string | null;
  verifiedClinic: { branchName: string; facilityName: string } | null;
  createdAt: string;
  /** True while the account runs on a temporary password a clinic handed over: choose your own before anything else. */
  passwordChangeRequired?: boolean;
  temporaryIssuedBy?: { facilityName: string | null; branchName: string | null; issuedAt: string } | null;
  /** Resets done to the account since the last sign-in: which clinic, and when. Shown once. */
  passwordResets?: ResetNotice[];
};

const STATUS_AR: Record<string, string> = {
  PENDING: 'طلب لسه بيتأكد',
  CONFIRMED: 'مؤكد',
  CHECKED_IN: 'وصل',
  COMPLETED: 'خلصت',
  CANCELLED: 'ملغي',
  NO_SHOW: 'ماحضرش',
  EXPIRED: 'انتهت مدة الطلب',
  REJECTED: 'مرفوض',
};
const statusTone = (status: string) =>
  ['CONFIRMED', 'CHECKED_IN', 'COMPLETED'].includes(status)
    ? 'is-confirmed'
    : ['CANCELLED', 'NO_SHOW', 'EXPIRED', 'REJECTED'].includes(status)
      ? 'is-cancelled'
      : 'is-pending';

const money = (visit: Visit) =>
  visit.price === null ? (visit.priceUnverified ? PRICE_UNVERIFIED_AR : '') : formatPrice(visit.price, visit.currency);

export default function MyRecordPage() {
  const [checking, setChecking] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [consent, setConsent] = useState<{ version: string; text: string } | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [record, setRecord] = useState<RecordData | null>(null);
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const loadRecord = useCallback(async () => {
    const r = await api('/patient/record');
    if (r.ok) setRecord(r.data as RecordData);
  }, []);

  // One read decides what the page is: the feature's own switch, then the session that is already in the browser.
  useEffect(() => {
    void (async () => {
      const status = await api('/patient/status');
      const open = status.ok && (status.data as { enabled?: boolean }).enabled === true;
      setEnabled(open);
      if (open && status.ok) {
        const data = status.data as { consentVersion?: string; consentTextAr?: string };
        setConsent({ version: data.consentVersion ?? '', text: data.consentTextAr ?? '' });
      }
      if (open) {
        const who = await api('/patient/me');
        if (who.ok) {
          // The session is already in the browser, so the CSRF token the writes need comes from the health read, the
          // same way the staff and admin panels get theirs after a reload.
          const health = await api('/health');
          if (health.ok) setCsrfToken((health.data as { csrfToken?: string | null }).csrfToken ?? '');
          setMe(who.data as Me);
          await loadRecord();
        }
      }
      setChecking(false);
    })();
  }, [loadRecord]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setMsg('');
    const digits = normalizeDigits(phone).replace(/[\s()-]/g, '');
    if (mode === 'register') {
      const problem = typedPasswordProblem(password);
      if (problem) {
        setMsg(problem);
        return;
      }
      if (!agreed) {
        setMsg('لازم توافق على الإقرار قبل ما تعمل الحساب.');
        return;
      }
    }
    setBusy(true);
    const path = mode === 'register' ? '/patient/register' : '/patient/login';
    const body =
      mode === 'register' ? { fullName: fullName.trim(), phone: digits, password, consentAccepted: agreed } : { phone: digits, password };
    const r = await api(path, 'POST', body);
    setBusy(false);
    if (!r.ok) {
      const data = r.data as { message?: string; messageAr?: string };
      setMsg(data?.messageAr ?? (r.status === 401 ? 'الرقم أو كلمة المرور مش مظبوطين.' : 'حصلت مشكلة. جرّب تاني.'));
      return;
    }
    const data = r.data as { csrfToken?: string };
    if (data.csrfToken) setCsrfToken(data.csrfToken);
    setPassword('');
    const who = await api('/patient/me');
    if (who.ok) {
      setMe(who.data as Me);
      await loadRecord();
    }
  }

  /** A temporary password from the clinic becomes the patient's own before the record opens. */
  async function changePassword(event: FormEvent) {
    event.preventDefault();
    setMsg('');
    const problem = typedPasswordProblem(newPassword);
    if (problem) {
      setMsg(problem);
      return;
    }
    if (newPassword !== confirmPassword) {
      setMsg('تأكيد كلمة المرور مش مطابق.');
      return;
    }
    setBusy(true);
    const r = await api('/auth/change-password', 'POST', { currentPassword, newPassword });
    setBusy(false);
    if (!r.ok) {
      const data = r.data as { messageAr?: string; message?: string };
      setMsg(data?.messageAr ?? 'مقدرناش نغيّر كلمة المرور. اتأكد من الكلمة المؤقتة.');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    const who = await api('/patient/me');
    if (who.ok) setMe(who.data as Me);
    setMsg('اتغيرت كلمة المرور.');
    await loadRecord();
  }

  async function signOut() {
    await api('/auth/logout', 'POST');
    setMe(null);
    setRecord(null);
    setMsg('');
  }

  async function deleteAccount() {
    if (!window.confirm('تمسح حسابك؟ هتخرج ومش هتقدر تدخل تاني، وزياراتك بتفضل في العيادات زي ما هي.')) return;
    const r = await api('/patient/account', 'DELETE');
    if (r.ok) {
      setMe(null);
      setRecord(null);
      setMsg('اتمسح حسابك.');
      return;
    }
    setMsg('مقدرناش نمسح الحساب دلوقتي. جرّب تاني.');
  }

  if (checking)
    return (
      <main className="shell">
        <SiteHeader nav="none" />
        <p className="manage-message">جاري التحميل...</p>
      </main>
    );

  if (!enabled) {
    return (
      <main className="shell">
        <SiteHeader nav="none" />
        <section className="results-head page-head">
          <h1>ملفي</h1>
        </section>
        <div className="empty-state">
          <h2>حساب المريض مش متاح دلوقتي</h2>
          <p>الحجز من غير حساب شغال عادي زي ما هو. جرّب تاني بعدين.</p>
          <p>
            <a className="chip" href="/">
              ارجع للرئيسية
            </a>
          </p>
        </div>
      </main>
    );
  }

  if (!me) {
    return (
      <main className="shell">
        <SiteHeader nav="none" />
        <section className="results-head page-head">
          <h1>ملفي</h1>
        </section>
        <p className="manage-message">
          حساب اختياري: لو عملته، بتشوف كل زياراتك في كل العيادات في ملف واحد. الحجز من غير حساب فاضل زي ما هو. ملفك ما بيتفتحش غير لما
          عيادة تأكد رقمك وأنت قدامها.
        </p>
        <div className="chips" role="group" aria-label="طريقة الدخول">
          <button
            type="button"
            className={`chip${mode === 'register' ? ' on' : ''}`}
            aria-pressed={mode === 'register'}
            onClick={() => {
              setMode('register');
              setMsg('');
            }}
          >
            حساب جديد
          </button>
          <button
            type="button"
            className={`chip${mode === 'login' ? ' on' : ''}`}
            aria-pressed={mode === 'login'}
            onClick={() => {
              setMode('login');
              setMsg('');
            }}
          >
            عندي حساب
          </button>
        </div>
        <form onSubmit={submit} className="manage-message">
          {mode === 'register' && (
            <>
              <input
                className="field-inline"
                aria-label="الاسم"
                placeholder="اسمك زي ما هو في الحجز"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
              />
              <br />
            </>
          )}
          <input
            className="field-inline"
            aria-label="رقم الموبايل"
            placeholder="رقم الموبايل اللي بتحجز بيه"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
          />
          <br />
          <input
            className="field-inline"
            aria-label="كلمة المرور"
            type="password"
            placeholder={mode === 'register' ? `كلمة المرور (${PASSWORD_RULE_AR})` : 'كلمة المرور'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
          />
          <br />
          {mode === 'register' && consent && (
            <label className="consent-line">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> <span>{consent.text}</span>
            </label>
          )}
          <button type="submit" disabled={busy}>
            {busy ? 'لحظة...' : mode === 'register' ? 'اعمل الحساب' : 'دخول'}
          </button>
          {msg && <p role="status">{msg}</p>}
        </form>
        <p className="manage-message">
          نسيت كلمة المرور؟ مفيش رسايل بتوصل مننا على الموبايل، فمفيش استرجاع أوتوماتيك. روح لأي عيادة زورتها، وهناك يدوك كلمة مرور مؤقتة
          تغيّرها بنفسك.
        </p>
      </main>
    );
  }

  /** The same form in the two places it belongs: before the record loads, and above the scoped record once it does. */
  const passwordForm = (
    <form onSubmit={changePassword}>
      <input
        className="field-inline"
        aria-label="كلمة المرور المؤقتة"
        type="password"
        placeholder="كلمة المرور المؤقتة اللي خدتها من العيادة"
        value={currentPassword}
        onChange={(e) => setCurrentPassword(e.target.value)}
        autoComplete="current-password"
      />
      <br />
      <input
        className="field-inline"
        aria-label="كلمة المرور الجديدة"
        type="password"
        placeholder={`كلمة المرور الجديدة (${PASSWORD_RULE_AR})`}
        value={newPassword}
        onChange={(e) => setNewPassword(e.target.value)}
        autoComplete="new-password"
      />
      <br />
      <input
        className="field-inline"
        aria-label="تأكيد كلمة المرور"
        type="password"
        placeholder="تأكيد كلمة المرور الجديدة"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        autoComplete="new-password"
      />
      <br />
      <button type="submit" disabled={busy}>
        {busy ? 'لحظة...' : 'احفظ كلمة المرور'}
      </button>
      {msg && <p role="status">{msg}</p>}
    </form>
  );

  if (me.passwordChangeRequired && !record) {
    return (
      <main className="shell">
        <SiteHeader nav="none" />
        <section className="results-head page-head">
          <h1>اختار كلمة مرور</h1>
        </section>
        <p className="manage-message">العيادة ادتك كلمة مرور مؤقتة. اختار واحدة بتاعتك دلوقتي، وبعدها هتشوف ملفك.</p>
        <div className="manage-message">{passwordForm}</div>
      </main>
    );
  }

  const visits = record?.visits ?? [];
  const byFacility = visits.reduce<Record<string, Visit[]>>((groups, visit) => {
    const key = `${visit.facilityName}|${visit.clinicName}`;
    (groups[key] ??= []).push(visit);
    return groups;
  }, {});
  const resets = me.passwordResets ?? [];
  const issuingClinic = me.temporaryIssuedBy?.facilityName ?? record?.temporaryIssuedBy?.facilityName ?? null;

  return (
    <main className="shell">
      <SiteHeader nav="none" />
      <section className="results-head page-head">
        <h1>ملفي</h1>
        <p>
          {me.fullName} · <span dir="ltr">{phoneDisplay(me.phone)}</span>
        </p>
      </section>
      {msg && (
        <p className="manage-message" role="status">
          {msg}
        </p>
      )}

      {resets.length > 0 && (
        <section className="manage-message" aria-label="آخر تغييرات كلمة المرور">
          <h2>حصل إيه على كلمة مرورك</h2>
          <ul>
            {resets.map((reset) => (
              <li key={reset.at}>
                كلمة مرور مؤقتة من {reset.facilityName ?? 'إدارة «ميعاد»'} في {arabicDateTime(reset.at)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {me.passwordChangeRequired && (
        <section className="manage-message" aria-label="كلمة مرور مؤقتة">
          <h2>اختار كلمة مرور بتاعتك</h2>
          <p>
            {issuingClinic
              ? `كلمة المرور اللي معاك مؤقتة، وهي من ${issuingClinic}. اللي هناك شافوا الكلمة دي، فهي بتفتح زيارات المكان ده بس.`
              : 'كلمة المرور اللي معاك مؤقتة، وحد تاني شافها.'}{' '}
            اختار واحدة بتاعتك، وبعدها ملفك كله — كل الأماكن — يتفتح.
          </p>
          {passwordForm}
        </section>
      )}

      {!record?.verified ? (
        <div className="empty-state">
          <h2>ملفك لسه فاضي</h2>
          <p>
            رقمك لسه ما اتأكدش. أول ما تزور عيادة، قول للاستقبال إن عندك حساب في «ميعاد»، وهو بيأكد رقمك وهو شايفه قدامه — وبعد كده كل
            زياراتك هتظهر هنا.
          </p>
          <p>قبل كده مفيش حاجة بتظهر، ولا حتى ليك، لأن الملف ما بيتفتحش غير برقم متأكد.</p>
        </div>
      ) : (
        <>
          <p className="manage-message">
            {arabicDigits(record.count)} زيارة في {arabicDigits(record.clinics)} {record.clinics === 1 ? 'مكان' : 'أماكن'}
            {record.lastVisitAt ? ` · آخر زيارة ${arabicDate(record.lastVisitAt)}` : ''}
            {record.verifiedClinic ? ` · الرقم متأكد من ${record.verifiedClinic.facilityName}` : ''}
          </p>
          {record.temporaryPassword && (
            <p className="manage-message">
              الملف ده بيعرض زيارات {record.temporaryIssuedBy?.facilityName ?? 'المكان اللي ادتك كلمة المرور'} بس، لأن كلمة المرور اللي معاك
              مؤقتة ومن هناك. باقي زياراتك في الأماكن التانية بتظهر أول ما تحط كلمة مرور بتاعتك.
            </p>
          )}
          {visits.length === 0 && (
            <div className="empty-state">
              <h2>مفيش زيارات على الرقم ده</h2>
              <p>أول ما تحجز وتزور، الزيارة هتظهر هنا لوحدها.</p>
            </div>
          )}
          {Object.entries(byFacility).map(([key, list]) => {
            const [facilityName, clinicName] = key.split('|');
            return (
              <section key={key}>
                <h2>
                  {facilityName}
                  {clinicName && clinicName !== facilityName ? ` · ${clinicName}` : ''}
                </h2>
                <div className="results-list">
                  {list.map((visit) => (
                    <article className="result-card" key={`${visit.publicReference}-${visit.at}`}>
                      <div className="today-head">
                        <h3>
                          {visit.serviceName}
                          {visit.doctorName ? ` · د. ${doctorName(visit.doctorName)}` : ''}
                        </h3>
                        <span className={`result-type ${statusTone(visit.status)}`}>{STATUS_AR[visit.status] ?? visit.status}</span>
                      </div>
                      <p>{arabicDateTime(visit.at)}</p>
                      {visit.patientName && visit.patientName !== me.fullName && <p>الزيارة باسم: {visit.patientName}</p>}
                      <p className="result-meta">
                        {money(visit) && <span>{money(visit)}</span>}
                        <span className="ltr-inline" dir="ltr">
                          {visit.publicReference}
                        </span>
                      </p>
                      {visit.note && (
                        <div className="manage-message">
                          <strong>ملاحظة الدكتور</strong>
                          <br />
                          {visit.note.body}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
          <p className="manage-message">
            الملف بيعرض الزيارات اللي اتعملت بالرقم ده في كل العيادات. كل عيادة بتشوف زياراتها هي بس، ومحدش في عيادة بيشوف ملاحظات عيادة
            تانية.
          </p>
        </>
      )}

      <div className="chips" role="group" aria-label="إدارة الحساب">
        <button type="button" className="chip" onClick={() => void signOut()}>
          خروج
        </button>
        <button type="button" className="chip" onClick={() => void deleteAccount()}>
          امسح حسابي
        </button>
      </div>
    </main>
  );
}
