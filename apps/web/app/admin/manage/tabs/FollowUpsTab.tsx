'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, errOf } from '../shared';
import type { Json } from '../types';

/**
 * «متابعة المرضى»: the follow-up reminders, from his side.
 *
 * Two things live here and nowhere else: the numbers and the words (the default interval, the shortest and the longest,
 * and the sentence the patient reads), and the list of every reminder that is scheduled, went out or was cancelled —
 * so a reminder that did not go out is visible instead of being a promise nobody can check.
 */
type Settings = { defaultIntervalDays: number; minIntervalDays: number; maxIntervalDays: number; titleAr: string; bodyAr: string };
type Row = {
  id: string;
  reference: string;
  patientName: string;
  clinicName: string;
  serviceName: string;
  intervalDays: number;
  dueOn: string;
  sentAt: string | null;
  cancelledAt: string | null;
  state: 'SCHEDULED' | 'SENT' | 'CANCELLED';
  noteAr: string | null;
};
const STATE_AR: Record<Row['state'], string> = { SCHEDULED: 'متجدول', SENT: 'اتبعت', CANCELLED: 'ملغي' };

export function FollowUpsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [status, setStatus] = useState<'scheduled' | 'sent' | 'cancelled' | 'all'>('scheduled');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [s, l] = await Promise.all([api('/manage/follow-up-settings'), api(`/manage/follow-ups?status=${status}`)]);
    if (s.ok)
      setSettings(
        (s.data as { defaultIntervalDays: number; minIntervalDays: number; maxIntervalDays: number; titleAr: string; bodyAr: string }) ??
          null,
      );
    if (l.ok) setRows(((l.data as { items?: Row[] }).items ?? []) as Row[]);
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    if (!settings) return;
    setBusy(true);
    const r = await api('/manage/follow-up-settings', 'PATCH', settings);
    setBusy(false);
    setMsg(r.ok ? 'اتحفظت إعدادات المتابعة.' : errOf(r.data as Json));
    if (r.ok) await load();
  }

  async function cancel(row: Row) {
    const reason = window.prompt(`سبب إلغاء تذكير ${row.patientName}؟`) ?? '';
    const r = await api(`/manage/follow-ups/${row.id}`, 'PATCH', { cancel: true, reason });
    setMsg(r.ok ? 'اتلغى التذكير.' : errOf(r.data as Json));
    await load();
  }

  async function move(row: Row) {
    const value = window.prompt(`بعد كام يوم من الزيارة؟ (الحالي ${row.intervalDays})`, String(row.intervalDays));
    if (value === null) return;
    const r = await api(`/manage/follow-ups/${row.id}`, 'PATCH', { intervalDays: Number(value) });
    setMsg(r.ok ? 'اتغيّر ميعاد التذكير.' : errOf(r.data as Json));
    await load();
  }

  return (
    <>
      <h2>تذكير المتابعة</h2>
      <p className="note">
        الدكتور بعد ما يقفل الزيارة بيحدد إن المريض محتاج متابعة بعد كام يوم، والتذكير بيتبعت على المتصفح مجانًا يوم الميعاد. المفتاح نفسه في
        «المفاتيح والمساحات».
      </p>
      {settings && (
        <div className="manage-panel">
          <label className="field-inline">
            <span>المدة الافتراضية (يوم)</span>
            <input
              type="number"
              min={settings.minIntervalDays}
              max={settings.maxIntervalDays}
              value={settings.defaultIntervalDays}
              onChange={(e) => setSettings({ ...settings, defaultIntervalDays: Number(e.target.value) })}
            />
          </label>
          <label className="field-inline">
            <span>أقصر مدة (يوم)</span>
            <input
              type="number"
              min={1}
              max={365}
              value={settings.minIntervalDays}
              onChange={(e) => setSettings({ ...settings, minIntervalDays: Number(e.target.value) })}
            />
          </label>
          <label className="field-inline">
            <span>أطول مدة (يوم)</span>
            <input
              type="number"
              min={1}
              max={365}
              value={settings.maxIntervalDays}
              onChange={(e) => setSettings({ ...settings, maxIntervalDays: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">عنوان التذكير</label>
          <input value={settings.titleAr} maxLength={120} onChange={(e) => setSettings({ ...settings, titleAr: e.target.value })} />
          <label className="field-label">نص التذكير</label>
          <textarea
            className="field-area"
            rows={2}
            maxLength={400}
            value={settings.bodyAr}
            onChange={(e) => setSettings({ ...settings, bodyAr: e.target.value })}
          />
          <p className="note">
            بيتحط مكان {'{clinic}'} اسم العيادة، و{'{service}'} اسم الخدمة، و{'{days}'} عدد الأيام.
          </p>
          <button type="button" className="btn btn-brand" disabled={busy} onClick={() => void save()}>
            حفظ
          </button>
        </div>
      )}

      <div className="section-heading">
        <h3>المتابعات</h3>
        <select value={status} aria-label="حالة المتابعة" onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="scheduled">متجدولة</option>
          <option value="sent">اتبعت</option>
          <option value="cancelled">ملغية</option>
          <option value="all">الكل</option>
        </select>
      </div>
      {rows.length === 0 ? (
        <p className="note">مفيش متابعات في الحالة دي.</p>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'start' }}>المريض</th>
              <th style={{ textAlign: 'start' }}>المكان</th>
              <th style={{ textAlign: 'start' }}>الخدمة</th>
              <th style={{ textAlign: 'start' }}>بعد</th>
              <th style={{ textAlign: 'start' }}>يوم التذكير</th>
              <th style={{ textAlign: 'start' }}>الحالة</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  {row.patientName} <span className="note">{row.reference}</span>
                </td>
                <td>{row.clinicName}</td>
                <td>{row.serviceName}</td>
                <td>{row.intervalDays} يوم</td>
                <td>{row.dueOn}</td>
                <td>{STATE_AR[row.state]}</td>
                <td>
                  {row.state !== 'CANCELLED' && (
                    <span className="inline-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void move(row)}>
                        غيّر الميعاد
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void cancel(row)}>
                        إلغاء
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
