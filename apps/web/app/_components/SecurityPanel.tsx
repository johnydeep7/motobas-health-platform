'use client';

import { useCallback, useRef, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';
import type { PanelCall } from '../_lib/use-panel-read';
import QRCode from 'qrcode';

type Counts = Partial<Record<string, number>>;
type Alert = { code: string; severity: 'INFO' | 'WARNING' | 'ERROR'; title: string; detail: string };
type Status = {
  generatedAt: string;
  windowMinutes: number;
  thresholds: Counts;
  counts: Counts;
  last24h: Counts;
  topRoutes: Array<{ route: string; count: number }>;
  tripped: Alert[];
  totp: { enabled: boolean; enabledAt: string | null; pending: boolean; recoveryCodesLeft: number };
  retention: RetentionNotice;
};

/**
 * «حذف مجدول»: the retention job's notice, as the API reads it back from the audit log.
 *
 * `pending` is the whole question: a notice with no newer deletion is a deletion still coming, and the panel says so on
 * the tab the owner opens when he is worried about data, not only on the phone in his pocket.
 */
type RetentionNotice =
  | { pending: false; lastDeletedAt: string | null }
  | {
      pending: true;
      noticedAt: string;
      deletesAt: string;
      daysLeft: number;
      counts: { bookings: number; messages: number; accounts: number };
    };
type PendingNotice = Extract<RetentionNotice, { pending: true }>;
type Call = PanelCall;

const KIND_AR: Record<string, string> = {
  LOGIN_FAILED: 'محاولات دخول فاشلة',
  ADMIN_LOGIN_FAILED: 'محاولات دخول فاشلة على حساب الإدارة',
  LOGIN_LOCKED: 'حسابات اتقفلت مؤقتاً',
  ADMIN_TOTP_FAILED: 'أكواد تحقق غلط',
  RATE_LIMITED: 'طلبات اترفضت بحد السرعة',
};
const n = (v: number | undefined) => (v ?? 0).toLocaleString('ar-EG');
const clock = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });

