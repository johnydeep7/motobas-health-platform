'use client';

import { useEffect, useState } from 'react';

/**
 * «كود واتساب للحجز»: the six digits, and the one button that sends them.
 *
 * The platform sends nothing itself. The button opens WhatsApp on the patient's own phone with the clinic's number and
 * the message already written, so the patient presses send and the clinic reads it on the number it already uses. That
 * is what keeps this free, and what makes the message proof that the person who booked holds that number.
 *
 * The digits are shown once, in the answer that made the booking. If the patient closed the tab, the tracking page can
 * ask for a new code with the management token it already holds — the old one stops working at that moment. And the card
 * counts its own clock, so a page left open stops calling the code valid the moment it isn't.
 */
export type IssuedBookingCode = {
  code: string;
  expiresAt: string;
  message?: string;
  /** Null when neither the branch nor the panel has a number to receive it; the patient still sees the digits. */
  whatsapp: { phone: string; url: string } | null;
};

export type BookingCodeStatus = {
  required: boolean;
  status?: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'EXPIRED';
  expiresAt?: string;
  attemptsLeft?: number;
};

const timeAr = (iso: string): string => {
  try {
    return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  } catch {
    return '';
  }
};

export default function BookingCodeCard({
  issued,
  status,
  onRequestNew,
}: {
  issued: IssuedBookingCode | null;
  /** What the server says about this booking's code, when the page knows it. */
  status?: BookingCodeStatus | null;
  /** Asks the API for a replacement code. Absent on a page that has no management token to prove the booking with. */
  onRequestNew?: () => Promise<{ ok: boolean; data: unknown }>;
}) {
  const [code, setCode] = useState<IssuedBookingCode | null>(issued);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  // The clock the card reads itself by. It ticks every ten seconds so an open page never shows a code as usable after its
  // time, and it costs nothing: no request, no server round trip.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(id);
  }, []);

  const state = status?.status;
  // A code past its own expiry is not a code any more, whatever the server said when the page loaded.
  const expiredHere = !!code && new Date(code.expiresAt).getTime() <= now;
  const live = expiredHere ? null : code;
  if (state === 'VERIFIED')
    return (
      <div className="booking-code-card is-verified" role="status">
        <p className="booking-code-title">كود واتساب: اتأكد عند العيادة ✓</p>
        <p className="security-note">العيادة استلمت الكود من رقمك وأكدت الحجز.</p>
      </div>
    );
  if (state === 'REJECTED')
    return (
      <div className="booking-code-card is-rejected" role="status">
        <p className="booking-code-title">كود واتساب: العيادة ما استلمتش رسالتك</p>
        <p className="security-note">الحجز ده اتلغى. لو لسه عايز الميعاد، احجز تاني أو كلّم العيادة على رقمها.</p>
      </div>
    );

  async function request() {
    if (!onRequestNew) return;
    setBusy(true);
    setNote('');
    const r = await onRequestNew();
    setBusy(false);
    if (!r.ok) {
      const body = r.data as { message?: unknown } | null;
      const message = Array.isArray(body?.message) ? body?.message[0] : body?.message;
      setNote(typeof message === 'string' && message ? message : 'مقدرتش أجيب كود جديد. جرّب تاني.');
      return;
    }
    const data = r.data as IssuedBookingCode & { whatsapp?: { phone: string; url: string } | null };
    setCode({ code: data.code, expiresAt: data.expiresAt, message: data.message, whatsapp: data.whatsapp ?? null });
    setNote('الكود الجديد جاهز. الكود القديم ما بقاش شغال.');
  }

  async function copy() {
    if (!live) return;
    try {
      await navigator.clipboard.writeText(live.message ? `${live.code}\n${live.message}` : live.code);
      setCopied(true);
    } catch {
      setNote('مقدرتش أنسخ. اكتب الكود من الشاشة.');
    }
  }

  return (
    <div className="booking-code-card">
      <p className="booking-code-title">كود واتساب لتأكيد الحجز</p>
      {live ? (
        <>
          <p className="booking-code-digits" dir="ltr">
            {live.code}
          </p>
          <p className="security-note">
            ابعت الكود للعيادة على واتساب من نفس الرقم اللي حجزت بيه، والعيادة تأكده. الكود صالح لحد {timeAr(live.expiresAt)}.
          </p>
          {live.whatsapp ? (
            <a className="btn btn-accent" href={live.whatsapp.url} target="_blank" rel="noopener noreferrer">
              ابعت الكود واتساب
            </a>
          ) : (
            <p className="security-note" role="alert">
              العيادة لسه مضافتش رقم واتساب تستقبل عليه. اكتب الكود وابعته للعيادة على رقمها، أو كلّمها.
            </p>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => void copy()}>
            {copied ? 'اتنسخ' : 'انسخ الكود والرسالة'}
          </button>
        </>
      ) : (
        <p className="security-note" role={expiredHere ? 'status' : undefined}>
          {state === 'EXPIRED' || expiredHere
            ? 'مدة الكود خلصت. اطلب كود جديد وابعته للعيادة على واتساب.'
            : 'الكود بيظهر مرة واحدة وقت الحجز. لو قفلت الصفحة، اطلب كود جديد من هنا.'}
        </p>
      )}
      {onRequestNew && (
        <button type="button" className="btn btn-brand" disabled={busy} onClick={() => void request()}>
          {busy ? 'جاري التحضير...' : live ? 'اطلب كود جديد' : 'اطلب كود واتساب'}
        </button>
      )}
      {note && (
        <p role="status" className="security-note">
          {note}
        </p>
      )}
    </div>
  );
}
