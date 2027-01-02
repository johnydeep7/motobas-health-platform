'use client';

import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { absoluteUrl } from '../_lib/site';
import { arabicDateTime } from '../_lib/digits';
import { serverErrorText } from '../_lib/server-error';

/**
 * «الروشتة الإلكترونية»: what the doctor prescribes on one visit, written on the visit's own screen.
 *
 * It is its own panel and its own switch. The visit note sits behind VISIT_LOG, which is closed, so a prescription that
 * lived inside that note would be a screen nobody can open. Nothing here reads the note or the medical record: the
 * diagnosis is a line the doctor types, and the medicines are his list.
 *
 * The screen sends every line on every save. The server decides what changed and keeps the row of a medicine that is
 * still there, because a pharmacist's mark on that row has to survive a correction to the text above it.
 */

export type PrescriptionItemView = {
  id: string;
  name: string;
  dose: string | null;
  duration: string | null;
  instructions: string | null;
  dispensed: boolean;
};
export type PrescriptionView = {
  id: string;
  diagnosis: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  items: PrescriptionItemView[];
};
export type PrescriptionViewResponse = {
  bookingId: string;
  patientName: string;
  editable: boolean;
  share: { token: string; expiresAt: string } | null;
  prescription: PrescriptionView | null;
};

type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;
type DraftItem = { name: string; dose: string; duration: string; instructions: string };

const emptyRow = (): DraftItem => ({ name: '', dose: '', duration: '', instructions: '' });

/** The screen's own copy of the lines: a row the doctor is still typing has no id yet. */
const toDraft = (prescription: PrescriptionView | null): DraftItem[] =>
  prescription
    ? prescription.items.map((item) => ({
        name: item.name,
        dose: item.dose ?? '',
        duration: item.duration ?? '',
        instructions: item.instructions ?? '',
      }))
    : [emptyRow()];

