'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiBase } from '../_lib/api-base';

type Village = { id: string; nameAr: string; districtNameAr?: string };
const TYPES: Record<string, string> = { CLINIC: 'عيادة', INDIVIDUAL_PRACTICE: 'دكتور في عيادته', LABORATORY: 'معمل تحاليل', RADIOLOGY: 'مركز أشعة' };

export default function RegisterClinicPage() {
  const [villages, setVillages] = useState<Village[]>([]);
  const [f, setF] = useState({ ownerName: '', identifier: '', password: '', clinicName: '', type: 'CLINIC', villageId: '', addressLine: '', phone: '' });
  const [msg, setMsg] = useState(''); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { void (async () => { try { const r = await fetch(`${apiBase}/directory/areas`); if (r.ok) setVillages(((await r.json()) as { items: Village[] }).items); } catch { /* offline */ } })(); }, []);
  const set = (k: keyof typeof f, v: string) => setF((c) => ({ ...c, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault(); setMsg('');
    if (f.password.length < 12 || !/[0-9]/.test(f.password) || !/[^0-9]/.test(f.password)) { setMsg('كلمة المرور لازم تكون 12 حرف على الأقل وفيها أرقام وحروف.'); return; }
    if (!f.villageId) { setMsg('اختار البلد.'); return; }
    setBusy(true);
    try {
      const body = { ...f, phone: f.phone.trim() || undefined, identifier: f.identifier.trim() };
      const r = await fetch(`${apiBase}/public/clinic-signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (r.ok) setDone(true);
      else setMsg(r.status === 409 ? 'الإيميل أو الموبايل ده مسجل قبل كده. ادخل من صفحة الموظفين.' : r.status === 429 ? 'محاولات كتير. جرب بعد ساعة.' : 'راجع البيانات (الإيميل أو الموبايل وكلمة المرور).');
    } catch { setMsg('حصلت مشكلة في الاتصال. جرب تاني.'); }
    setBusy(false);
  }

  return <main className="shell manage-page">
    <header className="topbar"><a href="/" className="brand">دليل مطوبس الطبي</a><nav className="top-links"><a href="/staff">دخول الموظفين</a></nav></header>
    <section className="results-head">
      <h1>سجّل عيادتك أو معملك</h1>
      {done ? <div className="manage-message"><h2>وصلنا طلبك</h2><p>الإدارة هتراجع البيانات وتفعّل المكان. تقدر تدخل من <a href="/staff">صفحة الموظفين</a> بالإيميل أو الموبايل وكلمة المرور، وتجهز الخدمات والمواعيد. المكان مش هيظهر للناس إلا بعد التوثيق.</p></div>
      : <form className="manage-form" onSubmit={submit} style={{ display: 'grid', gap: 8, maxWidth: 480 }}>
        <label>اسمك<input required minLength={2} value={f.ownerName} onChange={(e) => set('ownerName', e.target.value)} /></label>
        <label>الإيميل أو رقم الموبايل (للدخول)<input required dir="ltr" value={f.identifier} onChange={(e) => set('identifier', e.target.value)} /></label>
        <label>كلمة المرور (12 حرف على الأقل، أرقام وحروف)<input required type="password" autoComplete="new-password" value={f.password} onChange={(e) => set('password', e.target.value)} /></label>
        <label>اسم العيادة أو المعمل<input required minLength={2} value={f.clinicName} onChange={(e) => set('clinicName', e.target.value)} /></label>
        <label>النوع<select value={f.type} onChange={(e) => set('type', e.target.value)}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>البلد<select required value={f.villageId} onChange={(e) => set('villageId', e.target.value)}><option value="">اختار</option>{villages.map((v) => <option key={v.id} value={v.id}>{v.districtNameAr && v.districtNameAr !== v.nameAr ? `${v.nameAr} (${v.districtNameAr})` : v.nameAr}</option>)}</select></label>
        <label>العنوان بالتفصيل<input required minLength={3} value={f.addressLine} onChange={(e) => set('addressLine', e.target.value)} /></label>
        <label>تليفون العيادة (اختياري)<input dir="ltr" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></label>
        <button type="submit" disabled={busy}>{busy ? 'جاري الإرسال...' : 'إرسال الطلب'}</button>
        {msg && <p className="manage-message">{msg}</p>}
      </form>}
    </section>
  </main>;
}
