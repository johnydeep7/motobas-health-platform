'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiBase } from '../_lib/api-base';

/**
 * The one thing on this page that actually deletes something, for a patient who no longer has the app: the booking
 * reference and the management code, the same pair the manage-booking page uses. Nothing is deleted by a guess here,
 * the server decides: a wrong or expired code answers 401 and changes nothing.
 */
export default function EraseForm() {
  const [reference, setReference] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  /** True only after the server said the booking's details are gone, so the page can stop inviting another try. */
  const [erased, setErased] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setErased(false);
    try {
      const response = await fetch(`${apiBase}/bookings/manage/erase`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ publicReference: reference.trim(), manageToken: token.trim() }),
      });
      const data = (await response.json().catch(() => ({}))) as { erased?: boolean; alreadyErased?: boolean; publicReference?: string };
      if (response.ok && data.erased) {
        setErased(true);
        setMessage(
          data.alreadyErased
            ? `بيانات الحجز ${data.publicReference ?? reference.trim()} كانت متمسحة خلاص، ومفيش حاجة اتغيرت.`
            : `اتمسحت بياناتك من الحجز ${data.publicReference ?? reference.trim()}. الحجز نفسه لسه عند العيادة برقمه وميعاده، من غير اسمك ورقمك.`,
        );
        setReference('');
        setToken('');
      } else if (response.status === 401) {
        setMessage('رقم الحجز أو رمز الإدارة غلط، أو صلاحية الرمز انتهت. استخدم طلب الإيميل اللي تحت وهنمسحها لك.');
      } else if (response.status === 404) {
        setMessage('مفيش حجز بالرقم ده. راجع رقم الحجز، أو ابعت لنا على الإيميل اللي تحت.');
      } else if (response.status === 429) {
        setMessage('طلبات كتير من نفس المكان. استنى دقيقة وجرّب تاني.');
      } else {
        setMessage('مقدرناش تنفيذ الطلب دلوقتي. جرّب تاني، أو ابعت لنا على الإيميل اللي تحت.');
      }
    } catch {
      setMessage('مفيش اتصال. راجع النت وجرّب تاني.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="manage-form" onSubmit={submit}>
      <label htmlFor="ref">رقم الحجز</label>
      <input
        id="ref"
        value={reference}
        onChange={(e) => setReference(e.target.value)}
        placeholder="مثال: MTB-4F7K2Q9XZ1"
        dir="ltr"
        autoComplete="off"
        required
      />
      <label htmlFor="tok">رمز الإدارة</label>
      <input
        id="tok"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="الرمز اللي جه مع الحجز"
        dir="ltr"
        autoComplete="off"
        required
      />
      <button type="submit" className="danger-button" disabled={busy || !reference.trim() || !token.trim()}>
        {busy ? 'بنمسح...' : 'امسح بياناتي من الحجز ده'}
      </button>
      {message ? (
        <p className="manage-message" role="status">
          {message}
        </p>
      ) : null}
      <p className="security-note">
        الرمز بيجي في رسالة تأكيد الحجز وفي صفحة الحجز، وصلاحيته ٧ أيام بعد الميعاد. لو مش معاك، الطلب على الإيميل تحت بيشتغل في أي وقت.
      </p>
    </form>
  );
}