export default function PrescriptionPanel({ bookingId, call, onSaved }: { bookingId: string; call: Call; onSaved?: () => void }) {
  const [view, setView] = useState<PrescriptionViewResponse | null>(null);
  const [diagnosis, setDiagnosis] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<DraftItem[]>([emptyRow()]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  /** The switch is closed on this clinic, so the panel is not on the screen at all. */
  const [closed, setClosed] = useState(false);
  /** «كود الصيدلي»: how long the code lives — one day, three, or seven — and the QR the patient shows. */
  const [shareDays, setShareDays] = useState<'' | '1' | '3' | '7'>('');
  const [qr, setQr] = useState('');

  const load = useCallback(async () => {
    const r = await call(`/doctor-me/bookings/${bookingId}/prescription`);
    if (r.status === 404) {
      setClosed(true);
      return;
    }
    if (!r.ok) {
      setErr(serverErrorText(r.data));
      return;
    }
    const data = r.data as PrescriptionViewResponse;
    setClosed(false);
    setView(data);
    setDiagnosis(data.prescription?.diagnosis ?? '');
    setNotes(data.prescription?.notes ?? '');
    setRows(toDraft(data.prescription));
  }, [bookingId, call]);

  useEffect(() => {
    void load();
  }, [load]);

  if (closed) return null;

  const editable = view?.editable ?? false;
  const saved = view?.prescription ?? null;

  const setRow = (index: number, patch: Partial<DraftItem>) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const save = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    const r = await call(`/doctor-me/bookings/${bookingId}/prescription`, 'PUT', {
      diagnosisAr: diagnosis,
      notesAr: notes,
      ...(shareDays ? { shareDays: Number(shareDays) } : {}),
      items: rows
        .filter((row) => row.name.trim().length > 0)
        .map((row) => ({
          nameAr: row.name.trim(),
          doseAr: row.dose.trim() || null,
          durationAr: row.duration.trim() || null,
          instructionsAr: row.instructions.trim() || null,
        })),
    });
    setBusy(false);
    if (!r.ok) {
      setErr(serverErrorText(r.data));
      return;
    }
    const data = r.data as PrescriptionViewResponse;
    setView(data);
    setRows(toDraft(data.prescription));
    setMsg('الروشتة اتحفظت، والمريض بيشوفها في حسابه.');
    onSaved?.();
  };

  const share = view?.share ?? null;
  useEffect(() => {
    if (!share) {
      setQr('');
      return;
    }
    // PNG rather than a markup string: nothing here is HTML, so nothing here can be read as HTML.
    void QRCode.toDataURL(absoluteUrl(`/pharmacy/scan?t=${share.token}`), { margin: 1, errorCorrectionLevel: 'M', width: 320 })
      .then(setQr)
      .catch(() => setQr(''));
  }, [share]);

  return (
    <div className="rx-panel">
      <strong>الروشتة</strong>
      {!editable && <p className="note">الروشتة بتتكتب بعد ما الزيارة تخلص. الزيارة دي لسه مفتوحة، فالشاشة للقراءة بس.</p>}
      {editable ? (
        <>
          <label className="field">
            <span>التشخيص</span>
            <input
              value={diagnosis}
              maxLength={300}
              onChange={(e) => setDiagnosis(e.target.value)}
              placeholder="اكتب التشخيص بكلماتك — مش لازم يكون من قايمة"
            />
          </label>
          <div className="rx-lines">
            {rows.map((row, index) => (
              <div className="rx-line" key={index}>
                <input
                  aria-label={`اسم الدوا ${index + 1}`}
                  value={row.name}
                  maxLength={180}
                  onChange={(e) => setRow(index, { name: e.target.value })}
                  placeholder="اسم الدوا"
                />
                <input
                  aria-label={`الجرعة ${index + 1}`}
                  value={row.dose}
                  maxLength={120}
                  onChange={(e) => setRow(index, { dose: e.target.value })}
                  placeholder="الجرعة (قرص كل ١٢ ساعة)"
                />
                <input
                  aria-label={`المدة ${index + 1}`}
                  value={row.duration}
                  maxLength={120}
                  onChange={(e) => setRow(index, { duration: e.target.value })}
                  placeholder="المدة (٧ أيام)"
                />
                <input
                  aria-label={`تعليمات ${index + 1}`}
                  value={row.instructions}
                  maxLength={300}
                  onChange={(e) => setRow(index, { instructions: e.target.value })}
                  placeholder="تعليمات (بعد الأكل)"
                />
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setRows((current) => (current.length === 1 ? [emptyRow()] : current.filter((_, i) => i !== index)))}
                  aria-label={`امسح الدوا ${index + 1}`}
                >
                  مسح
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="btn-ghost" onClick={() => setRows((current) => [...current, emptyRow()])}>
            + دوا
          </button>
          <label className="field">
            <span>ملاحظات للمريض</span>
            <textarea value={notes} maxLength={1200} rows={3} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <label className="field">
            <span>كود الصيدلي — لمدة قد إيه؟</span>
            <select value={shareDays} onChange={(e) => setShareDays(e.target.value as '' | '1' | '3' | '7')}>
              <option value="">من غير كود</option>
              <option value="1">يوم</option>
              <option value="3">٣ أيام</option>
              <option value="7">٧ أيام</option>
            </select>
          </label>
          <button type="button" className="btn btn-accent" disabled={busy} onClick={() => void save()}>
            {busy ? 'بيتحفظ…' : saved ? 'احفظ التعديل' : 'احفظ الروشتة'}
          </button>
        </>
      ) : saved ? (
        <div className="rx-read">
          {saved.diagnosis && <p>التشخيص: {saved.diagnosis}</p>}
          <ul>
            {saved.items.map((item) => (
              <li key={item.id}>
                {item.name}
                {item.dose ? ` · ${item.dose}` : ''}
                {item.duration ? ` · ${item.duration}` : ''}
                {item.instructions ? ` · ${item.instructions}` : ''}
                {item.dispensed ? ' · اترف' : ''}
              </li>
            ))}
          </ul>
          {saved.notes && <p className="note">{saved.notes}</p>}
        </div>
      ) : (
        <p className="note">مفيش روشتة على الزيارة دي.</p>
      )}
      {saved && <p className="note">آخر حفظ: {arabicDateTime(saved.updatedAt)}</p>}
      {share && (
        <div className="rx-share">
          <p className="note">كود الصيدلي شغال لحد {arabicDateTime(share.expiresAt)}. المريض يعرض الكود ده للصيدلي.</p>
          {qr && <img src={qr} alt="كود الصيدلي" width={160} height={160} />}
          <p className="note" dir="ltr">
            {share.token}
          </p>
        </div>
      )}
      {msg && <p className="ok">{msg}</p>}
      {err && <p className="err">{err}</p>}
    </div>
  );
}
