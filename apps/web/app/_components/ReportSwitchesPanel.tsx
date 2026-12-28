'use client';

import { useCallback, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';

/**
 * «تقارير المؤسسة»: which reports a clinic's own screen shows, and for whom.
 *
 * «يطبّق على» is the whole idea: «كل المؤسسات» closes a report for every clinic at once, and a named clinic closes it
 * for that clinic alone. Either way it is the ceiling — a clinic cannot open a report closed here — and a clinic can
 * still hide from itself anything left open. Nothing is deleted, and every save is audited.
 */
type Key = { key: string; label: string };
type Org = { id: string; name: string };
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

export default function ReportSwitchesPanel({ call }: { call: Call }) {
  const [keys, setKeys] = useState<Key[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [target, setTarget] = useState('');
  const [hidden, setHidden] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const path = target ? `/manage/report-switches/organization/${target}` : '/manage/report-switches';

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setErr('');
      setMsg('');
      const r = await call(path, 'GET', undefined, signal);
      if (signal?.aborted) return;
      setBusy(false);
      if (!r.ok) {
        setErr('مقدرتش أجيب قايمة التقارير. جرّب تحديث الصفحة.');
        return;
      }
      const data = r.data as { keys?: Key[]; hidden?: string[] };
      if (Array.isArray(data.keys) && data.keys.length) setKeys(data.keys);
      setHidden(Array.isArray(data.hidden) ? data.hidden : []);
    },
    [path, call],
  );

  useCancelledRead(load);

  const loadOrgs = useCallback(
    async (signal?: AbortSignal) => {
      const r = await call('/manage/organizations', 'GET', undefined, signal);
      if (signal?.aborted) return;
      if (r.ok && Array.isArray(r.data)) setOrgs((r.data as { id: string; name: string }[]).map((o) => ({ id: o.id, name: o.name })));
    },
    [call],
  );
  useCancelledRead(loadOrgs);

  const toggle = (key: string) => setHidden((rows) => (rows.includes(key) ? rows.filter((k) => k !== key) : [...rows, key]));

  async function save() {
    setMsg('');
    setErr('');
    setSaving(true);
    const r = await call(path, 'PATCH', { hidden });
    setSaving(false);
    if (!r.ok) {
      setErr('الحفظ فشل. جرّب تاني.');
      return;
    }
    const data = r.data as { hidden?: string[] };
    if (Array.isArray(data.hidden)) setHidden(data.hidden);
    setMsg(target ? 'اتحفظ. التقارير دي مقفولة على المكان ده بس.' : 'اتحفظ. التقارير دي مقفولة على كل المؤسسات.');
  }

  const targetName = orgs.find((o) => o.id === target)?.name;

  return (
    <div>
      <div className="section-heading">
        <h2>تقارير المؤسسة</h2>
        <span>اللي تقفله هنا مفيش عيادة تقدر تظهره، والعيادة تقدر تخفي كمان اللي انت سايبه</span>
      </div>
      {err && <p className="error">{err}</p>}
      {msg && <p className="ok">{msg}</p>}
      <div className="manage-form">
        <label htmlFor="report-target">يطبّق على</label>
        <select id="report-target" value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="">كل المؤسسات</option>
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <p className="hint">
          {target ? `بتظبط تقارير «${targetName ?? ''}» لوحدها.` : 'بتظبط كل المؤسسات. لو عايز مكان واحد، اختاره من القايمة.'}
        </p>
        {busy ? (
          <p>بنحمّل…</p>
        ) : (
          <>
            {keys.map((item) => (
              <label key={item.key} style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44 }}>
                <input
                  type="checkbox"
                  checked={!hidden.includes(item.key)}
                  aria-label={`${item.label} ظاهر`}
                  onChange={() => toggle(item.key)}
                />
                <span>{item.label}</span>
              </label>
            ))}
            <button type="button" disabled={saving} onClick={() => void save()}>
              {saving ? 'بيتحفظ…' : 'احفظ'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
