'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiBase } from '../_lib/api-base';

/**
 * «أنا صاحب المكان»: the light way to say a place is yours.
 *
 * A name, a phone number and a word. No account, no password, nothing to remember. It sends a request the owner reviews,
 * and nothing about the place changes until he approves it. Whoever wants an account right away still has the clinic
 * sign-up, which is linked underneath.
 */
export default function ClaimOwnerForm({ listingId, listingName }: { listingId: string; listingName: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [msg, setMsg] = useState('');
  const [f, setF] = useState({ name: '', phone: '', message: '' });
  const set = (k: keyof typeof f, v: string) => setF((c) => ({ ...c, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMsg('');
    if (f.name.trim().length < 2) {
      setMsg('اكتب اسمك.');
      return;
    }
    setBusy(true);
    try {
      const r = await fetch(`${apiBase}/directory/listings/${listingId}/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: f.name.trim(), phone: f.phone.trim(), message: f.message.trim() || undefined }),
      });
      const data = (await r.json().catch(() => ({}))) as { messageAr?: string };
      if (r.ok) {
        setDone(data.messageAr ?? 'وصلنا طلبك.');
        return;
      }
      setMsg(
        data.messageAr ??
          (r.status === 429
            ? 'محاولات كتير. جرّب بعد شوية.'
            : r.status === 403
              ? 'الصفحة بقت قديمة. اعمل تحديث للصفحة وجرّب تاني.'
              : 'راجع الاسم ورقم الموبايل.'),
      );
    } catch {
      setMsg('حصلت مشكلة في الاتصال. جرّب تاني.');
    }
    setBusy(false);
  }

  if (done)
    return (
      <div className="manage-message" role="status" data-claim-done>
        <p>{done}</p>
        <p className="note">
          لو عايز تستلم الصفحة على طول، <a href="/register-clinic">سجّل مكانك</a> بحساب.
        </p>
      </div>
    );

  return (
    <>
      <p className="note">
        لو المكان ده بتاعك، اكتب اسمك ورقمك وهنراجع الطلب ونتواصل معاك. مفيش حساب ولا كلمة مرور، ومفيش حاجة بتتغير على الصفحة غير لما نوافق.
      </p>
      {!open && (
        <button type="button" className="cta cta-brand" style={{ color: '#fff' }} onClick={() => setOpen(true)} data-claim-open>
          أنا صاحب المكان
        </button>
      )}
      {open && (
        <form onSubmit={submit} className="manage-panel" style={{ marginTop: 8 }} data-claim-form>
          <label>
            اسمك
            <input value={f.name} onChange={(e) => set('name', e.target.value)} autoComplete="name" maxLength={120} required />
          </label>
          <label>
            رقم الموبايل
            <input
              value={f.phone}
              onChange={(e) => set('phone', e.target.value)}
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              placeholder="01xxxxxxxxx"
              required
            />
          </label>
          <label>
            حاجة تحب تقولها؟ (اختياري)
            <textarea
              value={f.message}
              onChange={(e) => set('message', e.target.value)}
              rows={2}
              maxLength={600}
              placeholder={`مثال: أنا صاحب ${listingName} والرقم اللي على الصفحة قديم.`}
            />
          </label>
          {msg && (
            <p className="note" role="alert" style={{ color: '#b00' }}>
              {msg}
            </p>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="cta cta-brand" style={{ color: '#fff' }} disabled={busy}>
              {busy ? 'بيتبعت...' : 'ابعت الطلب'}
            </button>
            <button type="button" onClick={() => setOpen(false)} disabled={busy}>
              إلغاء
            </button>
          </div>
        </form>
      )}
    </>
  );
}
