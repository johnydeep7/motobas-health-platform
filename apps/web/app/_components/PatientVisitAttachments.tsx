'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../_lib/api-client';
import { serverErrorText } from '../_lib/server-error';
import { arabicDigits } from '../_lib/digits';

const api = apiClient('');

type Item = {
  id: string;
  kindAr: string;
  titleAr: string | null;
  fileName: string;
  mimeType: string;
  byteSize: number;
  createdAt: string;
};

type Answer = {
  enabled?: boolean;
  consent?: { version: string; channel: string; acceptedAt: string } | null;
  consentText?: { title: string; points: string[] };
  items?: Item[];
};

const kb = (bytes: number) => `${arabicDigits(String(Math.max(1, Math.round(bytes / 1024))))} ك.ب`;
const day = (iso: string) => new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'short' }).format(new Date(iso));

/**
 * «مرفقات الزيارة» on the patient's own page: what the clinic filed against this visit, read with the same reference
 * and management code the page already asked for.
 *
 * Nothing here is a link to the file. Each download is a request the server checks against the booking's own code, so a
 * person who is handed the page's address still gets nothing. When the clinic's switch is closed the server answers
 * 404 and this block draws nothing at all.
 */
export default function PatientVisitAttachments({ reference, token }: { reference: string; token: string }) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [closed, setClosed] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api('/public/patient-visit-attachments', 'POST', { publicReference: reference, manageToken: token });
    if (!r.ok) {
      // A closed switch is not an error the patient has to read about: the block simply is not there.
      setClosed(true);
      setAnswer(null);
      return;
    }
    setClosed(false);
    setAnswer(r.data as Answer);
  }, [reference, token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function download(item: Item) {
    setMsg('');
    const r = await api('/public/patient-visit-attachments/file', 'POST', {
      publicReference: reference,
      manageToken: token,
      attachmentId: item.id,
    });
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

  async function consent() {
    setBusy(true);
    setMsg('');
    const r = await api('/public/patient-visit-attachments/consent', 'POST', { publicReference: reference, manageToken: token });
    setBusy(false);
    if (!r.ok) {
      setMsg(serverErrorText(r.data, 'مش قادرين نسجّل الموافقة دلوقتي.'));
      return;
    }
    await load();
  }

  async function withdraw() {
    setBusy(true);
    setMsg('');
    const r = await api('/public/patient-visit-attachments/withdraw', 'POST', { publicReference: reference, manageToken: token });
    setBusy(false);
    if (!r.ok) {
      setMsg(serverErrorText(r.data, 'مش قادرين نسحب الموافقة دلوقتي.'));
      return;
    }
    await load();
  }

  if (closed || !answer) return null;
  const items = answer.items ?? [];

  return (
    <section className="patient-attachments" aria-label="مرفقات الزيارة">
      <h3>مرفقات الزيارة</h3>
      {msg ? <p className="error-text">{msg}</p> : null}
      {items.length ? (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <span>{item.kindAr}</span> <span>{item.titleAr || item.fileName}</span>{' '}
              <span className="note">
                {day(item.createdAt)} · {kb(item.byteSize)}
              </span>{' '}
              <button type="button" className="chip" onClick={() => void download(item)}>
                نزّل
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="note">مفيش مرفقات على الزيارة دي.</p>
      )}

      {answer.consent ? (
        <p className="note">
          موافقتك على حفظ المرفقات مسجّلة ({day(answer.consent.acceptedAt)}).{' '}
          <button type="button" className="chip" disabled={busy} onClick={() => void withdraw()}>
            اسحب الموافقة
          </button>{' '}
          — سحبها بيمسح المرفقات.
        </p>
      ) : (
        <div>
          <p className="note">{answer.consentText?.title}</p>
          <ul className="note">
            {(answer.consentText?.points ?? []).map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <button type="button" className="chip" disabled={busy} onClick={() => void consent()}>
            أوافق على حفظ المرفقات
          </button>
        </div>
      )}
    </section>
  );
}
