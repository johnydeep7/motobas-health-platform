'use client';

import { useCallback, useRef, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';
import { serverErrorText } from '../_lib/server-error';
import { shrinkImage } from '../_lib/shrink-image';
import { arabicDigits } from '../_lib/digits';

type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: Record<string, unknown> }>;

type AttachmentItem = {
  id: string;
  kind: string;
  kindAr: string;
  titleAr: string | null;
  fileName: string;
  mimeType: string;
  byteSize: number;
  createdAt: string;
};

type Panel = {
  enabled?: boolean;
  canFile?: boolean;
  consent?: { version: string; channel: string; acceptedAt: string } | null;
  consentText?: { version: string; title: string; points: string[] };
  maxFiles?: number;
  maxBytes?: number;
  kinds?: { key: string; labelAr: string }[];
  items?: AttachmentItem[];
};

/** A phone photo of a prescription is compressed before it is sent; a lab PDF goes as it is, under the server's cap. */
const MAX_EDGE = 1600;
const QUALITY = 0.8;

const kb = (bytes: number) => `${arabicDigits(String(Math.max(1, Math.round(bytes / 1024))))} ك.ب`;
const day = (iso: string) => new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'short' }).format(new Date(iso));

const readAsBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? '').split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('read failed'));
    reader.readAsDataURL(file);
  });

/**
 * «مرفقات الزيارة» on the clinic's own screen: the prescription, the lab result and the scan filed against one visit.
 *
 * The files are private: the server answers only the clinic that filed them, and the patient reads their own from the
 * manage page with the booking's code. There is no link to copy, because there is no URL to copy — every download is a
 * request the server checks and answers with the bytes.
 */
export default function VisitAttachmentsPanel({
  call,
  base,
  onClose,
}: {
  call: Call;
  /** `/organizations/:id/branches/:id/bookings/:id/attachments` */
  base: string;
  onClose: () => void;
}) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [consented, setConsented] = useState(false);
  const [kind, setKind] = useState('PRESCRIPTION');
  const [title, setTitle] = useState('');
  const [removing, setRemoving] = useState('');
  const [reason, setReason] = useState('');
  const input = useRef<HTMLInputElement | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const r = await call(base, 'GET', undefined, signal);
      if (signal?.aborted) return;
      setLoading(false);
      if (!r.ok) {
        setMsg(serverErrorText(r.data, 'مش قادرين نفتح المرفقات دلوقتي.'));
        setPanel(null);
        return;
      }
      setPanel(r.data as Panel);
    },
    [call, base],
  );

  useCancelledRead(load);

  async function upload(files: FileList | null) {
    if (!files || !files.length) return;
    setMsg('');
    setBusy(true);
    try {
      for (const file of Array.from(files)) {
        let data: string;
        if (/^image\//.test(file.type)) {
          const shrunk = await shrinkImage(file, MAX_EDGE, QUALITY);
          data = shrunk?.data ?? (await readAsBase64(file));
        } else {
          data = await readAsBase64(file);
        }
        const r = await call(base, 'POST', {
          data,
          fileName: file.name.slice(0, 180),
          ...(title.trim() ? { titleAr: title.trim() } : {}),
          kind,
          patientConsented: consented,
        });
        if (!r.ok) {
          setMsg(serverErrorText(r.data, `${file.name}: مش قادرين نرفعه.`));
          break;
        }
      }
      setTitle('');
      if (input.current) input.current.value = '';
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function download(item: AttachmentItem) {
    setMsg('');
    const r = await call(`${base}/${item.id}/file`, 'POST');
    if (!r.ok) {
      setMsg(serverErrorText(r.data, 'مش قادرين ننزّل الملف.'));
      return;
    }
    const { fileName, mimeType, data } = r.data as { fileName: string; mimeType: string; data: string };
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function remove(id: string) {
    setBusy(true);
    setMsg('');
    const r = await call(`${base}/${id}`, 'DELETE', reason.trim() ? { reason: reason.trim() } : {});
    setBusy(false);
    if (!r.ok) {
      setMsg(serverErrorText(r.data, 'مش قادرين نشيل الملف.'));
      return;
    }
    setRemoving('');
    setReason('');
    await load();
  }

  const items = panel?.items ?? [];
  const consent = panel?.consent ?? null;
  const full = items.length >= (panel?.maxFiles ?? 10);

  return (
    <section className="visit-attachments" aria-label="مرفقات الزيارة">
      <div className="visit-attachments-head">
        <strong>مرفقات الزيارة</strong>
        <button type="button" className="chip" onClick={onClose}>
          إغلاق
        </button>
      </div>

      {loading ? <p className="note">بنحمّل…</p> : null}
      {msg ? <p className="error-text">{msg}</p> : null}

      {panel ? (
        <>
          <p className="note">
            الملفات دي خاصة: العيادة اللي رفعتها بس هي اللي تشوفها، والمريض يشوفها من صفحة متابعة الحجز برقم الحجز ورمز الإدارة.
          </p>

          {items.length ? (
            <ul className="visit-attachments-list">
              {items.map((item) => (
                <li key={item.id}>
                  <span className="visit-attachment-kind">{item.kindAr}</span>
                  <span className="visit-attachment-name">{item.titleAr || item.fileName}</span>
                  <span className="note">
                    {day(item.createdAt)} · {kb(item.byteSize)}
                  </span>
                  <button type="button" className="chip" onClick={() => void download(item)}>
                    نزّل
                  </button>
                  <button type="button" className="chip" onClick={() => setRemoving(removing === item.id ? '' : item.id)}>
                    شيل
                  </button>
                  {removing === item.id ? (
                    <span className="visit-attachment-remove">
                      <input
                        type="text"
                        value={reason}
                        maxLength={300}
                        placeholder="سبب الشيل (اختياري)"
                        onChange={(e) => setReason(e.target.value)}
                      />
                      <button type="button" className="chip" disabled={busy} onClick={() => void remove(item.id)}>
                        تأكيد الشيل
                      </button>
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="note">مفيش مرفقات على الزيارة دي لسه.</p>
          )}

          {panel.canFile === false ? (
            <p className="note">المرفقات بتتفتح بعد ما الحجز يتأكد.</p>
          ) : full ? (
            <p className="note">الزيارة وصلت الحد الأقصى ({arabicDigits(String(panel.maxFiles ?? 10))} مرفقات).</p>
          ) : (
            <div className="visit-attachment-upload">
              <label>
                النوع
                <select value={kind} onChange={(e) => setKind(e.target.value)}>
                  {(panel.kinds ?? []).map((k) => (
                    <option key={k.key} value={k.key}>
                      {k.labelAr}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                اسم الملف (اختياري)
                <input type="text" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
              </label>
              {consent ? (
                <p className="note">موافقة المريض على الحفظ مسجّلة ({day(consent.acceptedAt)}).</p>
              ) : (
                <label className="visit-attachment-consent">
                  <input type="checkbox" checked={consented} onChange={(e) => setConsented(e.target.checked)} />
                  المريض وافق إن المرفقات تتحفظ على «ميعاد».
                </label>
              )}
              {!consent ? (
                <details className="note">
                  <summary>نص الموافقة اللي بتتسجّل</summary>
                  <ul>
                    {(panel.consentText?.points ?? []).map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
              <input
                ref={input}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                multiple
                disabled={busy || (!consent && !consented)}
                onChange={(e) => void upload(e.target.files)}
              />
              <p className="note">صورة (JPG/PNG/WebP) أو PDF، لحد ٢ ميجا للملف.</p>
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}
