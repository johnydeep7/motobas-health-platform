'use client';

import { useCallback, useEffect, useState } from 'react';
import { serverErrorText } from '../_lib/server-error';
import { arabicDigits } from '../_lib/digits';

type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: Record<string, unknown> }>;

type Reminder = {
  id: string;
  intervalDays: number;
  dueOn: string;
  noteAr: string | null;
  state: 'SCHEDULED' | 'SENT' | 'CANCELLED';
} | null;

const dayLabel = (key: string) =>
  new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium' }).format(new Date(`${key}T00:00:00Z`));

/**
 * «تذكير المتابعة» on a finished visit: the doctor says come back after N days, and the patient gets one free browser
 * reminder on that day — no SMS, no WhatsApp account, nothing to buy.
 *
 * The reminder is the clinic's promise, so it is set here, changed here and taken off here. The patient reads it on
 * their own page and can cancel it there.
 */
export default function VisitFollowUpControl({
  call,
  base,
  defaultDays,
  onClose,
}: {
  call: Call;
  /** `/organizations/:id/branches/:id/bookings/:id/follow-up` */
  base: string;
  defaultDays: number;
  onClose: () => void;
}) {
  const [reminder, setReminder] = useState<Reminder>(null);
  const [days, setDays] = useState(String(defaultDays));
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    const r = await call(base);
    setLoading(false);
    if (!r.ok) {
      setMsg(serverErrorText(r.data, 'تذكير المتابعة مش متاح دلوقتي.'));
      return;
    }
    const value = r.data as unknown as Reminder;
    setReminder(value && value.state !== 'CANCELLED' ? value : null);
    if (value) {
      setDays(String(value.intervalDays));
      setNote(value.noteAr ?? '');
    }
  }, [call, base]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    setBusy(true);
    setMsg('');
    const r = await call(base, 'PUT', { intervalDays: Number(days), ...(note.trim() ? { noteAr: note.trim() } : {}) });
    setBusy(false);
    if (!r.ok) {
      setMsg(serverErrorText(r.data, 'مش قادرين نحفظ التذكير.'));
      return;
    }
    await load();
  }

  async function cancel() {
    setBusy(true);
    setMsg('');
    const r = await call(base, 'DELETE');
    setBusy(false);
    if (!r.ok) {
      setMsg(serverErrorText(r.data, 'مش قادرين نلغي التذكير.'));
      return;
    }
    setReminder(null);
    await load();
  }

  return (
    <section className="visit-follow-up" aria-label="تذكير المتابعة">
      <div className="visit-attachments-head">
        <strong>تذكير المتابعة</strong>
        <button type="button" className="chip" onClick={onClose}>
          إغلاق
        </button>
      </div>
      {loading ? <p className="note">بنحمّل…</p> : null}
      {msg ? <p className="error-text">{msg}</p> : null}
      {reminder ? (
        <p className="note">
          التذكير متسجّل يوم {dayLabel(reminder.dueOn)} (بعد {arabicDigits(String(reminder.intervalDays))} يوم).{' '}
          {reminder.state === 'SENT' ? 'اتبعت للمريض.' : 'هيتبعت على إشعارات المتصفح بتاعته.'}
        </p>
      ) : (
        <p className="note">مفيش تذكير متابعة على الزيارة دي.</p>
      )}
      <label>
        بعد كام يوم؟
        <input type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} />
      </label>
      <label>
        جملة للمريض (اختياري)
        <input type="text" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="inline-actions">
        <button type="button" className="btn btn-brand btn-sm" disabled={busy} onClick={() => void save()}>
          {reminder ? 'تغيير التذكير' : 'حفظ التذكير'}
        </button>
        {reminder ? (
          <button type="button" className="chip" disabled={busy} onClick={() => void cancel()}>
            إلغاء التذكير
          </button>
        ) : null}
      </div>
      <p className="note">التذكير بيتبعت على إشعارات المتصفح اللي المريض فعّلها، مجانًا ومن غير SMS ولا واتساب.</p>
    </section>
  );
}
