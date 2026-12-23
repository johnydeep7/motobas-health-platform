'use client';

import { useCallback, useRef, useState } from 'react';
import { mediaBase } from '../_lib/media-base';
import { UndoToast, useDeferredDelete } from './UndoToast';
import { shrinkImage } from '../_lib/shrink-image';

type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;
export type UploadedPhoto = {
  id: string;
  url: string;
  byteSize?: number;
  width?: number | null;
  height?: number | null;
  isCover?: boolean;
  thumbUrl?: string | null;
};

/** The page's own copy, and the small copy a result card shows. Both are made in the browser before anything is sent. */
const MAX_EDGE = 1400;
const QUALITY = 0.72;
const CARD_EDGE = 480;
const CARD_QUALITY = 0.66;

/**
 * The photo strip on a facility's page: upload from the phone or the computer, see the thumbnails, pick the one the
 * search card shows, delete one. Used by the facility's own account and by the admin panel, so both control the same
 * photos.
 */
export default function PhotoUploader({
  call,
  base,
  photos,
  onChanged,
  hint,
}: {
  call: Call;
  base: string;
  photos: UploadedPhoto[];
  /** The parent keeps the list; it is re-read from the API after every change. */
  onChanged: (photos: UploadedPhoto[]) => void;
  hint?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const input = useRef<HTMLInputElement | null>(null);

  const reload = useCallback(async () => {
    const r = await call(base);
    if (r.ok) onChanged((Array.isArray(r.data) ? r.data : []) as UploadedPhoto[]);
  }, [call, base, onChanged]);

  async function upload(files: FileList | null) {
    if (!files || !files.length) {
      setMsg('');
      return;
    }
    setMsg('');
    setBusy(true);
    const failures: string[] = [];
    for (const file of Array.from(files).slice(0, 8)) {
      if (!/^image\//.test(file.type)) {
        failures.push(`${file.name}: مش صورة`);
        continue;
      }
      const full = await shrinkImage(file, MAX_EDGE, QUALITY);
      if (!full) {
        failures.push(`${file.name}: مش قادرين نقرأ الصورة`);
        continue;
      }
      // The card's copy is smaller on purpose; if it cannot be made the photo still uploads without one.
      const thumb = await shrinkImage(file, CARD_EDGE, CARD_QUALITY);
      const r = await call(base, 'POST', {
        data: full.data,
        mimeType: full.mimeType,
        width: full.width,
        height: full.height,
        ...(thumb ? { thumb: { data: thumb.data, mimeType: thumb.mimeType, width: thumb.width, height: thumb.height } } : {}),
      });
      if (!r.ok) {
        const body = r.data as { messageAr?: string; message?: string };
        failures.push(`${file.name}: ${body.messageAr ?? body.message ?? 'الرفع فشل'}`);
      }
    }
    await reload();
    setBusy(false);
    if (input.current) input.current.value = '';
    setMsg(failures.length ? `مش اترفع: ${failures.join(' · ')}` : 'اترفعت الصور.');
  }

  async function makeCover(photo: UploadedPhoto) {
    setBusy(true);
    setMsg('');
    const r = await call(`${base}/${photo.id}/cover`, 'POST');
    await reload();
    setBusy(false);
    setMsg(r.ok ? 'الصورة دي بقت الصورة الرئيسية اللي بتظهر في نتائج البحث.' : 'مقدرناش تحديد الصورة الرئيسية.');
  }

  // Deleting a photo is reversible by uploading it again, so it asks with a toast instead of a browser dialog:
  // the photo stays on the page, marked as waiting, and the request only goes when the toast closes.
  const { pending, ask, undo } = useDeferredDelete<string>({
    onRun: async (id) => {
      setBusy(true);
      setMsg('');
      const r = await call(`${base}/${id}`, 'DELETE');
      await reload();
      setBusy(false);
      if (r.ok) setMsg('اتحذفت الصورة.');
      return r.ok;
    },
    onError: (message) => setMsg(message),
  });

  return (
    <div>
      <label className="field-label" htmlFor="photo-input">
        صور المكان (لحد 8 صور)
      </label>
      {photos.length > 0 ? (
        <div className="photo-strip">
          {photos.map((p) => (
            <figure key={p.id} className={pending?.item === p.id ? 'is-pending' : undefined}>
              <img src={`${mediaBase}${p.thumbUrl ?? p.url}`} alt="صورة من المكان" loading="lazy" />
              {p.isCover && <figcaption className="photo-cover-badge">الصورة الرئيسية</figcaption>}
              {pending?.item === p.id && <figcaption className="photo-pending-badge">هتتشال بعد لحظات</figcaption>}
              <span className="photo-strip-actions">
                {!p.isCover && (
                  <button type="button" onClick={() => void makeCover(p)} disabled={busy}>
                    خليها الرئيسية
                  </button>
                )}
                <button type="button" onClick={() => ask(p.id, 'الصورة')} disabled={busy} aria-label="حذف الصورة">
                  حذف
                </button>
              </span>
            </figure>
          ))}
        </div>
      ) : (
        <p className="hint">لسه مفيش صور. ارفع صورة واجهة المكان أو الكشف أو الأجهزة، وهتظهر للناس على صفحة المكان.</p>
      )}
      <input
        id="photo-input"
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        disabled={busy}
        onChange={(e) => void upload(e.target.files)}
        style={{ marginTop: 8 }}
      />
      <p className="hint">
        {busy
          ? 'جاري الرفع...'
          : (hint ??
            'الصورة بتتصغّر تلقائي قبل الرفع، فمش بتاخد وقت ولا مساحة. الصورة الرئيسية هي اللي بتظهر في نتائج البحث وصفحات الأماكن.')}
      </p>
      {msg && <p role="status">{msg}</p>}
      <UndoToast pending={pending} onUndo={undo} />
    </div>
  );
}
