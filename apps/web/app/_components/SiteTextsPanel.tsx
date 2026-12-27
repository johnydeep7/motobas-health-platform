'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';
import { SEO_TEMPLATE_TOKENS } from '@motobas/contracts';
import { serverErrorText } from '../_lib/server-error';

/**
 * «النصوص»: every sentence on a page he can change, grouped by the page it lives on.
 *
 * One screen, because these are one decision: he reads the line as the visitor reads it, writes what he wants instead,
 * and the page shows it on the next visit. The shipped sentence stays under the field, so «رجّع الأصل» is always one
 * click away and nothing he types is the only copy of anything.
 *
 * A key is not editable. It is what his text is stored against, so the panel shows it small and fixed and edits only the
 * words.
 */
type Item = { key: string; label: string; defaultAr: string; textAr: string; isOverridden: boolean };
type Group = { group: string; labelAr: string; items: Item[] };
type Data = { groups: Group[]; totals?: { keys: number; overridden: number } };
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

const errOf = (data: unknown): string => serverErrorText(data, 'الحفظ فشل. جرّب تاني.');

export default function SiteTextsPanel({ call }: { call: Call }) {
  const [data, setData] = useState<Data | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [group, setGroup] = useState<string>('');
  const [query, setQuery] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const apply = useCallback((next: Data) => {
    setData(next);
    setDrafts(Object.fromEntries(next.groups.flatMap((row) => row.items.map((item) => [item.key, item.textAr]))));
  }, []);

  /** Read once, when the tab opens: a read on every render would wipe the confirmation and what he typed. */
  const read = useRef(false);
  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (read.current) return;
      read.current = true;
      setBusy(true);
      setErr('');
      const r = await call('/manage/texts', 'GET', undefined, signal);
      if (signal?.aborted) return;
      setBusy(false);
      if (!r.ok) {
        setErr('مقدرتش أجيب النصوص. جرّب تحديث الصفحة.');
        return;
      }
      apply(r.data as Data);
    },
    [call, apply],
  );

  useCancelledRead(load);

  const items = useMemo(() => {
    if (!data) return [] as Item[];
    const needle = query.trim();
    const rows = needle
      ? data.groups.flatMap((row) => row.items)
      : ((data.groups.find((row) => row.group === group) ?? data.groups[0])?.items ?? []);
    if (!needle) return rows;
    return rows.filter((item) => item.key.includes(needle) || item.textAr.includes(needle) || item.defaultAr.includes(needle));
  }, [data, group, query]);

  const changed = useMemo(() => {
    if (!data) return [] as Item[];
    return data.groups.flatMap((row) => row.items).filter((item) => (drafts[item.key] ?? '') !== item.textAr);
  }, [data, drafts]);

  async function save() {
    setMsg('');
    setErr('');
    if (!changed.length) {
      setMsg('مفيش تغيير عن اللي كان محفوظ.');
      return;
    }
    setSaving(true);
    const r = await call('/manage/texts', 'PATCH', {
      texts: changed.map((item) => ({ key: item.key, textAr: (drafts[item.key] ?? '').trim() })),
      reason: reason.trim() || undefined,
    });
    setSaving(false);
    if (!r.ok) {
      setErr(errOf(r.data));
      return;
    }
    apply(r.data as Data);
    setReason('');
    const count = (r.data as { changed?: number }).changed ?? 0;
    setMsg(count ? `اتحفظ. ${count} نص اتسجل في سجل المراجعة.` : 'مفيش تغيير عن اللي كان محفوظ.');
  }

  function reset(key: string, defaultAr: string) {
    setDrafts((current) => ({ ...current, [key]: defaultAr }));
  }

  if (busy) return <p className="manage-message">جاري تحميل النصوص...</p>;
  if (err && !data) return <p className="manage-message">{err}</p>;
  if (!data) return null;

  return (
    <div className="manage-panel" data-site-texts>
      <h2 className="panel-title">النصوص</h2>
      <p className="note">
        كل جملة ظاهرة للزائر على الصفحات دي بتتعدل من هنا، والصفحة بتعرض الجملة الجديدة على أول زيارة بعد الحفظ. النص الأصلي بيفضل تحت كل
        خانة، فتقدر ترجّعه في أي وقت — وتفريغ الخانة بيرجّعه لوحده.
      </p>

      <div className="form-group">
        <label>
          الصفحة
          <select value={group || data.groups[0]?.group || ''} onChange={(e) => setGroup(e.target.value)}>
            {data.groups.map((row) => (
              <option key={row.group} value={row.group}>
                {row.labelAr} ({row.items.length})
              </option>
            ))}
          </select>
        </label>
        <label>
          دوّر على نص أو مفتاح
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="مثال: عنوان الصفحة" />
        </label>
      </div>

      {(group || data.groups[0]?.group) === 'seo' && (
        <p className="note" data-text-tokens>
          الفراغات دي بتتملى لوحدها من بيانات الصفحة، وسيبها زي ما هي في مكانها:{' '}
          {SEO_TEMPLATE_TOKENS.map((token) => `${token.token} ${token.labelAr}`).join('، ')}.
        </p>
      )}

      {changed.length > 0 && (
        <p className="note" data-texts-changed>
          فيه {changed.length} نص متغيّر لسه ما اتحفظش.
        </p>
      )}

      {items.map((item) => (
        <div className="form-group" key={item.key} data-text-key={item.key}>
          <label>
            {item.label}
            <textarea
              value={drafts[item.key] ?? ''}
              rows={2}
              onChange={(e) => setDrafts((current) => ({ ...current, [item.key]: e.target.value }))}
              aria-label={item.label}
            />
          </label>
          <p className="note">
            الأصل: {item.defaultAr}
            {item.isOverridden && <span> — ده نص معدّل.</span>}
          </p>
          <button type="button" onClick={() => reset(item.key, item.defaultAr)}>
            رجّع الأصل
          </button>
        </div>
      ))}

      {items.length === 0 && <p className="note">مفيش نص مطابق للبحث.</p>}

      <label className="form-group">
        السبب (اختياري، بيتسجل مع كل نص في سجل المراجعة)
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
      </label>

      {err && <p className="error">{err}</p>}
      {msg && (
        <p className="ok" role="status">
          {msg}
        </p>
      )}
      <button type="button" className="admin-submit" disabled={saving} onClick={() => void save()}>
        {saving ? 'بيتحفظ…' : 'احفظ'}
      </button>
    </div>
  );
}
