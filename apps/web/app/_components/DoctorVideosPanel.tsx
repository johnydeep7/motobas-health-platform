'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * «فيديوهات الأطباء» — the one editor both surfaces use: the doctor's own screen and the admin panel. The caller
 * passes the path its session can reach and the fetch helper it already has, so a doctor edits his own list and the
 * owner edits any doctor's, and neither screen grows a second copy of these rules.
 *
 * Only a YouTube link is stored. The platform runs on free hosting with no file storage, so an upload would land in
 * the database or vanish on a restart; a link keeps the page light and the video where it already lives.
 */

export type DoctorVideoItem = {
  id: string;
  videoId: string;
  titleAr: string | null;
  position: number;
  isVisible: boolean;
  posterUrl: string;
  watchUrl: string;
};

type Result = { ok: boolean; data: unknown };
type Call = (path: string, method?: string, body?: unknown, signal?: AbortSignal) => Promise<Result>;

const messageOf = (data: unknown, fallback: string) => {
  const raw = (data ?? {}) as { messageAr?: unknown; message?: unknown };
  if (typeof raw.messageAr === 'string' && raw.messageAr.trim()) return raw.messageAr;
  if (typeof raw.message === 'string' && raw.message.trim()) return raw.message;
  if (Array.isArray(raw.message) && typeof raw.message[0] === 'string') return raw.message[0];
  return fallback;
};

