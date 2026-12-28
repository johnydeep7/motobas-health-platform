'use client';

import { useState } from 'react';
import { apiBase } from '../_lib/api-base';
import { arabicDigits, formatPrice } from '../_lib/facility';
import { sampleLabel, turnaroundLabel } from '@motobas/contracts';

type Test = {
  id: string;
  nameAr: string;
  description?: string | null;
  price: number | null;
  currency: string;
  isAvailable: boolean;
  sampleType?: string | null;
  turnaroundHours?: number | null;
};

/**
 * «اطلب تحليل»: the one thing a laboratory's page can do that a clinic's cannot.
 *
 * The patient picks the tests he was told to do, writes a name and a number, and sends. No account, no code, no
 * appointment: a laboratory's work starts when a request reaches it, and the lab calls the number back. That is also
 * why the form says the lab will call — the platform has no patient message channel, and a screen that promised an SMS
 * would be lying.
 *
 * The tests and their prices come from the lab's own catalogue, so what the patient picks is what the lab offers and
 * what the page already showed him.
 */
export default function LabRequestForm({ branchId, tests, labName }: { branchId: string; tests: Test[]; labName: string }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [form, setForm] = useState({ patientName: '', patientPhone: '', note: '' });
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState<{ reference: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const chosen = tests.filter((t) => picked.includes(t.id));
  // The same rule the API applies: a test with no price on record makes the total unknown, never zero.
  const total = chosen.length === 0 || chosen.some((t) => t.price === null) ? null : chosen.reduce((sum, t) => sum + (t.price ?? 0), 0);
  const currency = chosen[0]?.currency ?? 'EGP';

  async function send() {
    setMsg('');
    if (form.patientName.trim().length < 2) {
      setMsg('اكتب اسمك.');
      return;
    }
    if (!form.patientPhone.trim()) {
      setMsg('اكتب رقم الموبايل عشان المعمل يتواصل معاك.');
      return;
    }
    if (!picked.length) {
      setMsg('اختار التحليل أو التحاليل المطلوبة.');
      return;
    }
    setBusy(true);
    try {
      const r = await fetch(`${apiBase}/public/lab-requests`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          branchId,
          patientName: form.patientName.trim(),
          patientPhone: form.patientPhone.trim(),
          itemIds: picked,
          ...(form.note.trim() ? { note: form.note.trim() } : {}),
        }),
      });
      const data = (await r.json().catch(() => ({}))) as { reference?: string; messageAr?: string; message?: string };
      if (!r.ok) {
        setMsg(data.messageAr ?? data.message ?? 'مقدرناش نبعت الطلب. جرّب تاني.');
        return;
      }
      setDone({ reference: data.reference ?? '' });
    } catch {
      setMsg('مفيش اتصال بالإنترنت. جرّب تاني.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="lab-request-done" role="status" data-lab-request-sent>
        <h3>وصل طلبك لـ{labName}</h3>
        <p>
          رقم الطلب: <strong dir="ltr">{done.reference}</strong>
        </p>
        <p className="note">المعمل هيتواصل معاك على الرقم اللي كتبته لما النتيجة تكون جاهزة. اكتب رقم الطلب ده عندك.</p>
      </div>
    );
  }

  if (!open) {
    return (
      <div className="lab-request-cta">
        <button type="button" className="btn btn-primary" onClick={() => setOpen(true)} data-lab-request-open>
          اطلب تحليل
        </button>
        <p className="note">اختار التحليل، واكتب اسمك ورقمك، والمعمل هيتواصل معاك.</p>
      </div>
    );
  }

  return (
    <div className="lab-request-form" data-lab-request-form>
      <h3>طلب تحليل من {labName}</h3>
      <p className="note">اختار التحاليل المطلوبة. المعمل بيراجع الطلب وبيتواصل معاك على الرقم اللي هتكتبه.</p>
      <fieldset className="lab-test-picker">
        <legend>التحاليل</legend>
        {tests.map((t) => (
          <label key={t.id} className="lab-test-choice">
            <input
              type="checkbox"
              checked={picked.includes(t.id)}
              onChange={() => setPicked((cur) => (cur.includes(t.id) ? cur.filter((x) => x !== t.id) : [...cur, t.id]))}
            />
            <span>{t.nameAr}</span>
            <span className="note">
              {formatPrice(t.price, t.currency)} · {sampleLabel(t.sampleType)} · {turnaroundLabel(t.turnaroundHours)}
              {t.isAvailable ? '' : ' · مش متاح دلوقتي'}
            </span>
          </label>
        ))}
      </fieldset>
      {chosen.length > 0 && (
        <p className="note" data-lab-request-total>
          {total === null ? 'السعر عند المعمل.' : `الإجمالي: ${formatPrice(total, currency)} — بتدفع في المعمل.`}
        </p>
      )}
      <label>
        الاسم
        <input value={form.patientName} maxLength={160} onChange={(e) => setForm({ ...form, patientName: e.target.value })} />
      </label>
      <label>
        الموبايل
        <input
          value={form.patientPhone}
          inputMode="tel"
          dir="ltr"
          placeholder="01012345678"
          onChange={(e) => setForm({ ...form, patientPhone: e.target.value })}
        />
      </label>
      <label>
        ملاحظات (اختياري)
        <input value={form.note} maxLength={500} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="مثلا: صايم" />
      </label>
      {msg && <p className="manage-message">{msg}</p>}
      <div className="inline-actions">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void send()}>
          {busy ? 'بيبعت…' : 'ابعت الطلب'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
          إلغاء
        </button>
      </div>
      <p className="note">
        بنبعت اسمك ورقمك والتحاليل اللي اخترتها للمعمل بس.
        {tests.length ? ` عدد التحاليل المتاحة: ${arabicDigits(tests.length)}.` : ''}
      </p>
    </div>
  );
}
