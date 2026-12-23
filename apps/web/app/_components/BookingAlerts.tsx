'use client';

import { useCallback, useEffect, useState } from 'react';
import { keyBytes, pushSupported } from '../_lib/patient-push';

type Loader = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status?: number; data: unknown }>;
type Device = { endpoint: string; lastSeenAt: string; lastAttemptAt: string | null; lastError: string | null };
type Status = { enabled: boolean; publicKey: string | null; devices: Device[] };

const clock = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)) : '—';

/** This browser's own subscription, if it already has one (a patient reminder uses the same one). */
async function browserSubscription(): Promise<PushSubscription | null> {
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    return registration ? await registration.pushManager.getSubscription() : null;
  } catch {
    return null;
  }
}

/**
 * The owner's booking alerts, on the browser he is reading the panel in.
 *
 * It is the same free Web Push the patient reminders use: the browser subscribes to its own push service and the API
 * signs each alert with the key pair it already holds. Nothing is installed and nothing is paid for, and turning it off
 * on one device leaves the others alone.
 */
export default function BookingAlerts({ api }: { api: Loader }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = useCallback(async () => {
    const r = await api('/push');
    // Anything unexpected reads as "not set up here" rather than as a broken page: the panel is usable without this.
    const data = (r.ok ? r.data : null) as Partial<Status> | null;
    setStatus({
      enabled: data?.enabled === true,
      publicKey: typeof data?.publicKey === 'string' ? data.publicKey : null,
      devices: Array.isArray(data?.devices) ? data.devices : [],
    });
    setEndpoint((await browserSubscription())?.endpoint ?? null);
  }, [api]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const onThisDevice = Boolean(endpoint && status?.devices.some((d) => d.endpoint === endpoint));

  async function enable() {
    setNote(null);
    if (!status?.publicKey) {
      setNote({ ok: false, text: 'السيرفر مش متظبط لإرسال التنبيهات دلوقتي.' });
      return;
    }
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setNote({ ok: false, text: 'المتصفح مش سامح بالإشعارات. اسمح بيها من إعدادات الموقع وجرب تاني.' });
        return;
      }
      if (!(await navigator.serviceWorker.getRegistration())) await navigator.serviceWorker.register('/sw.js');
      const registration = await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(status.publicKey) as unknown as BufferSource,
        }));
      const json = subscription.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        setNote({ ok: false, text: 'المتصفح مرجّعش اشتراك صالح. جرب تاني.' });
        return;
      }
      const r = await api('/push/subscribe', 'POST', { subscription: { endpoint: json.endpoint, keys: json.keys } });
      if (!r.ok) {
        setNote({ ok: false, text: 'السيرفر رفض الاشتراك. جرب تاني.' });
        return;
      }
      await refresh();
      setNote({ ok: true, text: 'اتفعّلت التنبيهات على الجهاز ده.' });
    } catch {
      setNote({ ok: false, text: 'مقدرناش نفعّل التنبيهات على المتصفح ده.' });
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setNote(null);
    setBusy(true);
    try {
      const subscription = await browserSubscription();
      if (subscription?.endpoint) await api('/push/unsubscribe', 'POST', { endpoint: subscription.endpoint });
      await subscription?.unsubscribe().catch(() => undefined);
      await refresh();
      setNote({ ok: true, text: 'اتقفلت التنبيهات على الجهاز ده.' });
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setNote(null);
    setBusy(true);
    try {
      const r = await api('/push/test', 'POST', {});
      const sent = r.ok ? Number((r.data as { sent?: number }).sent ?? 0) : 0;
      setNote(
        r.ok && sent > 0
          ? { ok: true, text: 'اتبعت تنبيه تجريبي. لو مش ظاهر، اتأكد إن إشعارات الموقع مسموحة على الجهاز.' }
          : { ok: false, text: 'التنبيه التجريبي ما وصلش لأي جهاز. شغّل التنبيهات على الجهاز الأول.' },
      );
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!status) return <p className="manage-message">جاري التحميل...</p>;

  return (
    <>
      <h2>تنبيهات الحجز على جهازك</h2>
      <p>
        لما ييجي حجز جديد على الموقع، يوصلك إشعار على الجهاز ده فيه اسم العيادة، وميعاد الحجز بتوقيت القاهرة، واسم المريض الأول بس. مفيش رقم
        تليفون ولا أي بيانات تانية، والحجز نفسه مش بيتأثر لو الإشعار ما وصلش.
      </p>
      {!status.enabled && <p className="note">إرسال التنبيهات مش متظبط على السيرفر دلوقتي.</p>}
      {status.enabled && !pushSupported() && (
        <p className="note">المتصفح ده مش بيدعم الإشعارات. افتح اللوحة من Chrome أو Safari على الموبايل أو الكمبيوتر.</p>
      )}
      {status.enabled && pushSupported() && (
        <div className="manage-panel" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {onThisDevice ? (
            <button type="button" className="danger-button" disabled={busy} onClick={() => void disable()}>
              إيقاف التنبيهات على الجهاز ده
            </button>
          ) : (
            <button type="button" disabled={busy} onClick={() => void enable()}>
              تشغيل التنبيهات على الجهاز ده
            </button>
          )}
          <button type="button" disabled={busy || !status.devices.length} onClick={() => void test()}>
            ابعت تنبيه تجريبي
          </button>
          <span data-push-state>{onThisDevice ? 'مفعّلة على المتصفح ده' : 'مقفولة على المتصفح ده'}</span>
        </div>
      )}
      {note && (
        <p
          role="alert"
          style={{
            margin: '8px 0',
            padding: '10px 12px',
            borderRadius: 10,
            background: note.ok ? '#e4f6ec' : '#fde8e8',
            color: note.ok ? '#0d6b3c' : '#a11',
            fontWeight: 600,
          }}
        >
          {note.text}
        </p>
      )}
      <p className="note">
        الأجهزة المسجّلة: {status.devices.length} · آخر تنبيه اتبعت:{' '}
        {clock(status.devices[0]?.lastAttemptAt ?? status.devices[0]?.lastSeenAt ?? null)}
      </p>
      {status.devices.some((d) => d.lastError) && (
        <p className="note">آخر محاولة على جهاز فشلت: {status.devices.find((d) => d.lastError)?.lastError}</p>
      )}
    </>
  );
}
