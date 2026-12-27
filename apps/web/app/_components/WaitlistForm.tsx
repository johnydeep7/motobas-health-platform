'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '../_lib/api-client';
import { normalizeDigits } from '../_lib/digits';
import { disableWaitlistPush, enableWaitlistPush, rememberWaitlistLink, waitlistPushStatus } from '../_lib/waitlist';
import type { WaitlistLink } from '../_lib/waitlist';
import type { ReminderStatus } from '../_lib/patient-push';

const api = apiClient();

/**
 * «قايمة الانتظار»: a day is full, so the patient leaves a name and a phone and takes the first slot that frees up on
 * that day. No account: the freed time is offered to them for a short window, they answer from their own link, and the
 * clinic confirms the booking it becomes.
 *
 * The browser notification is the point of the whole thing — «أول ما حد يلغي يوصلك إشعار» — and it is free: the same
 * push channel the appointment reminders use. It is offered here, after the place in line is confirmed, so the patient
 * sees what they are agreeing to before the browser asks them.
 */
export default function WaitlistForm({
  branchServiceId,
  dayKey,
  dayLabel,
  consentVersion,
  doctorId,
  doctorName,
  onJoined,
}: {
  branchServiceId: string;
  dayKey: string;
  dayLabel: string;
  consentVersion?: string;
  /** The doctor the page is booking with, when the patient picked one: the line is for him, not for any doctor. */
  doctorId?: string | null;
  doctorName?: string | null;
  /** Told when the place in line is confirmed, so the page can put its own booking form out of the way. */
  onJoined?: () => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ position: number; link: WaitlistLink | null } | null>(null);
  const [error, setError] = useState('');
  const [push, setPush] = useState<ReminderStatus | 'checking'>('checking');
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    if (!result?.link) return;
    let live = true;
    void waitlistPushStatus(result.link)
      .then((status) => {
        if (live) setPush(status);
      })
      .catch(() => {
        if (live) setPush('error');
      });
    return () => {
      live = false;
    };
  }, [result]);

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
      ...(doctorId ? { doctorId } : {}),
      consentAccepted: true,
      consentVersion,
    });
    setBusy(false);
    if (!response.ok) {
      const code = (response.data as { code?: string }).code;
      setError(
        code === 'WAITLIST_CLOSED' ? 'قايمة الانتظار مقفولة حاليًا. جرّب يوم تاني أو اتصل بالعيادة.' : 'مقدرناش نسجلك في القايمة. جرّب تاني.',
      );
      return;
    }
    const data = response.data as { position: number; id?: string; token?: string };
    const link = data.id && data.token ? { entryId: data.id, token: data.token } : null;
    if (link) rememberWaitlistLink(link);
    setResult({ position: data.position, link });
    onJoined?.();
  };

  const turnPush = async (on: boolean) => {
    if (!result?.link) return;
    setPushBusy(true);
    setPush(await (on ? enableWaitlistPush(result.link) : disableWaitlistPush(result.link)));
    setPushBusy(false);
  };

  if (result)
    return (
      <div className="waitlist-form" data-waitlist-done>
        <p className="manage-message" role="status">
          إنت رقم {result.position} في قايمة الانتظار ليوم {dayLabel}
          {doctorName ? ` مع ${doctorName}` : ''}. أول ميعاد يفضى في اليوم ده هيتعرض عليك، وتقدر تاخده من اللينك بتاعك قبل ما يروح للي بعدك.
        </p>
        {result.link ? (
          <p className="hint">
            احفظ اللينك ده عشان ترجع تشوف دورك في أي وقت:{' '}
            <a href={`/waitlist/status?e=${result.link.entryId}&t=${encodeURIComponent(result.link.token)}`}>صفحة دوري في القايمة</a>
          </p>
        ) : null}
        {result.link && push !== 'checking' && push !== 'unsupported' && push !== 'unavailable' ? (
          push === 'on' ? (
            <p className="security-note" role="status">
              الإشعار مفعّل على الجهاز ده: أول ما ميعاد يفضى، هيوصلك إشعار على المتصفح بلينك الميعاد. مجاني، ومن غير واتساب.
              <span className="chips" style={{ marginTop: 8 }}>
                <button type="button" className="chip" disabled={pushBusy} onClick={() => void turnPush(false)}>
                  أوقف الإشعار
                </button>
              </span>
            </p>
          ) : push === 'denied' ? (
            <p className="security-note" role="status">
              المتصفح رافض إشعارات الموقع. تقدر تسمح بها من إعدادات المتصفح وترجع هنا، أو تفتح صفحة دورك من اللينك فوق.
            </p>
          ) : (
            <span className="chips">
              <button type="button" className="chip" disabled={pushBusy} onClick={() => void turnPush(true)}>
                {pushBusy ? 'بنجهّز الإشعار…' : 'فعّل إشعار المتصفح لما ميعاد يفضى'}
              </button>
            </span>
          )
        ) : null}
      </div>
    );

  return (
    <section className="waitlist-form" aria-labelledby="wl-h" data-waitlist-form>
      <h3 id="wl-h">قايمة الانتظار</h3>
      <p className="hint">اليوم ده كامل. سيب اسمك ورقمك، وأول ميعاد يفضى فيه هيوصلك إشعار عليه — من غير حساب.</p>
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
