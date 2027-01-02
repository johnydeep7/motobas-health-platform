'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../../../_lib/api-client';
import { serverErrorText } from '../../../_lib/server-error';
import { arabicDigits } from '../../../_lib/digits';

const api = apiClient('/platform-admin/manage');

type Json = Record<string, unknown>;
type Item = {
  id: string;
  intervalDays: number;
  dueOn: string;
  state: 'SCHEDULED' | 'SENT' | 'CANCELLED';
  reference: string;
  clinicName: string;
  serviceName: string;
  noteAr: string | null;
};
type Settings = { defaultIntervalDays: number; minIntervalDays: number; maxIntervalDays: number; titleAr: string; bodyAr: string };

const dayLabel = (key: string) =>
  new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium' }).format(new Date(`${key}T00:00:00Z`));

/**
 * «متابعة المرضى»: every reminder the clinics put on a visit, and the numbers and words behind them.
 *
 * The owner can move a reminder to another day or cancel it with a reason, and writes the default interval, the range
 * the doctor's screen offers and the sentence the patient reads. The switch itself lives with the other switches and in
 * each clinic's file, like every other feature on the platform.
 */
export function FollowUpsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [status, setStatus] = useState('scheduled');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [reason, setReason] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    const [list, s] = await Promise.all([api(`/follow-ups?status=${status}`), api('/follow-up-settings')]);
    setLoading(false);
    if (!list.ok) {
      setMsg(serverErrorText(list.data as Json, 'مش قادرين نقرا المتابعات.'));
      return;
    }
    setItems(((list.data as { items?: Item[] }).items ?? []) as Item[]);
    if (s.ok) setSettings(s.data as Settings);
  }, [status, setMsg]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveSettings() {
    if (!settings) return;
    setBusy('settings');
    const r = await api('/follow-up-settings', 'PATCH', {
      defaultIntervalDays: Number(settings.defaultIntervalDays),
      minIntervalDays: Number(settings.minIntervalDays),
      maxIntervalDays: Number(settings.maxIntervalDays),
      titleAr: settings.titleAr,
      bodyAr: settings.bodyAr,
    });
    setBusy('');
    setMsg(r.ok ? 'اتحفظت أرقام ونص تذكير المتابعة.' : serverErrorText(r.data as Json, 'مش قادرين نحفظ.'));
    if (r.ok) await load();
  }

  async function reschedule(item: Item) {
    const days = Number(draft[item.id] ?? item.intervalDays);
    setBusy(item.id);
    const r = await api(`/follow-ups/${item.id}`, 'PATCH', { intervalDays: days });
    setBusy('');
    setMsg(r.ok ? 'اتغيّر ميعاد التذكير.' : serverErrorText(r.data as Json, 'مش قادرين نغيّر الميعاد.'));
    if (r.ok) await load();
  }

  async function cancel(item: Item) {
    setBusy(item.id);
    const r = await api(`/follow-ups/${item.id}`, 'PATCH', { cancel: true, ...(reason.trim() ? { reason: reason.trim() } : {}) });
    setBusy('');
    setMsg(r.ok ? 'اتلغى التذكير.' : serverErrorText(r.data as Json, 'مش قادرين نلغي.'));
    if (r.ok) await load();
  }

  return (
    <section className="card panel-card">
      <h2>متابعة المرضى</h2>
      <p className="note">
        الدكتور بيحدد بعد كام يوم على الزيارة اللي خلصت، والمريض بيوصله تذكير مجاني على إشعارات المتصفح. من هنا تحدد المدة الافتراضية وأقصر
        وأطول مدة ونص التذكير، وتشوف كل التذكيرات وتغيّر ميعادها أو تلغيها.
      </p>
      {settings ? (
        <div className="admin-form-grid">
          <label>
            المدة الافتراضية (يوم)
            <input
              type="number"
              min={1}
              max={365}
              value={settings.defaultIntervalDays}
              onChange={(e) => setSettings({ ...settings, defaultIntervalDays: Number(e.target.value) })}
            />
          </label>
          <label>
            أقصر مدة (يوم)
            <input
              type="number"
              min={1}
              max={365}
              value={settings.minIntervalDays}
              onChange={(e) => setSettings({ ...settings, minIntervalDays: Number(e.target.value) })}
            />
          </label>
          <label>
            أطول مدة (يوم)
            <input
              type="number"
              min={1}
              max={365}
              value={settings.maxIntervalDays}
              onChange={(e) => setSettings({ ...settings, maxIntervalDays: Number(e.target.value) })}
            />
          </label>
          <label>
            عنوان التذكير
            <input
              type="text"
              maxLength={120}
              value={settings.titleAr}
              onChange={(e) => setSettings({ ...settings, titleAr: e.target.value })}
            />
          </label>
          <label>
            نص التذكير ({'{clinic}'} و{'{service}'} و{'{days}'} بيتغيروا لوحدهم)
            <textarea
              rows={3}
              maxLength={400}
              value={settings.bodyAr}
              onChange={(e) => setSettings({ ...settings, bodyAr: e.target.value })}
            />
          </label>
          <button type="button" className="admin-submit" disabled={busy === 'settings'} onClick={() => void saveSettings()}>
            حفظ الأرقام والنص
          </button>
        </div>
      ) : null}

      <div className="result-meta" style={{ flexWrap: 'wrap' }}>
        {[
          ['scheduled', 'متسجّلة'],
          ['sent', 'اتبعتت'],
          ['cancelled', 'ملغية'],
        ].map(([key, label]) => (
          <button key={key} type="button" className={status === key ? 'chip on' : 'chip'} onClick={() => setStatus(key)}>
            {label}
          </button>
        ))}
      </div>

      {loading ? <p className="note">بنحمّل…</p> : null}
      {!loading && items.length === 0 ? <p className="note">مفيش تذكيرات في القسم ده.</p> : null}
      <div className="results-list">
        {items.map((item) => (
          <div className="member-card" key={item.id}>
            <div className="member-top">
              <strong>{item.clinicName}</strong>
              <span className="member-tag">{item.state === 'SENT' ? 'اتبعت' : item.state === 'CANCELLED' ? 'ملغي' : 'متسجّل'}</span>
            </div>
            <p className="note">
              {item.serviceName} · يوم {dayLabel(item.dueOn)} · بعد {arabicDigits(String(item.intervalDays))} يوم · حجز {item.reference}
            </p>
            {item.noteAr ? <p className="note">{item.noteAr}</p> : null}
            {item.state === 'SCHEDULED' ? (
              <div className="inline-actions">
                <input
                  type="number"
                  min={1}
                  max={365}
                  aria-label="بعد كام يوم"
                  value={draft[item.id] ?? String(item.intervalDays)}
                  onChange={(e) => setDraft({ ...draft, [item.id]: e.target.value })}
                />
                <button type="button" className="chip" disabled={busy === item.id} onClick={() => void reschedule(item)}>
                  تغيير الميعاد
                </button>
                <input
                  type="text"
                  maxLength={300}
                  aria-label="سبب الإلغاء"
                  placeholder="سبب الإلغاء (اختياري)"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <button type="button" className="chip" disabled={busy === item.id} onClick={() => void cancel(item)}>
                  إلغاء
                </button>
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
