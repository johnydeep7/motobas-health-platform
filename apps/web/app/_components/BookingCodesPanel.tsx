'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * «كود واتساب للحجز»: the switch, the words the patient sends, how long the code lives, how many tries the desk gets,
 * which number receives it, and the codes still waiting for an answer — so the owner sees them here, without opening the
 * day screen.
 *
 * Nothing here sends a message and nothing here costs money. The patient's own WhatsApp sends the message, which is why
 * this is the one confirmation channel the platform can afford on a free plan — and why the panel, not the code, holds
 * every word of it.
 */
type Awaiting = {
  bookingId: string;
  reference: string;
  patientName: string;
  patientPhone: string;
  clinic: string;
  branch: string;
  service: string;
  when: string | null;
  expiresAt: string;
  expired: boolean;
  lockedOut: boolean;
  attemptsLeft: number;
  bookingStatus: string;
};
type Settings = {
  isOpen: boolean;
  messageTemplate: string;
  messageDefault?: string;
  messageIsDefault?: boolean;
  ttlMinutes: number;
  ttlIsDefault?: boolean;
  maxAttempts: number;
  attemptsIsDefault?: boolean;
  receivingPhone: string | null;
  placeholders?: { key: string; labelAr: string }[];
  limits?: { ttlMinutesMin?: number; ttlMinutesMax?: number; attemptsMin?: number; attemptsMax?: number; messageMax?: number };
  stats?: { last24h?: Record<string, number>; pendingNow?: number };
  awaiting?: Awaiting[];
};
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

const errOf = (data: unknown): string => {
  const body = data as { message?: unknown } | null;
  const message = body?.message;
  if (Array.isArray(message)) return String(message[0] ?? 'الحفظ فشل.');
  return typeof message === 'string' && message ? message : 'الحفظ فشل. جرّب تاني.';
};

/** The panel's clock, in the clinic's own timezone, so a waiting code reads as «١٠:٥٦ ص» and not as an ISO string. */
const whenAr = (iso: string | null, withDate = false): string => {
  if (!iso) return 'غير محدد';
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      timeZone: 'Africa/Cairo',
      ...(withDate ? { dateStyle: 'short' as const } : {}),
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
};

/** How long is left on a waiting code, in words the owner can act on — and in Arabic that counts properly. */
const leftAr = (row: Awaiting): string => {
  if (row.expired) return 'انتهى';
  if (row.lockedOut) return 'اتقفل بعد المحاولات';
  const minutes = Math.round((new Date(row.expiresAt).getTime() - Date.now()) / 60_000);
  if (minutes <= 0) return 'انتهى';
  if (minutes === 1) return 'دقيقة';
  if (minutes === 2) return 'دقيقتين';
  const digits = new Intl.NumberFormat('ar-EG').format(minutes);
  return minutes <= 10 ? `${digits} دقايق` : `${digits} دقيقة`;
};

