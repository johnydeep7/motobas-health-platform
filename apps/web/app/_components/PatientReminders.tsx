'use client';

import { useEffect, useState } from 'react';
import { disableReminders, enableReminders, reminderStatus } from '../_lib/patient-push';
import type { ReminderStatus } from '../_lib/patient-push';

/**
 * «فعّل تذكير بالميعاد»: one tap, no account and no phone number, for a patient who has a confirmed appointment.
 *
 * The browser asks its own permission the first time; after that the reminders arrive in the evening before the visit
 * and again about an hour before it, even with the site closed. The server keeps a key pair, the browser keeps the
 * subscription, and the patient can turn it off from the same button.
 */
export default function PatientReminders({
  reference,
  token,
  start,
}: {
  reference: string;
  token: string;
  /** The confirmed appointment. A pending request has none yet, and then there is nothing to remind about. */
  start: string | null | undefined;
}) {
  const [status, setStatus] = useState<ReminderStatus | 'checking'>('checking');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void reminderStatus(reference, token)
      .then((s) => {
        if (live) setStatus(s);
      })
      .catch(() => {
        if (live) setStatus('error');
      });
    return () => {
      live = false;
    };
  }, [reference, token]);

  if (status === 'checking' || status === 'unsupported' || status === 'unavailable' || !start) return null;

  const turn = async (on: boolean) => {
    setBusy(true);
    setStatus(await (on ? enableReminders(reference, token) : disableReminders(reference, token)));
    setBusy(false);
  };

  if (status === 'on')
    return (
      <p className="security-note" role="status">
        التذكير مفعّل على هذا الجهاز: إشعار مساء اليوم السابق للميعاد، وإشعار آخر قبل الميعاد بنحو ساعة. مجاني ولا يحتاج رقمًا.
        <span className="chips" style={{ marginTop: 8 }}>
          <button type="button" className="chip" disabled={busy} onClick={() => void turn(false)}>
            أوقف التذكير
          </button>
        </span>
      </p>
    );

  if (status === 'denied')
    return (
      <p className="security-note" role="status">
        المتصفح يرفض إشعارات الموقع. يمكنك السماح بها من إعدادات المتصفح، ثم العودة هنا والضغط على «فعّل تذكير الميعاد».
      </p>
    );
  if (status === 'error')
    return (
      <p className="security-note" role="status">
        لم نتمكن من تفعيل التذكير الآن. حاول مرة أخرى، أو استخدم «أضف للتقويم».
      </p>
    );

  return (
    <>
      <span className="chips">
        <button type="button" className="chip" disabled={busy} onClick={() => void turn(true)}>
          فعّل تذكير الميعاد
        </button>
      </span>
      <p className="security-note">
        إشعار مجاني على المتصفح: مساء اليوم السابق للميعاد، وقبل الميعاد بنحو ساعة. لا يحتاج تسجيلًا ولا رسائل.
      </p>
    </>
  );
}
