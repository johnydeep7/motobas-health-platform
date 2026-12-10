'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiBase } from '../_lib/api-base';
import type { SeoPlace } from '../_lib/seo';

type Village = { id: string; nameAr: string; districtNameAr?: string };

/** The organisation type a place of this kind becomes when its owner takes it over. */
const TYPE_BY_KIND: Record<string, string> = {
  CLINIC: 'CLINIC', DOCTOR: 'INDIVIDUAL_PRACTICE', LAB: 'LABORATORY', RADIOLOGY: 'RADIOLOGY', PHARMACY: 'PHARMACY',
  HOSPITAL: 'HOSPITAL', MEDICAL_COMPLEX: 'MEDICAL_COMPLEX', OPTICS: 'OPTICS', MEDICAL_SUPPLIES: 'MEDICAL_SUPPLIES',
  FAMILY_HEALTH_UNIT: 'CLINIC',
};
const ORG_TYPES: Record<string, string> = {
  CLINIC: 'عيادة', INDIVIDUAL_PRACTICE: 'دكتور في عيادته', LABORATORY: 'معمل تحاليل', RADIOLOGY: 'مركز أشعة',
  PHARMACY: 'صيدلية', HOSPITAL: 'مستشفى', MEDICAL_COMPLEX: 'مجمع طبي', OPTICS: 'نظارات وبصريات', MEDICAL_SUPPLIES: 'مستلزمات طبية',
};

/**
 * «هل دي عيادتك؟ استلم الصفحة»: the owner of a place in the directory asks for its page.
 *
 * It starts the same account a clinic sign-up starts (one pending organisation, reviewed by the admin), so the place is
 * never handed to anyone automatically. The villages are only read when the form is opened: a visitor who never claims
 * anything costs the server nothing.
 */
