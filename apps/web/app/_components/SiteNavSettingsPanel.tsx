'use client';

import { useCallback, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';

/**
 * The header's links, written by him.
 *
 * Four items, each with a word, a place in the row and a switch. Moving one up or down is the order the header draws;
 * switching one off takes it out of the header without losing the word he wrote, so he can put it back the same day.
 * The destination of each item is a page of the site and is shown beside it, so nothing here can point nowhere.
 */
type Item = { id: string; label: string; enabled: boolean; href: string; title: string };
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

export default function SiteNavSettingsPanel({ call }: { call: Call }) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setErr('');
      const r = await call('/manage/site-nav', 'GET', undefined, signal);
      if (signal?.aborted) return;
      setBusy(false);
      if (!r.ok) {
        setErr('مقدرتش أجيب روابط الناف بار. جرّب تحديث الصفحة.');
        return;
      }
      const data = r.data as { items?: Item[] };
      setItems(Array.isArray(data.items) ? data.items : []);
    },
    [call],
  );

  useCancelledRead(load);

  const move = (index: number, delta: number) =>
    setItems((rows) => {
      const next = [...rows];
      const target = index + delta;
      if (target < 0 || target >= next.length) return rows;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  async function save() {
    setMsg('');
    setErr('');
    setSaving(true);
    const r = await call('/manage/site-nav', 'PATCH', {
      items: items.map((item) => ({ id: item.id, label: item.label.trim(), enabled: item.enabled })),
    });
    setSaving(false);
    if (!r.ok) {
      setErr(
        r.status === 400 ? 'فيه خانة مش مظبوطة: الاسم لازم يكون من حرف لـ ٢٤ حرف، وسيب عنصر واحد ظاهر على الأقل.' : 'الحفظ فشل. جرّب تاني.',
      );
      return;
    }
    const saved = r.data as { items?: Item[] };
    if (Array.isArray(saved.items)) setItems(saved.items);
    setMsg('اتحفظ. الناف بار بقى بالترتيب ده على كل صفحات الموقع.');
  }

  return (
    <div>
      <div className="section-heading">
        <h2>روابط الناف بار</h2>
        <span>الاسم والترتيب والتشغيل من هنا، مش من الكود</span>
      </div>
      {err && <p className="error">{err}</p>}
      {msg && <p className="ok">{msg}</p>}
      {busy ? (
        <p>بنحمّل…</p>
      ) : (
        <div className="manage-form">
          {items.map((item, i) => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                flexWrap: 'wrap',
                paddingBlock: 6,
                borderBlockEnd: '1px solid var(--c-line)',
              }}
            >
              <span aria-hidden="true" style={{ width: 22, textAlign: 'center', fontWeight: 700, color: 'var(--c-muted)' }}>
                {i + 1}
              </span>
              <input
                aria-label={`اسم العنصر ${item.title}`}
                value={item.label}
                maxLength={24}
                onChange={(e) => setItems((rows) => rows.map((row, idx) => (idx === i ? { ...row, label: e.target.value } : row)))}
                style={{ flex: '1 1 140px' }}
              />
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 'var(--fs-small)' }}>
                <input
                  type="checkbox"
                  checked={item.enabled}
                  onChange={(e) => setItems((rows) => rows.map((row, idx) => (idx === i ? { ...row, enabled: e.target.checked } : row)))}
                />
                ظاهر
              </label>
              <button type="button" aria-label={`قدّم ${item.title}`} disabled={i === 0} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button type="button" aria-label={`أخّر ${item.title}`} disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                ↓
              </button>
              <span dir="ltr" style={{ fontSize: 'var(--fs-micro)', color: 'var(--c-muted)' }}>
                {item.href === '#contact' ? 'قائمة التواصل' : item.href}
              </span>
            </div>
          ))}
          <p className="hint">«تواصل» بيفتح قائمة القنوات اللي تحت، مش صفحة. والباقي بيفتح صفحات الموقع نفسه.</p>
          <button type="button" disabled={saving} onClick={() => void save()}>
            {saving ? 'بيتحفظ…' : 'احفظ ترتيب الناف بار'}
          </button>
        </div>
      )}
    </div>
  );
}
