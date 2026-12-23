'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiClient } from '../_lib/api-client';
import { normalizeDigits } from '../_lib/digits';

const api = apiClient();

type LookupResult = {
  status?: string;
  confirmedStartAt?: string | null;
  service?: { clinicName?: string } | null;
  queue?: { ahead: number; position: number } | null;
};

const ORDINALS = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];

const ordinal = (position: number) => ORDINALS[position - 1] ?? String(position);
const arabicNumber = (value: number) => value.toLocaleString('ar-EG');

/**
 * «اعرف دورك»: the patient's own position in today's list, from the booking number and the follow-up code.
 *
 * The count is the clinic's real list, not an estimate: it is how many confirmed bookings at the same place start
 * earlier today. When the booking is not confirmed yet there is no position to show, and the card says so instead of
 * inventing a number.
 */
export default function HomeQueueWidget({
  titleAr,
  sublineAr,
  hintAr,
  buttonAr,
}: {
  titleAr: string;
  sublineAr: string;
  hintAr: string;
  buttonAr: string;
}) {
  const [reference, setReference] = useState('');
  const [token, setToken] = useState('');
  const [result, setResult] = useState<LookupResult | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setMessage('');
    setResult(null);
    const ref = normalizeDigits(reference).trim().toUpperCase();
    const code = normalizeDigits(token).trim();
    if (!ref || !code) {
      setMessage('اكتب رقم الحجز ورمز الإدارة.');
      return;
    }
    setBusy(true);
    const response = await api('/bookings/manage/lookup', 'POST', { publicReference: ref, manageToken: code });
    setBusy(false);
    if (!response.ok) {
      setMessage('رقم الحجز أو رمز الإدارة غير صحيح. راجعهما في صفحة تأكيد الحجز التي ظهرت بعد إتمام الحجز.');
      return;
    }
    setResult(response.data as LookupResult);
  }

  const time = result?.confirmedStartAt
    ? new Date(result.confirmedStartAt).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' })
    : null;

  return (
    <section className="landing" id="know-your-turn" aria-labelledby="turn-title">
      <div className="turn-strip">
        <div className="turn-copy">
          <h2 id="turn-title">{titleAr}</h2>
          <p>{sublineAr}</p>
          {/* The two fields ask for two different things and nothing said where either came from, so a visitor with a
            booking in hand did not know what to type. This line names the page that hands both over, the shape of the
            number, and why the number alone is not enough. The owner words it in the panel; the page passes the
            approved line when he has not. */}
          <p className="turn-hint">{hintAr}</p>
        </div>
        <form onSubmit={submit} className="turn-form">
          <label className="sr-only" htmlFor="turn-ref">
            رقم الحجز
          </label>
          <input
            id="turn-ref"
            dir="ltr"
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            placeholder="MTB-XXXXXXXXXX"
            autoComplete="off"
          />
          <label className="sr-only" htmlFor="turn-code">
            رمز الإدارة
          </label>
          <input
            id="turn-code"
            dir="ltr"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="الرمز من صفحة التأكيد"
            autoComplete="off"
          />
          <button type="submit" disabled={busy}>
            {busy ? 'بنتحقق…' : buttonAr}
          </button>
        </form>
      </div>
      {message && <p className="turn-message">{message}</p>}
      {result &&
        (result.queue ? (
          <p className="turn-result">
            ترتيبك {ordinal(result.queue.position)} في قائمة اليوم{result.service?.clinicName ? ` في ${result.service.clinicName}` : ''}.
            أمامك {arabicNumber(result.queue.ahead)} {result.queue.ahead === 1 ? 'مريض' : 'مرضى'}.{time && <> موعدك المؤكد {time}.</>}
          </p>
        ) : (
          <p className="turn-message">الحجز لم يُؤكد بعد، فلا يوجد ترتيب محسوب. تابع حالة الحجز من صفحة إدارة الحجز.</p>
        ))}
      <a className="turn-link" href="/manage-booking">
        إدارة الحجز كاملة
      </a>
    </section>
  );
}