const ar = (v: number) => v.toLocaleString('ar-EG');
/** «يوم»، «يومين»، «٧ أيام»، «١٢ يوم»: the word agrees with the number, not with a template. */
const daysWord = (d: number) => (d === 1 ? 'يوم' : d === 2 ? 'يومين' : d >= 3 && d <= 10 ? `${ar(d)} أيام` : `${ar(d)} يوم`);
const countWord = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${ar(n)} ${few}` : `${ar(n)} ${many}`;

/** «١٢ حجز، ٣ رسائل، حساب واحد» — the line the owner reads, in the words a person would use. */
const retentionLine = (counts: PendingNotice['counts']) =>
  [
    counts.bookings === 0 ? 'مفيش حجوزات' : countWord(counts.bookings, 'حجز واحد', 'حجزين', 'حجوزات', 'حجز'),
    counts.messages === 0 ? 'مفيش رسائل' : countWord(counts.messages, 'رسالة واحدة', 'رسالتين', 'رسائل', 'رسالة'),
    counts.accounts === 0 ? 'مفيش حسابات' : countWord(counts.accounts, 'حساب واحد', 'حسابين', 'حسابات', 'حساب'),
  ].join('، ');

/** The deletion the retention job has announced and not yet done: what, how many, and when. */
function RetentionBanner({ notice }: { notice: PendingNotice }) {
  return (
    <div className="alert-box" role="status" data-retention-notice>
      <p className="alert-title">حذف مجدول بعد {daysWord(notice.daysLeft)}</p>
      <p className="alert-line">{retentionLine(notice.counts)}.</p>
      <p className="report-note">
        الإشعار اتكتب في {clock.format(new Date(notice.noticedAt))}، والحذف في {clock.format(new Date(notice.deletesAt))}. التفاصيل في{' '}
        <a href="#audit">سجل الإدارة</a>.
      </p>
    </div>
  );
}

/** The QR as an SVG data URL: no canvas, so the same code renders in the browser and in a test. */
async function qrDataUrl(text: string): Promise<string> {
  const svg = await QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Two things the owner of the platform needs in one place: whether anybody is currently hammering the site (failed
 * logins and refused requests, counted by the API), and the second factor on the account that opens every clinic's
 * data.
 *
 * Enrolment is deliberately a one-time action: the page shows the QR and the code field, and nothing is enforced
 * until a code from the app has been accepted. Sign-in keeps working with the password alone until then.
 */
export default function SecurityPanel({ call }: { call: Call }) {
  // Held in a ref so a caller that builds the function inline does not restart the load on every render.
  const callRef = useRef(call);
  callRef.current = call;
  const [status, setStatus] = useState<Status | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Enrolment state.
  const [enrol, setEnrol] = useState<{ otpauthUri: string; manualEntry: string; qr: string } | null>(null);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [manageCode, setManageCode] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    const r = await callRef.current('/security/status', 'GET', undefined, signal);
    if (signal?.aborted) return;
    if (r.ok) setStatus(r.data as Status);
    else setMsg({ ok: false, text: 'مقدرناش نحمّل حالة الأمان.' });
  }, []);

  useCancelledRead(load);

  async function startEnrolment() {
    setMsg(null);
    setBusy(true);
    const r = await call('/security/totp/start', 'POST', {});
    setBusy(false);
    if (!r.ok) {
      setMsg({ ok: false, text: 'مقدرناش نبدأ التفعيل. جرّب تاني.' });
      return;
    }
    const data = r.data as { otpauthUri: string; manualEntry: string };
    try {
      setEnrol({ ...data, qr: await qrDataUrl(data.otpauthUri) });
    } catch {
      setEnrol({ ...data, qr: '' });
    }
  }

  async function confirmEnrolment() {
    setMsg(null);
    if (!/^\d{6}$/.test(code.replace(/\s/g, ''))) {
      setMsg({ ok: false, text: 'اكتب الكود المكوّن من 6 أرقام اللي ظهر في التطبيق.' });
      return;
    }
    setBusy(true);
    const r = await call('/security/totp/confirm', 'POST', { code: code.trim() });
    setBusy(false);
    if (!r.ok) {
      setMsg({ ok: false, text: 'الكود مش مظبوط. اتأكد إن ساعة الموبايل مضبوطة وجرّب الكود الجديد.' });
      return;
    }
    setRecoveryCodes((r.data as { recoveryCodes: string[] }).recoveryCodes);
    setEnrol(null);
    setCode('');
    setMsg({ ok: true, text: 'التحقق بخطوتين اتفعّل. احفظ أكواد الاسترجاع اللي تحت قبل ما تقفل الصفحة.' });
    void load();
  }

  async function disable() {
    setMsg(null);
    setBusy(true);
    const r = await call('/security/totp/disable', 'POST', { code: manageCode.trim() });
    setBusy(false);
    if (!r.ok) {
      setMsg({ ok: false, text: 'الكود مش مظبوط، فماتغيرش حاجة.' });
      return;
    }
    setManageCode('');
    setRecoveryCodes(null);
    setMsg({ ok: true, text: 'التحقق بخطوتين اتوقف. الدخول رجع بكلمة المرور لوحده.' });
    void load();
  }

  async function regenerate() {
    setMsg(null);
    setBusy(true);
    const r = await call('/security/recovery-codes', 'POST', { code: manageCode.trim() });
    setBusy(false);
    if (!r.ok) {
      setMsg({ ok: false, text: 'الكود مش مظبوط، فالأكواد القديمة زي ما هي.' });
      return;
    }
    setRecoveryCodes((r.data as { recoveryCodes: string[] }).recoveryCodes);
    setManageCode('');
    setMsg({ ok: true, text: 'أكواد استرجاع جديدة. الأكواد القديمة مابقتش تشتغل.' });
    void load();
  }

  const noteBox = (v: { ok: boolean; text: string } | null) =>
    v ? (
      <p role="alert" className={`verify-line ${v.ok ? 'is-ok' : 'is-bad'}`}>
        {v.text}
      </p>
    ) : null;

  const codeList = recoveryCodes ? (
    <div className="code-box">
      <p className="code-box-title">أكواد الاسترجاع (كل كود بيشتغل مرة واحدة)</p>
      <p className="code-box-hint">اطبعها أو صوّرها أو احفظها في مكان آمن. لو ضاع الموبايل، واحد من الأكواد دي هو اللي يدخلك.</p>
      <ol dir="ltr" className="code-list">
        {recoveryCodes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ol>
    </div>
  ) : null;

  return (
    <>
      <h2>حالة الأمان والتنبيهات</h2>
      {/* A status that could not be read used to leave the page on «جاري التحميل...» for ever: the only place the
      message was drawn sat inside blocks that need the status it failed to load. The failure says itself here, with
      a way to ask again. */}
      {!status && !msg && (
        <p className="manage-message" role="status">
          جاري التحميل...
        </p>
      )}
      {!status && msg && !msg.ok && (
        <>
          <p role="alert" className="verify-line is-bad">
            {msg.text}
          </p>
          <button
            type="button"
            className="admin-submit"
            disabled={busy}
            onClick={() => {
              setMsg(null);
              void load();
            }}
          >
            جرّب تاني
          </button>
        </>
      )}
      {status && (
        <>
          {status.retention?.pending && <RetentionBanner notice={status.retention} />}
          {status.tripped.length > 0 ? (
            <div role="alert" className="alert-box">
              <p className="alert-title">فيه تنبيه أمني شغال دلوقتي</p>
              {status.tripped.map((a) => (
                <p key={a.code} className="alert-line">
                  <strong>{a.title}:</strong> {a.detail}
                </p>
              ))}
              <p className="report-note">
                العدّاد بيتصفّر لوحده أول ما الأرقام تنزل تحت الحد. التنبيه نفسه بيوصلك كمان على إيميل جيت هب لما فحص الأمان الدوري يفشل.
              </p>
            </div>
          ) : (
            <p className="report-line">مفيش تنبيه دلوقتي. الأرقام تحت في آخر {n(status.windowMinutes)} دقيقة.</p>
          )}
          <p className="table-hint">اسحب لعرض باقي الأعمدة</p>
          <div className="table-scroll">
            <table className="report-table">
              <thead>
                <tr>
                  <th className="cell-start">النوع</th>
                  <th>آخر {n(status.windowMinutes)} دقيقة</th>
                  <th>آخر 24 ساعة</th>
                  <th>حد التنبيه</th>
                </tr>
              </thead>
              <tbody>
                {Object.keys(KIND_AR).map((kind) => (
                  <tr key={kind}>
                    <td>{KIND_AR[kind]}</td>
                    <td className={`cell-center${(status.counts[kind] ?? 0) >= (status.thresholds[kind] ?? Infinity) ? ' over' : ''}`}>
                      {n(status.counts[kind])}
                    </td>
                    <td className="cell-center">{n(status.last24h[kind])}</td>
                    <td className="cell-center">{status.thresholds[kind] ? n(status.thresholds[kind]) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {status.topRoutes.length > 0 && (
            <p className="report-line">
              أكتر مسارات اترفضت في آخر 24 ساعة: {status.topRoutes.map((r) => `${r.route} (${n(r.count)})`).join(' · ')}
            </p>
          )}
          <p className="report-note">
            آخر تحديث: {clock.format(new Date(status.generatedAt))}. الأرقام دي بتتحسب من سجل داخلي بيحفظ عدد المحاولات، مش عناوين الزوار.
          </p>
        </>
      )}

      <h2>التحقق بخطوتين على حساب الإدارة</h2>
      {status && !status.totp.enabled && !enrol && (
        <>
          <p>
            حساب الإدارة بيفتح بيانات كل العيادات، فكلمة مرور لوحده مخاطرة. التفعيل بيخلي أي دخول يحتاج كود من تطبيق المصادقة على موبايلك
            (Google Authenticator أو أي تطبيق مشابه)، وكمان 10 أكواد استرجاع لو الموبايل ضاع.
          </p>
          <p>
            <strong>الدخول شغال بكلمة المرور زي ما هو لحد ما تخلّص التفعيل بنفسك.</strong> مفيش حاجة هتتقفل عليك في النص.
          </p>
          {noteBox(msg)}
          <button type="button" className="admin-submit" disabled={busy} onClick={() => void startEnrolment()}>
            {busy ? 'لحظة...' : 'ابدأ التفعيل'}
          </button>
        </>
      )}

      {enrol && (
        <>
          <p>١. افتح تطبيق المصادقة على موبايلك واختار «إضافة حساب» ثم «امسح كود (QR)».</p>
          {enrol.qr ? (
            <img src={enrol.qr} alt="كود (QR) لتفعيل التحقق بخطوتين" width={200} height={200} className="qr" />
          ) : (
            <p>مقدرناش رسم الكود هنا. استخدم الكود المكتوب تحت بدل منه.</p>
          )}
          <p>أو اكتب المفتاح يدوياً (الحساب: Motobas، النوع: وقت):</p>
          <p dir="ltr" className="mono">
            {enrol.manualEntry}
          </p>
          <p>٢. اكتب الكود اللي ظهر في التطبيق (6 أرقام) وأكّد:</p>
          <div className="inline-actions">
            <input
              aria-label="كود التحقق"
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="field-inline"
            />
            <button type="button" className="admin-submit" disabled={busy} onClick={() => void confirmEnrolment()}>
              {busy ? 'لحظة...' : 'تأكيد وتفعيل'}
            </button>
            <button
              type="button"
              onClick={() => {
                setEnrol(null);
                setCode('');
                setMsg(null);
              }}
            >
              إلغاء
            </button>
          </div>
          {noteBox(msg)}
        </>
      )}

      {codeList}

      {status && status.totp.enabled && (
        <>
          <p>
            التحقق بخطوتين شغال{status.totp.enabledAt ? ` من ${clock.format(new Date(status.totp.enabledAt))}` : ''}. فاضل{' '}
            {n(status.totp.recoveryCodesLeft)} كود استرجاع ما استخدموش.
          </p>
          {noteBox(msg)}
          <label htmlFor="sec-code">كود من التطبيق (أو كود استرجاع) لتأكيد أي تغيير</label>
          <input
            id="sec-code"
            dir="ltr"
            autoComplete="one-time-code"
            value={manageCode}
            onChange={(e) => setManageCode(e.target.value)}
            className="field-block"
          />
          <div className="inline-actions">
            <button type="button" disabled={busy || !manageCode} onClick={() => void regenerate()}>
              أكواد استرجاع جديدة
            </button>
            <button type="button" className="danger-button" disabled={busy || !manageCode} onClick={() => void disable()}>
              إيقاف التحقق بخطوتين
            </button>
          </div>
        </>
      )}

      {status && status.totp.enabled && recoveryCodes && (
        <p className="report-note">الأكواد الجديدة فوق بتشتغل من دلوقتي، والقديمة مابقتش تشتغل.</p>
      )}
      <p className="report-note">
        لو ضاع الموبايل وأكواد الاسترجاع، الإدارة بتقدر تشيل التحقق بخطوتين من قاعدة البيانات على السيرفر بعد التأكد منك. التفاصيل في ملف
        التشغيل (docs/OPERATIONS.md).
      </p>
    </>
  );
}
