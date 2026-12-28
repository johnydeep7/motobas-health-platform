'use client';

import { useCallback, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';
import DatePicker from './DatePicker';

type Alert = { code: string; severity: 'INFO' | 'WARNING' | 'ERROR'; title: string; detail: string };
type Status = {
  generatedAt: string;
  database: { ok: boolean; latencyMs: number };
  channels: {
    messaging: { provider: string; canDeliver: boolean; note: string };
    push: { provider: string; enabled: boolean; note: string };
    whatsapp: {
      enabled: boolean;
      ready: boolean;
      missing: string[];
      note: string;
      templates: Array<{ event: string; name: string; language: string; category: string; bodyAr: string; preview: string }>;
    };
  };
  outbox: {
    queued: number;
    held: number;
    dead: number;
    retrying: number;
    sent24h: number;
    failed24h: number;
    noChannel24h: number;
    lastErrors: Array<{ error: string; n: number }>;
  };
  reminders: { due24h: number; createdLessThan3hAgo: number };
  push: { provider: string; enabled: boolean; note: string; devices: number };
  jobs: Array<{ name: string; at: string; ok: boolean; note?: string }>;
  processStartedAt: string;
  lastDigest: { date: string; savedAt: string } | null;
  alerts: Alert[];
};
type Digest = {
  date: string;
  bookings: { created: number; confirmed: number; cancelled: number; expired: number; pending: number };
  visits: { scheduled: number; completed: number; noShow: number; cancelled: number };
  newPlaces: number;
  newOrganizations: number;
  newPatients: number;
  notifications: { remindersSent: number; failed: number; noChannel: number; held: number; queued: number };
  topClinics: Array<{ name: string; bookings: number }>;
  today: { upcoming: number };
};

const n = (v: number | undefined) => (v ?? 0).toLocaleString('ar-EG');
const clock = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
const since = (iso: string) => {
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (mins < 1) return 'دلوقتي';
  if (mins < 60) return `من ${mins} دقيقة`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `من ${hours} ساعة`;
  return `من ${Math.round(hours / 24)} يوم`;
};
const JOB_AR: Record<string, string> = {
  'booking-expiry': 'إغلاق الحجوزات المنتهية',
  'notification-outbox': 'طابور الرسائل والتذكيرات',
  'daily-digest': 'التقرير اليومي',
};

/**
 * What the platform's own automations are doing right now: whether the channels they need are on, what is queued
 * and what failed, when each background job last ran, and the numbers for a chosen day.
 */
export default function AutomationPanel({
  call,
}: {
  call: (path: string, method?: string, body?: unknown, signal?: AbortSignal) => Promise<{ ok: boolean; data: unknown }>;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [digest, setDigest] = useState<Digest | null>(null);
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal, day?: string) => {
      setBusy(true);
      setMsg('');
      const [s, g] = await Promise.all([
        call('/automation/status', 'GET', undefined, signal),
        call(`/automation/digest${day ? `?date=${day}` : ''}`, 'GET', undefined, signal),
      ]);
      if (signal?.aborted) return;
      if (s.ok) setStatus(s.data as Status);
      else setMsg('مقدرناش نحمّل حالة الأتمتة.');
      if (g.ok) {
        const d = g.data as Digest;
        setDigest(d);
        setDate(d.date);
      }
      setBusy(false);
    },
    [call],
  );

  useCancelledRead(load);

  return (
    <div className="manage-message" style={{ textAlign: 'start' }}>
      <div className="result-meta" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <strong>حالة الأتمتة</strong>
        <button type="button" disabled={busy} onClick={() => void load(undefined, date)}>
          {busy ? 'بيحدّث…' : 'تحديث'}
        </button>
        <label htmlFor="digest-date">يوم التقرير</label>
        <DatePicker id="digest-date" ariaLabel="تاريخ التقرير اليومي" value={date} onChange={setDate} />
        <button type="button" disabled={busy || !date} onClick={() => void load(undefined, date)}>
          اعرض اليوم
        </button>
      </div>
      {msg && <p>{msg}</p>}

      {status && (
        <>
          <h3 style={{ marginTop: 12 }}>الإنذارات</h3>
          {status.alerts.length === 0 ? (
            <p>مفيش إنذارات. كل حاجة شغالة.</p>
          ) : (
            <ul style={{ paddingInlineStart: 20 }}>
              {status.alerts.map((a) => (
                <li key={a.code}>
                  <strong>
                    {a.severity === 'ERROR' ? '🔴' : a.severity === 'WARNING' ? '🟡' : 'ℹ️'} {a.title}
                  </strong>
                  <br />
                  <span>{a.detail}</span>
                </li>
              ))}
            </ul>
          )}

          <h3>قنوات الإرسال</h3>
          <div className="results-list">
            <article className="result-card">
              <h2>
                رسائل المرضى <span className="result-type">{status.channels.messaging.canDeliver ? 'شغالة' : 'متوقفة'}</span>
              </h2>
              <p>القناة: {status.channels.messaging.provider}</p>
              <p>{status.channels.messaging.note}</p>
              <p>
                تذكيرات مستحقة في 24 ساعة: {n(status.reminders.due24h)} · منها حجوزات جديدة (أقل من 3 ساعات):{' '}
                {n(status.reminders.createdLessThan3hAgo)}
              </p>
            </article>
            <article className="result-card">
              <h2>
                إشعارات الموبايل <span className="result-type">{status.push.enabled ? 'شغالة' : 'متوقفة'}</span>
              </h2>
              <p>
                القناة: {status.push.provider} · أجهزة مسجلة: {n(status.push.devices)}
              </p>
              <p>{status.push.note}</p>
            </article>
            <article className="result-card">
              <h2>
                واتساب للمريض{' '}
                <span className="result-type">
                  {status.channels.whatsapp.ready ? 'شغال' : status.channels.whatsapp.enabled ? 'ناقص إعدادات' : 'مقفول'}
                </span>
              </h2>
              <p>{status.channels.whatsapp.note}</p>
              <p>
                رسايل مشتبكة في الطابور: {n(status.outbox.held)} · قوالب جاهزة للاعتماد: {n(status.channels.whatsapp.templates.length)}
              </p>
              <details>
                <summary>القوالب اللي هتتقدم لـMeta</summary>
                <ul style={{ paddingInlineStart: 20 }}>
                  {status.channels.whatsapp.templates.map((t) => (
                    <li key={t.name}>
                      <code dir="ltr">{t.name}</code> — {t.category}
                      <br />
                      <span>{t.bodyAr}</span>
                      <br />
                      <small>مثال: {t.preview}</small>
                    </li>
                  ))}
                </ul>
              </details>
            </article>
          </div>

          <h3>طابور الرسائل (آخر 24 ساعة)</h3>
          <p>
            في الانتظار: {n(status.outbox.queued)} · مشتبكة على واتساب: {n(status.outbox.held)} · وقفت بعد 6 محاولات:{' '}
            {n(status.outbox.dead)} · بتعيد المحاولة: {n(status.outbox.retrying)} · اتقالت: {n(status.outbox.sent24h)} · فشلت:{' '}
            {n(status.outbox.failed24h)} · مفيش قناة: {n(status.outbox.noChannel24h)}
          </p>
          {status.outbox.lastErrors.length > 0 && (
            <ul style={{ paddingInlineStart: 20 }}>
              {status.outbox.lastErrors.map((e) => (
                <li key={e.error}>
                  {e.error} — {n(e.n)} مرة
                </li>
              ))}
            </ul>
          )}

          <h3>الوظائف الدورية</h3>
          {status.jobs.length === 0 ? (
            <p>لسه مفيش وظيفة اشتغلت من آخر تشغيل للخدمة ({since(status.processStartedAt)}).</p>
          ) : (
            <ul style={{ paddingInlineStart: 20 }}>
              {status.jobs.map((j) => (
                <li key={j.name}>
                  {j.ok ? '✅' : '⚠️'} {JOB_AR[j.name] ?? j.name} — آخر تشغيل {since(j.at)} ({clock.format(new Date(j.at))})
                  {j.note ? ` · ${j.note}` : ''}
                </li>
              ))}
            </ul>
          )}
          <p>
            قاعدة البيانات: {status.database.ok ? `شغالة (${n(status.database.latencyMs)} مللي ثانية)` : 'مش مستجيبة'} · آخر تقرير محفوظ:{' '}
            {status.lastDigest ? `${status.lastDigest.date} (${since(status.lastDigest.savedAt)})` : 'مفيش'}
          </p>
        </>
      )}

      {digest && (
        <>
          <h3>تقرير يوم {digest.date}</h3>
          <p>
            حجوزات جديدة: {n(digest.bookings.created)} · مؤكدة: {n(digest.bookings.confirmed)} · ملغية: {n(digest.bookings.cancelled)} ·
            منتهية: {n(digest.bookings.expired)} · مستنية رد: {n(digest.bookings.pending)}
          </p>
          <p>
            زيارات اليوم: {n(digest.visits.scheduled)} · تمت: {n(digest.visits.completed)} · لم يحضر: {n(digest.visits.noShow)} · ملغية:{' '}
            {n(digest.visits.cancelled)}
          </p>
          <p>
            أماكن جديدة: {n(digest.newPlaces)} · عيادات جديدة: {n(digest.newOrganizations)} · مرضى جدد: {n(digest.newPatients)}
          </p>
          <p>
            تذكيرات اتبعتت: {n(digest.notifications.remindersSent)} · فشلت: {n(digest.notifications.failed)} · مفيش قناة:{' '}
            {n(digest.notifications.noChannel)} · مشتبكة: {n(digest.notifications.held)} · لسه في الطابور: {n(digest.notifications.queued)}
          </p>
          <p>مواعيد النهاردة الجاية: {n(digest.today.upcoming)}</p>
          {digest.topClinics.length > 0 && (
            <>
              <h4>أكثر العيادات حجزًا</h4>
              <ul style={{ paddingInlineStart: 20 }}>
                {digest.topClinics.map((c) => (
                  <li key={c.name}>
                    {c.name} — {n(c.bookings)}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
