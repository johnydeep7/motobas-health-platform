'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;
type Item = {
  id: string;
  kindAr: string;
  titleAr: string | null;
  fileName: string;
  mimeType: string;
  byteSize: number;
  createdAt: string;
  clinicName: string | null;
  scope: 'OWN' | 'SHARED';
  visitReference?: string;
};
type Panel = {
  storeConsent: { version: string; acceptedAt: string } | null;
  consentText: { version: string; title: string; points: string[]; text: string };
  maxFiles: number;
  maxBytes: number;
  kinds: Array<{ key: string; labelAr: string }>;
  items: Item[];
  shared: Item[];
};

const size = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} ك.ب`;
const day = (at: string) => new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium' }).format(new Date(at));

/** A file read as base64, without the data: prefix the API does not want. */
function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? '').split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

/**
 * «مرفقات الزيارة» on the clinic's side: what is filed against this visit, the upload, the removal, and the files a
 * patient shared with this clinic from another visit.
 *
 * The bytes never travel as a URL: a download asks the API with the clinic's own session and turns the answer into a
 * blob in this tab, so nothing lands in the browser's history or in a link anybody could forward.
 */
export default function VisitAttachmentsPanel({
  call,
  base,
  onClose,
}: {
  call: Call;
  /** `/organizations/{org}/branches/{branch}/{bookingId}/attachments` */
  base: string;
  onClose: () => void;
}) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState('PRESCRIPTION');
  const [title, setTitle] = useState('');
  const [consented, setConsented] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    const r = await call(base);
    if (r.ok) setPanel(r.data as Panel);
    else setMsg('مقدرناش نحمّل المرفقات. جرّب تحديث الصفحة.');
  }, [base, call]);

  useEffect(() => {
    void load();
  }, [load]);

  async function upload(files: FileList | null) {
    if (!files || !files.length) return;
    setBusy(true);
    setMsg('');
    const failures: string[] = [];
    for (const file of Array.from(files).slice(0, 5)) {
      const data = await readBase64(file).catch(() => '');
      if (!data) {
        failures.push(`${file.name}: مش قادرين نقرأ الملف`);
        continue;
      }
      const r = await call(base, 'POST', {
        data,
        mimeType: file.type || 'application/octet-stream',
        fileName: file.name,
        titleAr: title || null,
        kind,
        patientConsented: consented,
      });
      if (!r.ok) {
        const body = r.data as { messageAr?: string; message?: string; consentText?: { text: string } };
        failures.push(`${file.name}: ${body.messageAr ?? body.message ?? 'مرفوض'}`);
      }
    }
    setBusy(false);
    if (input.current) input.current.value = '';
    setTitle('');
    setMsg(failures.length ? failures.join(' · ') : 'اترفع.');
    await load();
  }

  async function remove(item: Item) {
    const reason = window.prompt('سبب المسح (اختياري)') ?? '';
    setBusy(true);
    const r = await call(`${base}/${item.id}`, 'DELETE', { reason });
    setBusy(false);
    setMsg(r.ok ? 'اتمسح المرفق.' : 'مقدرناش نمسحه.');
    await load();
  }

  async function open(item: Item) {
    const r = await call(`${base}/${item.id}/file`, 'POST');
    if (!r.ok) {
      setMsg('مقدرناش نفتح الملف.');
      return;
    }
    const body = r.data as { data: string; mimeType: string };
    const bytes = Uint8Array.from(atob(body.data), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: body.mimeType }));
    window.open(url, '_blank', 'noopener');
  }

  return (
    <section className="manage-panel" aria-label="مرفقات الزيارة" data-visit-attachments>
      <div className="section-heading">
        <h3>مرفقات الزيارة</h3>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
          إغلاق
        </button>
      </div>
      {msg && <p className="manage-message">{msg}</p>}
      {!panel ? (
        <p className="note">جاري التحميل…</p>
      ) : (
        <>
          {!panel.storeConsent && (
            <div className="booking-summary">
              <p>
                <strong>{panel.consentText.title}</strong>
              </p>
              <ul>
                {panel.consentText.points.map((p) => (
                  <li key={p} className="note">
                    {p}
                  </li>
                ))}
              </ul>
              <label className="field-inline">
                <input type="checkbox" checked={consented} onChange={(e) => setConsented(e.target.checked)} /> المريض وافق على حفظ
                المرفقات
              </label>
              <p className="note">لو المريض لسه ما وافقش، خليه يوافق من صفحة حجزه، أو خد موافقته هنا وسجّلها.</p>
            </div>
          )}
          {panel.storeConsent && (
            <p className="note">
              موافقة المريض على الحفظ مسجلة (نسخة {panel.storeConsent.version}).
            </p>
          )}

          <label className="field-inline">
            <span>نوع المرفق</span>
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              {panel.kinds.map((k) => (
                <option key={k.key} value={k.key}>
                  {k.labelAr}
                </option>
              ))}
            </select>
          </label>
          <label className="field-inline">
            <span>اسم المرفق (اختياري)</span>
            <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: روشتة الأسبوع" />
          </label>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            multiple
            aria-label="اختار ملف"
            disabled={busy || !panel.storeConsent && !consented}
            onChange={(e) => void upload(e.target.files)}
          />
          <p className="note">
            صورة أو PDF، والملف لحد {Math.round(panel.maxBytes / 1_000_000)} ميجا، و{panel.maxFiles} ملفات للزيارة. بيتشال من الملف أي
            بيانات زي مكان التصوير وتاريخه.
          </p>

          {panel.items.length === 0 ? (
            <p className="note">لسه مفيش مرفقات على الزيارة دي.</p>
          ) : (
            <ul>
              {panel.items.map((item) => (
                <li key={item.id}>
                  <strong>{item.titleAr || item.fileName}</strong> · {item.kindAr} · {size(item.byteSize)} · {day(item.createdAt)}
                  <span className="inline-actions">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => void open(item)}>
                      فتح
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void remove(item)}>
                      مسح
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}

          {panel.shared.length > 0 && (
            <>
              <h4>مرفقات شاركها المريض مع المكان ده</h4>
              <p className="note">المريض وافق من صفحة حجزه إن المكان ده يشوف مرفقات الزيارة دي. مش بيتفتح غير اللي وافق عليه.</p>
              <ul>
                {panel.shared.map((item) => (
                  <li key={item.id}>
                    <strong>{item.titleAr || item.fileName}</strong> · {item.kindAr} · {item.clinicName} ·{' '}
                    {item.visitReference ? `حجز ${item.visitReference}` : ''}
                    <span className="inline-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void open(item)}>
                        فتح
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
