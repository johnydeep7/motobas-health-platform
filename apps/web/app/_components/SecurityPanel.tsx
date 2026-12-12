'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
};
type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status?: number; data: unknown }>;

const KIND_AR: Record<string, string> = {
  LOGIN_FAILED: 'محاولات دخول فاشلة',
  ADMIN_LOGIN_FAILED: 'محاولات دخول فاشلة على حساب الإدارة',
  LOGIN_LOCKED: 'حسابات اتقفلت مؤقتاً',
  ADMIN_TOTP_FAILED: 'أكواد تحقق غلط',
  RATE_LIMITED: 'طلبات اترفضت بحد السرعة',
};
const n = (v: number | undefined) => (v ?? 0).toLocaleString('ar-EG');
const clock = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });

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

  const load = useCallback(async () => {
    const r = await callRef.current('/security/status');
    if (r.ok) setStatus(r.data as Status);
    else setMsg({ ok: false, text: 'مقدرناش نحمّل حالة الأمان.' });
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function startEnrolment() {
    setMsg(null); setBusy(true);
    const r = await call('/security/totp/start', 'POST', {});
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: 'مقدرناش نبدأ التفعيل. جرّب تاني.' }); return; }
    const data = r.data as { otpauthUri: string; manualEntry: string };
    try {
      setEnrol({ ...data, qr: await qrDataUrl(data.otpauthUri) });
    } catch {
      setEnrol({ ...data, qr: '' });
    }
  }

  async function confirmEnrolment() {
    setMsg(null);
    if (!/^\d{6}$/.test(code.replace(/\s/g, ''))) { setMsg({ ok: false, text: 'اكتب الكود المكوّن من 6 أرقام اللي ظهر في التطبيق.' }); return; }
    setBusy(true);
    const r = await call('/security/totp/confirm', 'POST', { code: code.trim() });
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: 'الكود مش مظبوط. اتأكد إن ساعة الموبايل مضبوطة وجرّب الكود الجديد.' }); return; }
    setRecoveryCodes((r.data as { recoveryCodes: string[] }).recoveryCodes);
    setEnrol(null); setCode('');
    setMsg({ ok: true, text: 'التحقق بخطوتين اتفعّل. احفظ أكواد الاسترجاع اللي تحت قبل ما تقفل الصفحة.' });
    void load();
  }

  async function disable() {
    setMsg(null); setBusy(true);
    const r = await call('/security/totp/disable', 'POST', { code: manageCode.trim() });
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: 'الكود مش مظبوط، فماتغيرش حاجة.' }); return; }
    setManageCode(''); setRecoveryCodes(null);
    setMsg({ ok: true, text: 'التحقق بخطوتين اتوقف. الدخول رجع بكلمة المرور لوحده.' });
    void load();
  }

  async function regenerate() {
    setMsg(null); setBusy(true);
    const r = await call('/security/recovery-codes', 'POST', { code: manageCode.trim() });
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: 'الكود مش مظبوط، فالأكواد القديمة زي ما هي.' }); return; }
    setRecoveryCodes((r.data as { recoveryCodes: string[] }).recoveryCodes);
    setManageCode('');
    setMsg({ ok: true, text: 'أكواد استرجاع جديدة. الأكواد القديمة مابقتش تشتغل.' });
    void load();
  }

  const noteBox = (v: { ok: boolean; text: string } | null) => v
    ? <p role="alert" style={{ margin: '8px 0', padding: '10px 12px', borderRadius: 10, background: v.ok ? '#e4f6ec' : '#fde8e8', color: v.ok ? '#0d6b3c' : '#a11', fontWeight: 600 }}>{v.text}</p>
    : null;

  const codeList = recoveryCodes ? <div style={{ background: '#f6f9fa', border: '1px solid #cfdde3', borderRadius: 10, padding: 12, margin: '10px 0' }}>
    <p style={{ margin: '0 0 8px', fontWeight: 700 }}>أكواد الاسترجاع (كل كود بيشتغل مرة واحدة)</p>
    <p style={{ margin: '0 0 8px', fontSize: 14 }}>اطبعها أو صوّرها أو احفظها في مكان آمن. لو ضاع الموبايل، واحد من الأكواد دي هو اللي يدخلك.</p>
    <ol dir="ltr" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 6, fontFamily: 'monospace', fontSize: 15, margin: 0, paddingInlineStart: 20 }}>
      {recoveryCodes.map((c) => <li key={c}>{c}</li>)}
    </ol>
  </div> : null;

  return <>
    <h2>حالة الأمان والتنبيهات</h2>
    {!status && <p className="manage-message" role="status">جاري التحميل...</p>}
    {status && <>
      {status.tripped.length > 0
        ? <div role="alert" style={{ border: '1px solid #d33', background: '#fdeaea', borderRadius: 12, padding: 12, margin: '10px 0' }}>
          <p style={{ margin: '0 0 8px', fontWeight: 700, color: '#a11' }}>فيه تنبيه أمني شغال دلوقتي</p>
          {status.tripped.map((a) => <p key={a.code} style={{ margin: '4px 0' }}><strong>{a.title}:</strong> {a.detail}</p>)}
          <p style={{ margin: '8px 0 0', fontSize: 13 }}>العدّاد بيتصفّر لوحده أول ما الأرقام تنزل تحت الحد. التنبيه نفسه بيوصلك كمان على إيميل جيت هب لما فحص الأمان الدوري يفشل.</p>
        </div>
        : <p style={{ margin: '6px 0' }}>مفيش تنبيه دلوقتي. الأرقام تحت في آخر {n(status.windowMinutes)} دقيقة.</p>}
      <table style={{ width: '100%', borderCollapse: 'collapse', margin: '8px 0' }}>
        <thead><tr><th style={{ textAlign: 'start' }}>النوع</th><th>آخر {n(status.windowMinutes)} دقيقة</th><th>آخر 24 ساعة</th><th>حد التنبيه</th></tr></thead>
        <tbody>{Object.keys(KIND_AR).map((kind) => <tr key={kind}>
          <td>{KIND_AR[kind]}</td>
          <td style={{ textAlign: 'center', fontWeight: (status.counts[kind] ?? 0) >= (status.thresholds[kind] ?? Infinity) ? 700 : 400, color: (status.counts[kind] ?? 0) >= (status.thresholds[kind] ?? Infinity) ? '#a11' : undefined }}>{n(status.counts[kind])}</td>
          <td style={{ textAlign: 'center' }}>{n(status.last24h[kind])}</td>
          <td style={{ textAlign: 'center' }}>{status.thresholds[kind] ? n(status.thresholds[kind]) : '—'}</td>
        </tr>)}</tbody>
      </table>
      {status.topRoutes.length > 0 && <p style={{ fontSize: 14 }}>أكتر مسارات اترفضت في آخر 24 ساعة: {status.topRoutes.map((r) => `${r.route} (${n(r.count)})`).join(' · ')}</p>}
      <p style={{ fontSize: 13, color: '#557' }}>آخر تحديث: {clock.format(new Date(status.generatedAt))}. الأرقام دي بتتحسب من سجل داخلي بيحفظ عدد المحاولات، مش عناوين الزوار.</p>
    </>}

    <h2>التحقق بخطوتين على حساب الإدارة</h2>
    {status && !status.totp.enabled && !enrol && <>
      <p>حساب الإدارة بيفتح بيانات كل العيادات، فكلمة مرور لوحده مخاطرة. التفعيل بيخلي أي دخول يحتاج كود من تطبيق المصادقة على موبايلك (Google Authenticator أو أي تطبيق مشابه)، وكمان 10 أكواد استرجاع لو الموبايل ضاع.</p>
      <p><strong>الدخول شغال بكلمة المرور زي ما هو لحد ما تخلّص التفعيل بنفسك.</strong> مفيش حاجة هتتقفل عليك في النص.</p>
      {noteBox(msg)}
      <button type="button" className="admin-submit" disabled={busy} onClick={() => void startEnrolment()}>{busy ? 'لحظة...' : 'ابدأ التفعيل'}</button>
    </>}

    {enrol && <>
      <p>١. افتح تطبيق المصادقة على موبايلك واختار «إضافة حساب» ثم «امسح كود QR».</p>
      {enrol.qr ? <img src={enrol.qr} alt="كود QR لتفعيل التحقق بخطوتين" width={200} height={200} style={{ background: '#fff', padding: 8, borderRadius: 8 }} /> : <p>مقدرناش رسم الكود هنا. استخدم الكود المكتوب تحت بدل منه.</p>}
      <p>أو اكتب المفتاح يدوياً (الحساب: Motobas، النوع: وقت):</p>
      <p dir="ltr" style={{ fontFamily: 'monospace', fontSize: 16, letterSpacing: 1 }}>{enrol.manualEntry}</p>
      <p>٢. اكتب الكود اللي ظهر في التطبيق (6 أرقام) وأكّد:</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input aria-label="كود التحقق" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} style={{ padding: 10, fontSize: 18, width: 140, letterSpacing: 3 }} />
        <button type="button" className="admin-submit" disabled={busy} onClick={() => void confirmEnrolment()}>{busy ? 'لحظة...' : 'تأكيد وتفعيل'}</button>
        <button type="button" onClick={() => { setEnrol(null); setCode(''); setMsg(null); }}>إلغاء</button>
      </div>
      {noteBox(msg)}
    </>}

    {codeList}

    {status && status.totp.enabled && <>
      <p>التحقق بخطوتين شغال{status.totp.enabledAt ? ` من ${clock.format(new Date(status.totp.enabledAt))}` : ''}. فاضل {n(status.totp.recoveryCodesLeft)} كود استرجاع ما استخدموش.</p>
      {noteBox(msg)}
      <label htmlFor="sec-code">كود من التطبيق (أو كود استرجاع) لتأكيد أي تغيير</label>
      <input id="sec-code" dir="ltr" autoComplete="one-time-code" value={manageCode} onChange={(e) => setManageCode(e.target.value)} style={{ padding: 10, width: 200, display: 'block', margin: '6px 0 10px' }} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" disabled={busy || !manageCode} onClick={() => void regenerate()}>أكواد استرجاع جديدة</button>
        <button type="button" className="danger-button" disabled={busy || !manageCode} onClick={() => void disable()}>إيقاف التحقق بخطوتين</button>
      </div>
    </>}

    {status && status.totp.enabled && recoveryCodes && <p style={{ fontSize: 14 }}>الأكواد الجديدة فوق بتشتغل من دلوقتي، والقديمة مابقتش تشتغل.</p>}
    <p style={{ fontSize: 13, color: '#557' }}>لو ضاع الموبايل وأكواد الاسترجاع، الإدارة بتقدر تشيل التحقق بخطوتين من قاعدة البيانات على السيرفر بعد التأكد منك. التفاصيل في ملف التشغيل (docs/OPERATIONS.md).</p>
  </>;
}
