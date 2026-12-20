'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * «تقارير المؤسسة»: which reports a clinic's own screen shows.
 *
 * Every block the clinic sees today is listed with its switch, on by default. Switching one off hides it on every
 * clinic's screen on the next visit and keeps the report itself — nothing is deleted, and switching it back on restores
 * it. The owner decides what a clinic is shown; the clinic's numbers are untouched either way.
 */
type Key = { key: string; label: string };
type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;

export default function ReportSwitchesPanel({ call }: { call: Call }) {
  const [keys, setKeys] = useState<Key[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setBusy(true); setErr('');
    const r = await call('/manage/report-switches');
    setBusy(false);
    if (!r.ok) { setErr('مقدرتش أجيب قايمة التقارير. جرّب تحديث الصفحة.'); return; }
    const data = r.data as { keys?: Key[]; hidden?: string[] };
    setKeys(Array.isArray(data.keys) ? data.keys : []);
    setHidden(Array.isArray(data.hidden) ? data.hidden : []);
  }, [call]);

  useEffect(() => { void load(); }, [load]);

  const toggle = (key: string) => setHidden((rows) => (rows.includes(key) ? rows.filter((k) => k !== key) : [...rows, key]));

  async function save() {
    setMsg(''); setErr(''); setSaving(true);
    const r = await call('/manage/report-switches', 'PATCH', { hidden });
    setSaving(false);
    if (!r.ok) { setErr('الحفظ فشل. جرّب تاني.'); return; }
    const data = r.data as { hidden?: string[] };
    if (Array.isArray(data.hidden)) setHidden(data.hidden);
    setMsg('اتحفظ. التقارير اللي تظهر للعيادة اتظبطت.');
  }

  return <div>
    <div className="section-heading">
      <h2>تقارير المؤسسة</h2>
      <span>اللي تشيله هنا بيختفي من شاشة العيادة، والأرقام نفسها مش بتتمسح</span>
    </div>
    {err && <p className="error">{err}</p>}
    {msg && <p className="ok">{msg}</p>}
    {busy ? <p>بنحمّل…</p> : <div className="manage-form">
      {keys.map((item) => <label key={item.key} style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44 }}>
        <input type="checkbox" checked={!hidden.includes(item.key)} aria-label={`${item.label} ظاهر`} onChange={() => toggle(item.key)} />
        <span>{item.label}</span>
      </label>)}
      <p className="hint">المفتاح المفتوح معناه إن التقرير ظاهر للعيادة. القايمة دي بتتطبق على كل المؤسسات.</p>
      <button type="button" disabled={saving} onClick={() => void save()}>{saving ? 'بيتحفظ…' : 'احفظ'}</button>
    </div>}
  </div>;
}