export default function BookingCodesPanel({ call }: { call: Call }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [message, setMessage] = useState('');
  const [ttl, setTtl] = useState('');
  const [attempts, setAttempts] = useState('');
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const apply = useCallback((data: Settings) => {
    setSettings(data);
    setMessage(data.messageIsDefault ? '' : data.messageTemplate);
    setTtl(data.ttlIsDefault ? '' : String(data.ttlMinutes));
    setAttempts(data.attemptsIsDefault ? '' : String(data.maxAttempts));
    setPhone(data.receivingPhone ?? '');
  }, []);

  // The panel's read is started once per mount and follows the values it needs, not the identity of the `call` prop:
  // a parent that re-renders must not wipe the confirmation he just got or what he typed but has not saved.
  const callRef = useRef(call);
  callRef.current = call;
  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setErr('');
      const r = await callRef.current('/manage/booking-codes', 'GET', undefined, signal);
      if (signal?.aborted) return;
      setBusy(false);
      if (!r.ok) {
        setErr('مقدرتش أجيب إعدادات كود الواتساب. جرّب تحديث الصفحة.');
        return;
      }
      apply(r.data as Settings);
    },
    [apply],
  );

  // Read once when the section opens, and cancel it if the section closes before the answer comes.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function toggle() {
    if (!settings) return;
    const next = !settings.isOpen;
    if (
      next &&
      !window.confirm(
        'فتح الكود معناه إن كل حجز جديد من الموقع أو التطبيق هيتولد له كود، والعيادة لازم تأكده من شاشة اليوم. الحجوزات القديمة مش هتتأثر. تفتح؟',
      )
    )
      return;
    setMsg('');
    setErr('');
    const r = await call(`/manage/features/BOOKING_WHATSAPP_CODE`, 'PATCH', {
      enabled: next,
      reason: next ? 'فتح كود الواتساب' : 'قفل كود الواتساب',
    });
    if (!r.ok) {
      setErr(errOf(r.data));
      return;
    }
    setMsg(next ? 'المفتاح اتفتح. الحجوزات الجديدة بقى معاها كود.' : 'المفتاح اتقفل. الحجز رجع زي ما كان بالظبط.');
    await load();
  }

  async function previewNow() {
    const r = await call('/manage/booking-codes/preview', 'POST', { messageTemplate: message.trim() });
    if (!r.ok) {
      setErr(errOf(r.data));
      return;
    }
    setPreview((r.data as { message?: string }).message ?? '');
  }

  async function save() {
    setMsg('');
    setErr('');
    setSaving(true);
    const body: Record<string, unknown> = {
      messageTemplate: message.trim(),
      ttlMinutes: ttl.trim() === '' ? null : Number(ttl),
      maxAttempts: attempts.trim() === '' ? null : Number(attempts),
      receivingPhone: phone.trim(),
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    };
    const r = await call('/manage/booking-codes', 'PATCH', body);
    setSaving(false);
    if (!r.ok) {
      setErr(errOf(r.data));
      return;
    }
    apply(r.data as Settings);
    setReason('');
    setMsg((r.data as { changed?: number }).changed ? 'اتحفظ.' : 'مفيش حاجة اتغيرت.');
  }

  if (busy)
    return (
      <p className="manage-message" role="status">
        جاري تحميل إعدادات كود الواتساب...
      </p>
    );

  const limits = settings?.limits ?? {};
  const stats = settings?.stats;

  return (
    <div>
      <h2>كود واتساب للحجز</h2>
      <p className="note">
        المريض لما يحجز بيتولد له كود ٦ أرقام، وبيظهر له زر واحد يفتح واتساب على رقم العيادة برسالة جاهزة فيها الكود ورقم الحجز. المريض
        بيبعت الرسالة من موبايله، والعيادة بتلاقي الحجز في «أكواد التحقق» في شاشة اليوم وتكتب الكود اللي وصل أو ترفضه. مفيش WhatsApp
        Business API ومفيش رسائل مدفوعة، ومفيش حاجة بتتبعت من السيرفر.
      </p>

      <div className="manage-message" role="status">
        <strong>المفتاح: {settings?.isOpen ? 'مفتوح' : 'مقفول'}</strong>
        <p>
          {settings?.isOpen
            ? 'كل حجز جديد من الموقع أو التطبيق بيتولد له كود، والعيادة مسؤولة تأكده. الحجوزات اللي اتأكدت خلاص مش هتتأثر.'
            : 'مقفول: الحجز بيمشي زي ما هو بالظبط من غير كود ولا خطوة زيادة، ومفيش أي حاجة بتتغير للمريض.'}
        </p>
        <button type="button" className={settings?.isOpen ? 'danger-button' : 'btn btn-brand'} onClick={() => void toggle()}>
          {settings?.isOpen ? 'اقفل المفتاح' : 'افتح المفتاح'}
        </button>
      </div>

      {stats && (
        <p className="note" role="status">
          آخر ٢٤ ساعة: مستني {stats.last24h?.PENDING ?? 0} · اتأكد {stats.last24h?.VERIFIED ?? 0} · مرفوض {stats.last24h?.REJECTED ?? 0} ·
          انتهى {stats.last24h?.EXPIRED ?? 0}. مستني دلوقتي: {stats.pendingNow ?? 0}.
        </p>
      )}

      <section aria-labelledby="awaiting-codes-title">
        <h3 id="awaiting-codes-title">أكواد تحقق مستنية من العملاء ({settings?.awaiting?.length ?? 0})</h3>
        <p className="note">
          كل حجز مستني كود تحقق من غير ما تفتح شاشة اليوم. التحقق نفسه بيتم من «أكواد تحقق من المريض» في شاشة اليوم — الكتابة هنا للعلم
          والمتابعة بس، والأرقام مش متخزنة عندنا عشان تتعرض.
        </p>
        {settings?.awaiting?.length ? (
          <div className="table-scroll table-cards-wrap">
            <table className="review-table table-cards">
              <thead>
                <tr>
                  <th>الحجز</th>
                  <th>المريض</th>
                  <th>التليفون</th>
                  <th>العيادة</th>
                  <th>الميعاد</th>
                  <th>الكود بيخلص</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {settings.awaiting.map((row) => (
                  <tr key={row.bookingId}>
                    <td data-card-title>
                      <bdi>{row.reference}</bdi>
                    </td>
                    <td data-label="المريض">{row.patientName}</td>
                    <td data-label="التليفون" dir="ltr">
                      {row.patientPhone}
                    </td>
                    <td data-label="العيادة">
                      {row.clinic}
                      <br />
                      <span className="note">{row.service}</span>
                    </td>
                    <td data-label="الميعاد">{whenAr(row.when, true)}</td>
                    <td data-label="الكود بيخلص">{whenAr(row.expiresAt)}</td>
                    <td data-label="الحالة">{leftAr(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="manage-message" role="status">
            مفيش أكواد تحقق مستنية دلوقتي.
          </p>
        )}
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void load()}>
          حدّث القائمة
        </button>
      </section>

      <label className="field">
        <span>نص الرسالة اللي المريض بيبعتها</span>
        <textarea
          rows={5}
          value={message}
          maxLength={limits.messageMax ?? 600}
          placeholder={settings?.messageDefault ?? ''}
          onChange={(e) => setMessage(e.target.value)}
        />
      </label>
      <p className="note">
        المتاح: {(settings?.placeholders ?? []).map((p) => `${p.key} (${p.labelAr})`).join(' · ')}. لازم يكون فيها <bdi>{'{code}'}</bdi> و
        <bdi>{'{reference}'}</bdi>، وإلا العيادة مش هتعرف تربط الرسالة بالحجز.
      </p>
      <button type="button" className="btn btn-ghost" onClick={() => void previewNow()}>
        شوف الرسالة زي ما المريض هيبعتها
      </button>
      {preview && (
        <pre className="manage-message" style={{ whiteSpace: 'pre-wrap' }} dir="auto">
          {preview}
        </pre>
      )}

      <label className="field">
        <span>
          مدة صلاحية الكود بالدقايق ({limits.ttlMinutesMin ?? 2}–{limits.ttlMinutesMax ?? 120})
        </span>
        <input
          type="number"
          inputMode="numeric"
          value={ttl}
          placeholder={String(settings?.ttlMinutes ?? 10)}
          onChange={(e) => setTtl(e.target.value)}
        />
      </label>
      <label className="field">
        <span>
          عدد المحاولات قبل ما الكود يتقفل ({limits.attemptsMin ?? 1}–{limits.attemptsMax ?? 20})
        </span>
        <input
          type="number"
          inputMode="numeric"
          value={attempts}
          placeholder={String(settings?.maxAttempts ?? 5)}
          onChange={(e) => setAttempts(e.target.value)}
        />
      </label>
      <label className="field">
        <span>رقم الواتساب اللي بيستقبل الكود</span>
        <input type="tel" dir="ltr" value={phone} placeholder="+2010…" onChange={(e) => setPhone(e.target.value)} />
      </label>
      <p className="note">
        لو سيبته فاضي، كل فرع بيستقبل كود حجوزاته على رقمه هو. لو كتبت رقم هنا، كل الأكواد بتروح عليه — مفيد في التجربة أو لو كل العيادات
        بتستقبل على رقم واحد.
      </p>

      <label className="field">
        <span>سبب التغيير (بيتسجل في سجل المراجعة)</span>
        <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
      </label>
      {err && (
        <p className="manage-message" role="alert">
          {err}
        </p>
      )}
      {msg && (
        <p className="manage-message" role="status">
          {msg}
        </p>
      )}
      <button type="button" className="btn btn-brand" disabled={saving} onClick={() => void save()}>
        {saving ? 'جاري الحفظ...' : 'احفظ الإعدادات'}
      </button>
    </div>
  );
}
