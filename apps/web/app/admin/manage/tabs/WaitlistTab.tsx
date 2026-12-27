'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * «قايمة الانتظار» في لوحة الأدمن: المفتاح، والمدة، وعدد اللي يوصلهم الإشعار مع بعض، وكلام الإشعار، وكل المنتظرين.
 *
 * One screen for one feature he controls: the switch that turns it off, the number of minutes a time stays held, how many
 * people in line hear about one freed time at the same moment, and the words of the notification — with {clinic} {service}
 * {when} {minutes} filled in by the server. The list underneath is every waiting patient on the platform.
 */
type Settings = {
  enabled: boolean;
  notifyCount: number;
  pushTitleAr: string;
  pushBodyAr: string;
  offerMinutes: number;
  defaults: { enabled: boolean; notifyCount: number; pushTitleAr: string; pushBodyAr: string; offerMinutes: number };
  limits: {
    notifyCountMin: number;
    notifyCountMax: number;
    titleMax: number;
    bodyMax: number;
    offerMinutesMin: number;
    offerMinutesMax: number;
  };
  updatedAt: string | null;
};

type Row = {
  id: string;
  dayKey: string;
  patientName: string;
  patientPhone: string;
  status: string;
  clinicName: string;
  branchName: string;
  serviceName: string;
  doctorName: string | null;
  createdAt: string;
  lastOffer: { status: string; expiresAt: string; startsAt: string } | null;
};

const statusAr: Record<string, string> = {
  WAITING: 'مستني',
  OFFERED: 'اتعرض عليه',
  CLAIMED: 'خد الميعاد',
  EXPIRED: 'فاتت المدة',
  CANCELLED: 'شال نفسه',
};
const offerAr: Record<string, string> = { SENT: 'مستني رد', ACCEPTED: 'اتقبل', DECLINED: 'رفض', EXPIRED: 'انتهى', SUPERSEDED: 'خده غيره' };

