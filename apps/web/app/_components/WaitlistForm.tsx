'use client';

import { useState } from 'react';
import { apiClient } from '../_lib/api-client';
import { normalizeDigits } from '../_lib/digits';

const api = apiClient();

/**
 * «قايمة الانتظار»: a day is full, so the patient leaves a name and a phone and takes the first slot that frees up on
 * that day. No account: the clinic calls the number, and the freed slot becomes a normal request the clinic confirms.
 */
export default function WaitlistForm({
  branchServiceId,
  dayKey,
  dayLabel,
  consentVersion,
}: {
  branchServiceId: string;
  dayKey: string;
  dayLabel: string;
  consentVersion?: string;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ position: number } | null>(null);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    if (name.trim().length < 2) {
      setError('اكتب الاسم.');
      return;
    }
    if (normalizeDigits(phone).trim().length < 8) {
      setError('اكتب رقم موبايل صحيح.');
      return;
    }
    if (!agreed) {
      setError('لازم توافق على شروط الحجز الأول.');
      return;
    }
    // The version the page actually showed: the API refuses an agreement to words nobody was shown.
    if (!consentVersion) {
      setError('نص الموافقة مش محمّل. حدّث الصفحة.');
      return;
    }
    setBusy(true);
    const response = await api('/bookings/waitlist', 'POST', {
      branchServiceId,
      dayKey,
      patientName: name.trim(),
      patientPhone: normalizeDigits(phone).trim(),
      consentAccepted: true,
      consentVersion,
    });
    setBusy(false);
    if (!response.ok) {
      setError('مقدرناش نسجلك في القايمة. جرّب تاني.');
      return;
    }
    setResult(response.data as { position: number });
  };

  if (result)
    return (
      <p className="manage-message" role="status" data-waitlist-done>
        إنت رقم {result.position} في قايمة الانتظار ليوم {dayLabel}. أول ميعاد يفضى في اليوم ده هيجيلك طلب حجز باسمك، والعيادة هتتصل بيك على
        الرقم اللي كتبته.
      </p>
    );

  return (
    <section className="waitlist-form" aria-labelledby="wl-h" data-waitlist-form>
      <h3 id="wl-h">قايمة الانتظار</h3>
      <p className="hint">اليوم ده كامل. سيب اسمك ورقمك، وأول ميعاد يفضى فيه هيجيلك طلب حجز بيه — من غير حساب.</p>
      <label htmlFor="wl-name">اسمك</label>
      <input id="wl-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={120} />
      <label htmlFor="wl-phone">رقم موبايلك</label>
      <input id="wl-phone" inputMode="tel" dir="ltr" value={phone} onChange={(e) => setPhone(normalizeDigits(e.target.value))} />
      <label className="consent-agree" htmlFor="wl-agree">
        <input id="wl-agree" type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        موافق على شروط الحجز، ومستعد إن العيادة تتصل بي على الرقم ده.
      </label>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="btn btn-brand" disabled={busy || !consentVersion} onClick={() => void submit()} data-waitlist-join>
        {busy ? 'بنسجل…' : 'سجّلني في قايمة الانتظار'}
      </button>
    </section>
  );
}
