'use client';

import { useCallback, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';

/**
 * The clinic's own switches over its reports.
 *
 * The owner's list is the ceiling: a report he switched off is shown here closed and labelled, and the clinic cannot
 * open it. Everything he left available the clinic may hide from its own screen — a small clinic that does not want to
 * look at a forecast, or a reception screen that should not show names, is a decision for the clinic, not a request to
 * the platform. What is hidden is hidden for this clinic only, and the numbers are never deleted.
 */
type Row = { key: string; label: string; locked: boolean };
type Reply = { hidden?: string[]; locked?: string[] };

const LABELS: Record<string, string> = {
  today: 'تقرير اليوم (أرقام اليوم)',
  todayList: 'قايمة حجوزات اليوم بالأسماء',
  stats: 'إحصائيات الفترة (الحجوزات والمرضى)',
  rates: 'نسب الإلغاء وعدم الحضور',
  peak: 'أوقات الزحمة (اليوم × الساعة)',
  services: 'الخدمات الأكثر حجزًا',
  forecast: 'توقع الأيام الجاية',
};

export default function ReportVisibilityPanel({ organizationId, canEdit }: { organizationId: string; canEdit: boolean }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [locked, setLocked] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const path = `/api/v1/bookings/organizations/${organizationId}/report-switches`;

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setErr('');
      try {
        const r = await fetch(path, { credentials: 'include', cache: 'no-store', signal });
        if (signal?.aborted) return;
        if (!r.ok) {
          setErr('مقدرتش أجيب إعدادات التقارير. جرّب تحديث الصفحة.');
          return;
        }
        const data = (await r.json()) as Reply;
        setHidden(Array.isArray(data.hidden) ? data.hidden : []);
        setLocked(Array.isArray(data.locked) ? data.locked : []);
      } catch {
        setErr('مقدرتش أجيب إعدادات التقارير. جرّب تحديث الصفحة.');
      } finally {
        if (!signal?.aborted) setBusy(false);
      }
    },
    [path],
  );

  useCancelledRead(load);

  async function save() {
    setMsg('');
    setErr('');
    setSaving(true);
    try {
      const r = await fetch(path, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ hidden }),
      });
      if (!r.ok) {
        const detail = (await r.json().catch(() => ({}))) as { message?: string | string[] };
        setErr(Array.isArray(detail.message) ? detail.message[0] : detail.message || 'الحفظ فشل. جرّب تاني.');
        return;
      }
      const data = (await r.json()) as Reply;
      setHidden(Array.isArray(data.hidden) ? data.hidden : []);
      setLocked(Array.isArray(data.locked) ? data.locked : []);
      setMsg('اتحفظ. التقارير اللي تظهر في شاشتك اتظبطت.');
    } catch {
      setErr('الحفظ فشل. جرّب تاني.');
    } finally {
      setSaving(false);
    }
  }

  const rows: Row[] = Object.entries(LABELS).map(([key, label]) => ({ key, label, locked: locked.includes(key) }));
  const isHidden = (key: string) => hidden.includes(key);
  const toggle = (key: string) => setHidden((list) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]));

  return (
    <div>
      <div className="section-heading">
        <h2>التقارير اللي تظهر ليك</h2>
        <span>تقدر تخفي تقرير من شاشتك انت، من غير ما تأثر على عيادة تانية</span>
      </div>
      {err && <p className="error">{err}</p>}
      {msg && <p className="ok">{msg}</p>}
      {busy ? (
        <p>بنحمّل…</p>
      ) : (
        <div className="manage-form">
          {rows.map((row) => (
            <label key={row.key} style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44, opacity: row.locked ? 0.55 : 1 }}>
              <input
                type="checkbox"
                checked={!isHidden(row.key) && !row.locked}
                disabled={row.locked || !canEdit}
                aria-label={`${row.label} ظاهر`}
                onChange={() => {
                  if (!row.locked && canEdit) toggle(row.key);
                }}
              />
              <span style={{ flex: 1 }}>{row.label}</span>
              {row.locked && <span style={{ color: 'var(--c-muted)', fontSize: 'var(--fs-micro)' }}>مقفول من إدارة ميعاد</span>}
            </label>
          ))}
          <p className="hint">اللي مقفول من الإدارة مش بيتفتح من هنا. واللي تخفيه بيختفي من شاشتك بس.</p>
          {canEdit && (
            <button type="button" disabled={saving} onClick={() => void save()}>
              {saving ? 'بيتحفظ…' : 'احفظ'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
