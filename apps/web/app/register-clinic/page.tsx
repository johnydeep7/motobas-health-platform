'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiBase } from '../_lib/api-base';

type Village = { id: string; nameAr: string; districtNameAr?: string };
const TYPES: Record<string, string> = { CLINIC: 'عيادة', INDIVIDUAL_PRACTICE: 'طبيب في عيادته', LABORATORY: 'معمل تحاليل', RADIOLOGY: 'مركز أشعة' };

export default function RegisterClinicPage() {
  const [villages, setVillages] = useState<Village[]>([]);
  const [f, setF] = useState({ ownerName: '', identifier: '', password: '', clinicName: '', type: 'CLINIC', villageId: '', addressLine: '', phone: '' });
  const [msg, setMsg] = useState(''); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { void (async () => { try { const r = await fetch(`${apiBase}/directory/areas`); if (r.ok) setVillages(((await r.json()) as { items: Village[] }).items); } catch { /* offline */ } })(); }, []);
  const set = (k: keyof typeof f, v: string) => setF((c) => ({ ...c, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault(); setMsg('');
    if (f.password.length < 12 || !/[0-9]/.test(f.password) || !/[^0-9]/.test(f.password)) { setMsg('يجب أن تكون كلمة المرور 12 حرفًا على الأقل وتتضمن أرقامًا وحروفًا.'); return; }
    if (!f.villageId) { setMsg('اختر البلد.'); return; }
    setBusy(true);
    try {
      const body = { ...f, phone: f.phone.trim() || undefined, identifier: f.identifier.trim() };
      const r = await fetch(`${apiBase}/public/clinic-signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (r.ok) setDone(true);
      else setMsg(r.status === 409 ? 'هذا البريد أو رقم الموبايل مسجل من قبل. ادخل من صفحة الموظفين.' : r.status === 429 ? 'محاولات كثيرة. حاول بعد ساعة.' : 'راجع البيانات (البريد أو رقم الموبايل وكلمة المرور).');
    } catch { setMsg('حدثت مشكلة في الاتصال. حاول مرة أخرى.'); }
    setBusy(false);
  }

  return <main className="shell manage-page">
    <header className="topbar"><a href="/" className="brand">ميعاد</a><nav className="top-links"><a href="/staff">دخول الموظفين</a></nav></header>
    <section className="results-head">
      <h1>سجّل عيادتك أو معملك</h1>
      {done ? <div className="manage-message"><h2>وصلنا طلبك</h2><p>ستراجع الإدارة البيانات وتفعّل المكان. ويمكنك الدخول من <a href="/staff">صفحة الموظفين</a> بالبريد أو رقم الموبايل وكلمة المرور، وتجهيز الخدمات والمواعيد. ولا يظهر المكان للناس إلا بعد التوثيق.</p></div>
      : <form className="manage-form" onSubmit={submit} style={{ display: 'grid', gap: 8, maxWidth: 480 }}>
        <label>اسمك<input required minLength={2} value={f.ownerName} onChange={(e) => set('ownerName', e.target.value)} /></label>
        <label>البريد الإلكتروني أو رقم الموبايل (للدخول)<input required dir="ltr" value={f.identifier} onChange={(e) => set('identifier', e.target.value)} /></label>
        <label>كلمة المرور (12 حرف على الأقل، أرقام وحروف)<input required type="password" autoComplete="new-password" value={f.password} onChange={(e) => set('password', e.target.value)} /></label>
        <label>اسم العيادة أو المعمل<input required minLength={2} value={f.clinicName} onChange={(e) => set('clinicName', e.target.value)} /></label>
        <label>النوع<select value={f.type} onChange={(e) => set('type', e.target.value)}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>البلد<select required value={f.villageId} onChange={(e) => set('villageId', e.target.value)}><option value="">اختر</option>{villages.map((v) => <option key={v.id} value={v.id}>{v.districtNameAr && v.districtNameAr !== v.nameAr ? `${v.nameAr} (${v.districtNameAr})` : v.nameAr}</option>)}</select></label>
        <label>العنوان بالتفصيل<input required minLength={3} value={f.addressLine} onChange={(e) => set('addressLine', e.target.value)} /></label>
        <label>هاتف العيادة (اختياري)<input dir="ltr" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></label>
        <button type="submit" disabled={busy}>{busy ? 'جارٍ الإرسال...' : 'إرسال الطلب'}</button>
        {msg && <p className="manage-message">{msg}</p>}
      </form>}
    </section>
  </main>;
}