export default function ClaimPlaceForm({ listing }: { listing: SeoPlace }) {
  const [open, setOpen] = useState(false);
  const [villages, setVillages] = useState<Village[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [f, setF] = useState({
    ownerName: '', identifier: '', password: '',
    clinicName: listing.nameAr, type: TYPE_BY_KIND[listing.kind] ?? 'CLINIC',
    villageId: '', addressLine: listing.addressText ?? '', phone: listing.phone ?? '', claimMessage: '',
  });
  const set = (k: keyof typeof f, v: string) => setF((c) => ({ ...c, [k]: v }));

  async function start() {
    setOpen(true);
    if (villages) return;
    setLoading(true);
    try {
      const r = await fetch(`${apiBase}/directory/areas`);
      const list = r.ok ? ((await r.json()) as { items?: Village[] }).items ?? [] : [];
      setVillages(list);
      // The place's own village is picked for the owner when the directory name matches one of the listed villages.
      const match = list.find((v) => v.nameAr.trim() === listing.villageNameAr.trim());
      if (match) set('villageId', match.id);
    } catch {
      setVillages([]);
    }
    setLoading(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMsg('');
    if (f.password.length < 12 || !/[0-9]/.test(f.password) || !/[^0-9]/.test(f.password)) { setMsg('كلمة المرور لازم تكون 12 حرف على الأقل وفيها أرقام وحروف.'); return; }
    if (!f.villageId) { setMsg('اختار البلد.'); return; }
    setBusy(true);
    try {
      const body = {
        ownerName: f.ownerName.trim(), identifier: f.identifier.trim(), password: f.password,
        clinicName: f.clinicName.trim(), type: f.type, villageId: f.villageId, addressLine: f.addressLine.trim(),
        phone: f.phone.trim() || undefined, specialtyAr: listing.specialtyAr, claimMessage: f.claimMessage.trim() || undefined,
        directoryListingId: listing.id,
      };
      const r = await fetch(`${apiBase}/public/clinic-signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (r.ok) { setDone(true); return; }
      const data = (await r.json().catch(() => ({}))) as { messageAr?: string };
      setMsg(data.messageAr ?? (r.status === 429 ? 'محاولات كتير. جرب بعد ساعة.' : 'راجع البيانات (الإيميل أو الموبايل وكلمة المرور).'));
    } catch { setMsg('حصلت مشكلة في الاتصال. جرب تاني.'); }
    setBusy(false);
  }

  if (done) return <div className="manage-message" role="status">
    <h3>وصلنا طلبك</h3>
    <p>الإدارة هتتأكد إن المكان ده بتاعك، وبعد الموافقة هتظهر صفحته باسمك وتقدر تدخل من <a href="/staff">صفحة الموظفين</a> بنفس الإيميل أو الموبايل وكلمة المرور اللي كتبتهم، وتضيف الخدمات والمواعيد.</p>
  </div>;

  if (!open) return <>
    <p className="note">لو المكان ده بتاعك، تقدر تستلم صفحته: الصفحة تتحول لصفحة رسمية تديرها بنفسك (الخدمات والأسعار والمواعيد)، والإدارة بتتأكد من الطلب الأول قبل ما تتفعّل.</p>
    <button type="button" className="chip on" onClick={() => void start()}>استلم الصفحة</button>
  </>;

  return <form className="manage-form" onSubmit={submit} style={{ display: 'grid', gap: 8, maxWidth: 520 }}>
    <p className="note" style={{ margin: 0 }}>البيانات اللي تحت جاهزة من صفحة المكان. عدّل أي حاجة ناقصة أو غلط، والإدارة هتراجعها.</p>
    <label>اسمك<input required minLength={2} value={f.ownerName} onChange={(e) => set('ownerName', e.target.value)} /></label>
    <label>الإيميل أو رقم الموبايل (للدخول)<input required dir="ltr" value={f.identifier} onChange={(e) => set('identifier', e.target.value)} /></label>
    <label>كلمة المرور (12 حرف على الأقل، أرقام وحروف)<input required type="password" autoComplete="new-password" value={f.password} onChange={(e) => set('password', e.target.value)} /></label>
    <label>اسم المكان<input required minLength={2} value={f.clinicName} onChange={(e) => set('clinicName', e.target.value)} /></label>
    <label>النوع<select value={f.type} onChange={(e) => set('type', e.target.value)}>{Object.entries(ORG_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label>البلد<select required value={f.villageId} onChange={(e) => set('villageId', e.target.value)}>
      <option value="">{loading ? 'جاري تحميل البلدان...' : 'اختار'}</option>
      {(villages ?? []).map((v) => <option key={v.id} value={v.id}>{v.districtNameAr && v.districtNameAr !== v.nameAr ? `${v.nameAr} (${v.districtNameAr})` : v.nameAr}</option>)}
    </select></label>
    <label>العنوان بالتفصيل<input required minLength={3} value={f.addressLine} onChange={(e) => set('addressLine', e.target.value)} /></label>
    <label>تليفون المكان {listing.phone ? '(الرقم اللي على الصفحة)' : '(الصفحة ملهاش رقم — اكتبه هنا وهيتحط عليها بعد الموافقة)'}
      <input dir="ltr" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="01xxxxxxxxx" />
    </label>
    <label>حاجة تحب تقولها للإدارة (اختياري)<textarea rows={2} maxLength={600} value={f.claimMessage} onChange={(e) => set('claimMessage', e.target.value)} /></label>
    <p className="note" style={{ margin: 0 }}>التخصص اللي هيتراجع: {listing.specialtyAr}.</p>
    <div className="chips" style={{ margin: 0 }}>
      <button type="submit" className="chip on" disabled={busy || loading}>{busy ? 'جاري الإرسال...' : 'إرسال طلب الاستلام'}</button>
      <button type="button" className="chip" onClick={() => { setOpen(false); setMsg(''); }}>إلغاء</button>
    </div>
    {msg && <p className="manage-message" role="alert">{msg}</p>}
    <p className="note" style={{ margin: 0 }}>المكان مش بتاعك؟ <a href="/register-clinic">سجّل مكان جديد</a>.</p>
  </form>;
}
