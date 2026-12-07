'use client';

import { useCallback, useRef, useState } from 'react';
import { apiBase } from '../_lib/api-base';

type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;
export type UploadedPhoto = { id: string; url: string; byteSize?: number; width?: number | null; height?: number | null };

const MAX_EDGE = 1400;
const QUALITY = 0.72;

/**
 * Decodes the picked file. `createImageBitmap` is the fast path; older iOS Safari has no usable one, so the
 * image element is the fallback. Without it those phones would fail every upload.
 */
async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void } | null> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (bitmap) return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close?.() };
  const url = URL.createObjectURL(file);
  return await new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) });
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

/** Shrinks a picked photo in the browser, so a phone photo arrives as a few hundred kilobytes instead of 4 MB. */
async function shrink(file: File): Promise<{ data: string; width: number; height: number } | null> {
  const decoded = await decode(file);
  if (!decoded) return null;
  const scale = Math.min(1, MAX_EDGE / Math.max(decoded.width, decoded.height));
  const width = Math.max(1, Math.round(decoded.width * scale));
  const height = Math.max(1, Math.round(decoded.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) { decoded.release(); return null; }
  ctx.drawImage(decoded.source, 0, 0, width, height);
  decoded.release();
  const dataUrl = canvas.toDataURL('image/jpeg', QUALITY);
  if (!/^data:image\/jpeg;base64,./.test(dataUrl)) return null;
  return { data: dataUrl.replace(/^data:image\/jpeg;base64,/, ''), width, height };
}

/**
 * The photo strip on a facility's page: upload from the phone or the computer, see the thumbnails, delete one.
 * Used by the facility's own account and by the admin panel, so both control the same photos.
 */
export default function PhotoUploader({ call, base, photos, onChanged, hint }: {
  call: Call; base: string; photos: UploadedPhoto[];
  /** The parent keeps the list; it is re-read from the API after every change. */
  onChanged: (photos: UploadedPhoto[]) => void; hint?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const input = useRef<HTMLInputElement | null>(null);

  const reload = useCallback(async () => {
    const r = await call(base);
    if (r.ok) onChanged((Array.isArray(r.data) ? r.data : []) as UploadedPhoto[]);
  }, [call, base, onChanged]);

  async function upload(files: FileList | null) {
    if (!files || !files.length) return;
    setMsg(''); setBusy(true);
    const failures: string[] = [];
    for (const file of Array.from(files).slice(0, 8)) {
      if (!/^image\//.test(file.type)) { failures.push(`${file.name}: مش صورة`); continue; }
      const shrunk = await shrink(file);
      if (!shrunk) { failures.push(`${file.name}: مش قادرين نقرأ الصورة`); continue; }
      const r = await call(base, 'POST', { data: shrunk.data, mimeType: 'image/jpeg', width: shrunk.width, height: shrunk.height });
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

  async function remove(photo: UploadedPhoto) {
    if (!window.confirm('تحذف الصورة دي من صفحة المكان؟')) return;
    setBusy(true); setMsg('');
    const r = await call(`${base}/${photo.id}`, 'DELETE');
    await reload();
    setBusy(false);
    setMsg(r.ok ? 'اتحذفت الصورة.' : 'تعذر حذف الصورة.');
  }

  return <div>
    <label className="field-label" htmlFor="photo-input">صور المكان (لحد 8 صور)</label>
    {photos.length > 0
      ? <div className="photo-strip">{photos.map((p) => <figure key={p.id}>
          <img src={`${apiBase}${p.url}`} alt="صورة من المكان" loading="lazy" />
          <button type="button" onClick={() => void remove(p)} disabled={busy} aria-label="حذف الصورة">حذف</button>
        </figure>)}</div>
      : <p className="hint">لسه مفيش صور. ارفع صورة واجهة المكان أو الكشف أو الأجهزة، وهتظهر للناس على صفحة المكان.</p>}
    <input id="photo-input" ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy}
      onChange={(e) => void upload(e.target.files)} style={{ marginTop: 8 }} />
    <p className="hint">{busy ? 'جاري الرفع...' : (hint ?? 'الصورة بتتصغّر تلقائي قبل الرفع، فمش بتاخد وقت ولا مساحة.')}</p>
    {msg && <p role="status">{msg}</p>}
  </div>;
}