export default function DoctorVideosPanel({ path, call, onChanged }: { path: string; call: Call; onChanged?: () => void }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<DoctorVideoItem[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [max, setMax] = useState(6);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setError('');
      try {
        const result = await call(path, 'GET', undefined, signal);
        if (signal?.aborted) return;
        if (!result.ok) {
          setError(messageOf(result.data, 'تعذّر تحميل الفيديوهات. جرّب مرة تانية.'));
          return;
        }
        const data = result.data as { enabled?: boolean; max?: number; items?: DoctorVideoItem[] };
        const rows = data.items ?? [];
        setItems(rows);
        setEnabled(data.enabled !== false);
        setMax(data.max ?? 6);
        setTitles(Object.fromEntries(rows.map((row) => [row.id, row.titleAr ?? ''])));
      } catch {
        setError('تعذّر تحميل الفيديوهات. جرّب مرة تانية.');
      } finally {
        if (!signal?.aborted) setBusy(false);
      }
    },
    [call, path, open],
  );

  // The editor reads when he opens it, not when the page loads: the read belongs to that open.
  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const apply = async (result: Result, okMessage: string, reload = true) => {
    if (!result.ok) {
      setError(messageOf(result.data, 'العملية فشلت. جرّب تاني.'));
      return false;
    }
    setError('');
    setStatus(okMessage);
    onChanged?.();
    if (reload) await load();
    return true;
  };

  const add = async () => {
    if (busy || !url.trim()) return;
    setBusy(true);
    setStatus('');
    const done = await apply(await call(path, 'POST', { url, titleAr: title || undefined }), 'اتضاف الفيديو.');
    setBusy(false);
    if (done) {
      setUrl('');
      setTitle('');
    }
  };

  const saveTitle = async (item: DoctorVideoItem) => {
    setBusy(true);
    setStatus('');
    await apply(await call(`${path}/${item.id}`, 'PATCH', { titleAr: titles[item.id] ?? '' }), 'اتحفظ عنوان الفيديو.');
    setBusy(false);
  };

  const toggle = async (item: DoctorVideoItem) => {
    setBusy(true);
    setStatus('');
    await apply(
      await call(`${path}/${item.id}`, 'PATCH', { isVisible: !item.isVisible }),
      item.isVisible ? 'الفيديو بقى مخفي عن المرضى.' : 'الفيديو بقى ظاهر للمرضى.',
    );
    setBusy(false);
  };

  /** The whole order is saved at once, so a move never leaves two videos on the same step. */
  const move = async (index: number, delta: number) => {
    const next = index + delta;
    if (next < 0 || next >= items.length || busy) return;
    const reordered = [...items];
    [reordered[index], reordered[next]] = [reordered[next], reordered[index]];
    setItems(reordered);
    setBusy(true);
    setStatus('');
    await apply(await call(`${path}/order`, 'PUT', { ids: reordered.map((row) => row.id) }), 'اتحفظ الترتيب.');
    setBusy(false);
  };

  const remove = async (item: DoctorVideoItem) => {
    setBusy(true);
    setStatus('');
    await apply(await call(`${path}/${item.id}`, 'DELETE'), 'اتحذف الفيديو.');
    setConfirming('');
    setBusy(false);
  };

  if (!open)
    return (
      <div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
          فيديوهات الطبيب
        </button>
      </div>
    );

  return (
    <section className="manage-panel" aria-label="فيديوهات الطبيب">
      <h3 style={{ marginBlock: 4 }}>فيديوهات الطبيب</h3>
      <p className="note">
        لينك يوتيوب بس: الصفحة بتعرض صورة معاينة وزر تشغيل، ومش بتحمّل أي حاجة من يوتيوب غير لما المريض يدوس تشغيل. أقصى عدد {max} فيديوهات.
      </p>
      {!enabled && <p className="note">مفتاح «فيديوهات الأطباء» مقفول، فالفيديوهات دي مش ظاهرة للمرضى لحد ما صاحب المنصة يفتحه.</p>}
      {error && (
        <p role="alert" className="note" style={{ color: '#b3261e' }}>
          {error}
        </p>
      )}
      {status && <p className="note">{status}</p>}

      <div className="inline-actions" style={{ gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
        <label className="admin-field">
          <span>لينك الفيديو من يوتيوب</span>
          <input
            aria-label="لينك الفيديو من يوتيوب"
            dir="ltr"
            placeholder="https://www.youtube.com/watch?v=..."
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            style={{ padding: 8, minWidth: 260 }}
          />
        </label>
        <label className="admin-field">
          <span>عنوان قصير (اختياري)</span>
          <input
            aria-label="عنوان الفيديو"
            placeholder="مثال: كلمة عن العيادة"
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            style={{ padding: 8 }}
          />
        </label>
        <button type="button" className="btn btn-brand btn-sm" onClick={() => void add()} disabled={busy || !url.trim()}>
          {busy ? 'جارٍ الحفظ…' : 'إضافة فيديو'}
        </button>
      </div>

      {items.length === 0 ? (
        <p className="note">لسه مفيش فيديوهات.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 10 }}>
          {items.map((item, index) => (
            <li
              key={item.id}
              style={{
                display: 'flex',
                gap: 10,
                flexWrap: 'wrap',
                alignItems: 'center',
                border: '1px solid var(--c-line)',
                borderRadius: 12,
                padding: 10,
              }}
            >
              <img src={item.posterUrl} alt="" width={96} height={54} loading="lazy" style={{ borderRadius: 8, objectFit: 'cover' }} />
              <input
                aria-label={`عنوان الفيديو ${index + 1}`}
                value={titles[item.id] ?? ''}
                maxLength={120}
                onChange={(e) => setTitles({ ...titles, [item.id]: e.target.value })}
                style={{ padding: 8, minWidth: 180, flex: 1 }}
              />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void saveTitle(item)} disabled={busy}>
                حفظ العنوان
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void toggle(item)} disabled={busy}>
                {item.isVisible ? 'إخفاء عن المرضى' : 'إظهار للمرضى'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label={`حرّك الفيديو ${index + 1} لفوق`}
                onClick={() => void move(index, -1)}
                disabled={busy || index === 0}
              >
                ↑
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label={`حرّك الفيديو ${index + 1} لتحت`}
                onClick={() => void move(index, 1)}
                disabled={busy || index === items.length - 1}
              >
                ↓
              </button>
              {confirming === item.id ? (
                <>
                  <button type="button" className="danger-button" onClick={() => void remove(item)} disabled={busy}>
                    تأكيد الحذف
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirming('')} disabled={busy}>
                    إلغاء
                  </button>
                </>
              ) : (
                <button type="button" className="danger-button" onClick={() => setConfirming(item.id)} disabled={busy}>
                  حذف
                </button>
              )}
              <a className="btn-link" href={item.watchUrl} target="_blank" rel="noreferrer noopener">
                افتح على يوتيوب
              </a>
              <span className="note">{item.isVisible ? 'ظاهر' : 'مخفي'}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