export function WaitlistTab({
  call,
}: {
  call: (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; data: Record<string, unknown> }>;
}) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [status, setStatus] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Partial<Settings>>({});

  const load = useCallback(async () => {
    const [s, list] = await Promise.all([call('/manage/waitlist/settings'), call(`/manage/waitlist${status ? `?status=${status}` : ''}`)]);
    if (s.ok) setSettings(s.data as unknown as Settings);
    if (list.ok) setRows((list.data.items as Row[]) ?? []);
  }, [call, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setBusy(true);
    setMessage('');
    const body: Record<string, unknown> = {};
    for (const key of ['enabled', 'notifyCount', 'pushTitleAr', 'pushBodyAr', 'offerMinutes'] as const) {
      if (draft[key] !== undefined) body[key] = draft[key];
    }
    const res = await call('/manage/waitlist/settings', 'PATCH', body);
    setBusy(false);
    if (!res.ok) {
      setMessage((res.data as { message?: string }).message ?? 'مقدرناش نحفظ. راجع القيم وجرب تاني.');
      return;
    }
    setSettings(res.data as unknown as Settings);
    setDraft({});
    setMessage('اتحفظ.');
  };

  if (!settings) return <p className="loading-note">بنجهّز الإعدادات…</p>;
  const value = <K extends keyof Settings>(key: K): Settings[K] => (draft[key] ?? settings[key]) as Settings[K];

  return (
    <section className="admin-panel" aria-labelledby="wl-admin-h" data-admin-waitlist>
      <h2 id="wl-admin-h">قايمة الانتظار</h2>
      <p className="hint">
        المريض يقول «عايز أقرب ميعاد»، وأول ما حد يلغي يوصل إشعار على متصفح أول واحد في الدور. الإشعار مجاني تمامًا: نفس قناة إشعارات المتصفح
        اللي التذكيرات بتستخدمها، من غير واتساب ومن غير أي رسوم.
      </p>

      <label className="consent-agree" htmlFor="wl-enabled">
        <input
          id="wl-enabled"
          type="checkbox"
          checked={value('enabled')}
          onChange={(e) => setDraft((d) => ({ ...d, enabled: e.target.checked }))}
        />
        قايمة الانتظار شغالة على الموقع
      </label>

      <label htmlFor="wl-minutes">مدة تثبيت الميعاد للمريض (دقيقة)</label>
      <input
        id="wl-minutes"
        type="number"
        min={settings.limits.offerMinutesMin}
        max={settings.limits.offerMinutesMax}
        value={value('offerMinutes')}
        onChange={(e) => setDraft((d) => ({ ...d, offerMinutes: Number(e.target.value) }))}
      />
      <p className="hint">
        من {settings.limits.offerMinutesMin} لـ{settings.limits.offerMinutesMax} دقيقة. بعدها الميعاد بيروح للي بعده في القايمة، ولو مفيش حد
        بيرجع للحجز العادي. الرقم ده هو نفسه «مدة تثبيت الموعد» في «قواعد المنصة».
      </p>

      <label htmlFor="wl-count">عدد اللي يوصلهم الإشعار مع بعض</label>
      <input
        id="wl-count"
        type="number"
        min={settings.limits.notifyCountMin}
        max={settings.limits.notifyCountMax}
        value={value('notifyCount')}
        onChange={(e) => setDraft((d) => ({ ...d, notifyCount: Number(e.target.value) }))}
      />
      <p className="hint">أول واحد يرد بياخد الميعاد، والباقي بيرجعوا القايمة تلقائي.</p>

      <label htmlFor="wl-title">عنوان الإشعار</label>
      <input
        id="wl-title"
        maxLength={settings.limits.titleMax}
        value={value('pushTitleAr')}
        onChange={(e) => setDraft((d) => ({ ...d, pushTitleAr: e.target.value }))}
      />

      <label htmlFor="wl-body">نص الإشعار</label>
      <textarea
        id="wl-body"
        rows={3}
        maxLength={settings.limits.bodyMax}
        value={value('pushBodyAr')}
        onChange={(e) => setDraft((d) => ({ ...d, pushBodyAr: e.target.value }))}
      />
      <p className="hint">
        تقدر تستخدم {'{clinic}'} و{'{service}'} و{'{when}'} و{'{minutes}'}، والبرنامج بيحط مكانهم اسم العيادة والخدمة والميعاد والمدة.
      </p>

      {message ? (
        <p className="manage-message" role="status">
          {message}
        </p>
      ) : null}
      <button type="button" className="btn btn-brand" disabled={busy || !Object.keys(draft).length} onClick={() => void save()}>
        {busy ? 'بنحفظ…' : 'احفظ الإعدادات'}
      </button>

      <h3>المنتظرون</h3>
      <label htmlFor="wl-status">الحالة</label>
      <select id="wl-status" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="">الكل</option>
        <option value="WAITING">مستني</option>
        <option value="OFFERED">اتعرض عليه</option>
        <option value="CLAIMED">خد الميعاد</option>
        <option value="EXPIRED">فاتت المدة</option>
        <option value="CANCELLED">شال نفسه</option>
      </select>
      {rows.length === 0 ? (
        <p className="manage-message">مفيش صفوف بالحالة دي.</p>
      ) : (
        <ul className="staff-list">
          {rows.map((row) => (
            <li key={row.id} className="staff-row" data-waitlist-admin-row>
              <div>
                <strong>{row.patientName}</strong> · {row.clinicName} — {row.branchName} · {row.serviceName}
                {row.doctorName ? ` · ${row.doctorName}` : ''} · يوم {row.dayKey}
                <br />
                <span className="hint">
                  {statusAr[row.status] ?? row.status}
                  {row.lastOffer ? ` · آخر عرض: ${offerAr[row.lastOffer.status] ?? row.lastOffer.status}` : ''}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
