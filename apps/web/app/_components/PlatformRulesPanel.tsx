'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * «قواعد المنصة»: the numbers that used to be constants in the code.
 *
 * How many bookings one phone may hold, how long a request lives, when a reminder may go out, how long a session lasts:
 * every one of them is a field here, with its own range and the value the code shipped with, so moving one is a save
 * rather than a deploy. A save that would contradict itself (a window that ends before it starts) is refused by name,
 * and every number that moves is written to the change log with its before and after.
 */
type Rule = {
  key: string;
  label: string;
  hint: string | null;
  unit: string;
  clock: boolean;
  min: number;
  max: number;
  default: number;
  defaultClock: string | null;
  value: number;
  valueClock: string | null;
  isDefault: boolean;
};
type Payload = { values: Record<string, number>; rules: Rule[]; windowProblem?: string | null };
type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;

const errOf = (data: unknown): string => {
  const body = data as { message?: unknown } | null;
  const message = body?.message;
  if (Array.isArray(message)) return String(message[0] ?? 'الحفظ فشل.');
  return typeof message === 'string' && message ? message : 'الحفظ فشل. جرّب تاني.';
};

/** «09:05» → 545, and null for anything half-typed, so a broken clock never becomes midnight. */
const clockToMinute = (value: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
};

export default function PlatformRulesPanel({ call }: { call: Call }) {
  const [rules, setRules] = useState<Rule[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const read = useRef(false);

  const apply = useCallback((data: Payload) => {
    setRules(Array.isArray(data.rules) ? data.rules : []);
    setDraft(
      Object.fromEntries((data.rules ?? []).map((rule) => [rule.key, rule.clock ? (rule.valueClock ?? '') : String(rule.value ?? '')])),
    );
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setErr('');
    const r = await call('/manage/rules');
    setBusy(false);
    if (!r.ok) {
      setErr('مقدرتش أجيب قواعد المنصة. جرّب تحديث الصفحة.');
      return;
    }
    apply(r.data as Payload);
  }, [call, apply]);

  useEffect(() => {
    if (read.current) return;
    read.current = true;
    void load();
  }, [load]);

  async function save() {
    setMsg('');
    setErr('');
    const body: Record<string, unknown> = {};
    for (const rule of rules) {
      const raw = (draft[rule.key] ?? '').trim();
      // An empty field clears the number back to the value the code shipped with; a filled one is checked against the
      // same range the server enforces, so a save the API would refuse is refused here first.
      if (raw === '') {
        if (!rule.isDefault) body[rule.key] = null;
        continue;
      }
      const value = rule.clock ? clockToMinute(raw) : Number(raw);
      if (value === null || !Number.isFinite(value)) {
        setErr(`«${rule.label}»: اكتب ${rule.clock ? 'ساعة صحيحة بالشكل 09:05' : 'رقم صحيح'}.`);
        return;
      }
      if (value < rule.min || value > rule.max) {
        setErr(`«${rule.label}»: القيمة لازم تكون بين ${rule.min} و${rule.max}.`);
        return;
      }
      if (value !== rule.value) body[rule.key] = value;
    }
    if (!Object.keys(body).length) {
      setMsg('مفيش تغيير عن اللي محفوظ.');
      return;
    }
    setSaving(true);
    const r = await call('/manage/rules', 'PATCH', { ...body, reason: reason.trim() || undefined });
    setSaving(false);
    if (!r.ok) {
      setErr(errOf(r.data));
      return;
    }
    apply(r.data as Payload);
    setReason('');
    const changed = (r.data as { changed?: number }).changed ?? 0;
    setMsg(changed ? `اتحفظ. ${changed} قاعدة اتسجلت في سجل المراجعة.` : 'مفيش تغيير.');
  }

  return (
    <div>
      <div className="section-heading">
        <h2>قواعد المنصة</h2>
        <span>الأرقام اللي بتحكم الحجز والتذكيرات والجلسات — من هنا بدل ما تكون في الكود</span>
      </div>
      {err && <p className="error">{err}</p>}
      {msg && <p className="ok">{msg}</p>}
      {busy ? (
        <p>بنحمّل…</p>
      ) : (
        <div className="manage-form">
          {rules.map((rule) => (
            <div key={rule.key} data-rule={rule.key} style={{ marginBottom: 12 }}>
              <label htmlFor={`rule-${rule.key}`}>
                {rule.label}
                <span className="hint"> ({rule.unit})</span>
              </label>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  id={`rule-${rule.key}`}
                  type={rule.clock ? 'time' : 'number'}
                  inputMode={rule.clock ? undefined : 'numeric'}
                  min={rule.clock ? undefined : rule.min}
                  max={rule.clock ? undefined : rule.max}
                  step={rule.clock ? undefined : 1}
                  value={draft[rule.key] ?? ''}
                  placeholder={rule.clock ? (rule.defaultClock ?? '') : String(rule.default)}
                  onChange={(e) => setDraft((current) => ({ ...current, [rule.key]: e.target.value }))}
                  style={{ minWidth: rule.clock ? 140 : 120, padding: 6 }}
                />
                <span className="hint">
                  من {rule.min} لـ {rule.max} · الافتراضي {rule.clock ? rule.defaultClock : rule.default}
                  {rule.isDefault ? ' (شغال على الافتراضي)' : ' — سيبها فاضية ترجع للأصل'}
                </span>
              </div>
              {rule.hint && <span className="hint">{rule.hint}</span>}
            </div>
          ))}
          <label htmlFor="rules-reason">سبب التغيير</label>
          <input
            id="rules-reason"
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
            placeholder="اختياري، وبيتسجل في سجل المراجعة"
          />
          <p className="hint">كل رقم بيتغيّر بيتسجل لوحده: القيمة قبل وبعد، ومين غيّرها.</p>
          <button type="button" className="admin-submit" disabled={saving} onClick={() => void save()}>
            {saving ? 'بيتحفظ…' : 'احفظ القواعد'}
          </button>
        </div>
      )}
    </div>
  );
}
