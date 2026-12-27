'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../_lib/api-client';
import { serverErrorText } from '../_lib/server-error';

const api = apiClient('');

type Reminder = { dueOn: string; intervalDays: number; noteAr: string | null; clinicName: string; serviceName: string } | null;

const dayLabel = (key: string) =>
  new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium' }).format(new Date(`${key}T00:00:00Z`));

/**
 * «تذكير المتابعة» on the patient's own page: the day the clinic set, and one button to take it off.
 *
 * Read with the reference and management code the page already asked for. When the clinic has the feature closed the
 * answer is 404 and nothing is drawn.
 */
export default function PatientFollowUp({ reference, token }: { reference: string; token: string }) {
  const [reminder, setReminder] = useState<Reminder>(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    const r = await api('/public/patient-follow-up', 'PUT', { publicReference: reference, manageToken: token });
    // A closed switch answers 404 and an empty visit answers null: both are the normal answer, so the block stays
    // away without a word. Anything else (a 5xx, or a body that is not a reminder) is a real fault: the patient still
    // sees nothing, but it is written to the console so the fault is not swallowed with the closed case.
    const closed = r.status === 404;
    const empty = r.ok && (r.data === null || r.data === undefined);
    const next = r.ok ? (r.data as Reminder) : null;
    if (closed || empty) {
      setHidden(true);
      return;
    }
    if (!next || typeof next.dueOn !== 'string') {
      console.error('patient follow-up: unexpected answer', r.status);
      setHidden(true);
      return;
    }
    setReminder(next);
  }, [reference, token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function cancel() {
    setBusy(true);
    setMsg('');
    const r = await api('/public/patient-follow-up/cancel', 'PUT', { publicReference: reference, manageToken: token });
    setBusy(false);
    if (!r.ok) {
      setMsg(serverErrorText(r.data, 'مش قادرين نلغي التذكير دلوقتي.'));
      return;
    }
    setReminder(null);
  }

  if (hidden || !reminder) return null;
  return (
    <section className="patient-follow-up" aria-label="تذكير المتابعة">
      <h3>تذكير المتابعة</h3>
      {msg ? <p className="error-text">{msg}</p> : null}
      <p className="note">
        {reminder.clinicName} حطّت لك تذكير متابعة يوم <strong>{dayLabel(reminder.dueOn)}</strong> على {reminder.serviceName}.
        {reminder.noteAr ? ` ${reminder.noteAr}` : ''} التذكير بيوصلك على إشعارات المتصفح لو مفعّلة.
      </p>
      <button type="button" className="chip" disabled={busy} onClick={() => void cancel()}>
        إلغاء التذكير
      </button>
    </section>
  );
}
