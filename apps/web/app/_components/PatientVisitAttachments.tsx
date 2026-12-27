'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../_lib/api-client';

type Item = {
  id: string;
  kindAr: string;
  titleAr: string | null;
  fileName: string;
  byteSize: number;
  createdAt: string;
  clinicName: string | null;
};
type Panel = {
  storeConsent: { version: string; acceptedAt: string } | null;
  storeText: { version: string; title: string; points: string[] };
  shareText: { version: string; title: string; points: string[] };
  shares: Array<{ id: string; organizationId: string; clinicName: string; acceptedAt: string }>;
  items: Item[];
};
type Clinic = { id: string; name: string };

const api = apiClient('');
const size = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} ك.ب`;

/**
 * «مرفقات زيارتك» on the patient's own page: the files the clinic filed for this visit, opened with the same booking
 * reference and management code the page already asked for, plus the one thing only the patient can decide — which
 * other clinic, by name, may read them.
 */
export default function PatientVisitAttachments({ reference, token }: { reference: string; token: string }) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [clinics, setClinics] = useState<Clinic[]>([]);

  const load = useCallback(async () => {
    const r = await api('/bookings/manage/attachments', 'POST', { publicReference: reference, manageToken: token });
    if (r.ok) setPanel(r.data as Panel);
  }, [reference, token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function open(item: Item) {
    const r = await api('/bookings/manage/attachments/file', 'POST', {
      publicReference: reference,
      manageToken: token,
      attachmentId: item.id,
    });
    if (!r.ok) {
      setMsg('مقدرناش نفتح الملف.');
      return;
    }
    const body = r.data as { data: string; mimeType: string };
    const bytes = Uint8Array.from(atob(body.data), (c) => c.charCodeAt(0));
    window.open(URL.createObjectURL(new Blob([bytes], { type: body.mimeType })), '_blank', 'noopener');
  }

  async function acceptStore() {
    setBusy(true);
    const r = await api('/bookings/manage/attachments/consent', 'POST', {
      publicReference: reference,
      manageToken: token,
      purpose: 'STORE',
      accept: true,
    });
    setBusy(false);
    setMsg(r.ok ? 'اتسجلت موافقتك.' : 'مقدرناش نسجل الموافقة.');
    await load();
  }

  async function search(value: string) {
    setQuery(value);
    if (value.trim().length < 2) {
      setClinics([]);
      return;
    }
    const r = await api('/bookings/manage/attachments/clinics', 'POST', {
      publicReference: reference,
      manageToken: token,
      q: value,
    });
    setClinics(r.ok ? (r.data as Clinic[]) : []);
  }

  async function decide(clinicId: string, accept: boolean) {
    setBusy(true);
    const r = await api('/bookings/manage/attachments/consent', 'POST', {
      publicReference: reference,
      manageToken: token,
      purpose: 'SHARE',
      organizationId: clinicId,
      accept,
    });
    setBusy(false);
    setMsg(r.ok ? (accept ? 'اتسجلت الموافقة، والعيادة دي بقت تشوف مرفقات الزيارة دي.' : 'اتلغت المشاركة.') : 'مقدرناش نحفظ التغيير.');
    await load();
  }

  if (!panel) return null;

  return (
    <div className="booking-summary" aria-label="مرفقات الزيارة" data-patient-attachments>
      <h3>مرفقات زيارتك</h3>
      {panel.items.length === 0 ? (
        <p className="note">العيادة لسه ما رفعتش مرفقات على الزيارة دي.</p>
      ) : (
        <ul>
          {panel.items.map((item) => (
            <li key={item.id}>
              <strong>{item.titleAr || item.fileName}</strong> · {item.kindAr} · {size(item.byteSize)}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void open(item)}>
                فتح
              </button>
            </li>
          ))}
        </ul>
      )}

      {!panel.storeConsent ? (
        <div>
          <p>
            <strong>{panel.storeText.title}</strong>
          </p>
          <ul>
            {panel.storeText.points.map((p) => (
              <li key={p} className="note">
                {p}
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-brand" disabled={busy} onClick={() => void acceptStore()}>
            موافق على حفظ مرفقات الزيارة
          </button>
        </div>
      ) : (
        <>
          <p className="note">مرفقات الزيارة دي محفوظة بموافقتك، والعيادة اللي رفعتها هي اللي شايفاها.</p>
          <h4>{panel.shareText.title}</h4>
          <ul>
            {panel.shareText.points.map((p) => (
              <li key={p} className="note">
                {p}
              </li>
            ))}
          </ul>
          {panel.shares.length > 0 && (
            <ul>
              {panel.shares.map((s) => (
                <li key={s.id}>
                  {s.clinicName} شايفة مرفقات الزيارة دي
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => void decide(s.organizationId, false)}
                  >
                    إلغاء المشاركة
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className="field-inline">
            <span>اسم العيادة اللي تحب تشارك معاها</span>
            <input value={query} onChange={(e) => void search(e.target.value)} placeholder="اكتب اسم العيادة" />
          </label>
          {clinics.map((c) => (
            <button key={c.id} type="button" className="field-inline" disabled={busy} onClick={() => void decide(c.id, true)}>
              اسمح لـ {c.name}
            </button>
          ))}
        </>
      )}
      {msg && <p className="manage-message">{msg}</p>}
    </div>
  );
}
