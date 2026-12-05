'use client';

import { useCallback, useEffect, useState } from 'react';
import LoginForm from '../../_components/LoginForm';
import type { LoginResult } from '../../_components/LoginForm';
import { apiBase } from '../../_lib/api-base';

type Slot = { id: string; startsAt: string; endsAt: string; capacity: number; bookedCount: number };
type Schedule = { id: string; weekday: number; startTime: string; endTime: string; effectiveFrom: string; effectiveTo: string | null };
type Service = { id: string; isActive: boolean; bookingMode: string; durationMinutes: number | null; capacity: number; medicalService: { nameAr: string }; branch: { name: string; organization: { name: string } }; schedules: Schedule[] };
type Me = { id: string; fullName: string; professionalBio: string | null; verification: string; specialties: Array<{ specialty: { nameAr: string } }>; services: Service[]; upcomingSlots: Slot[] };

const MODE_AR: Record<string, string> = { DIRECT: 'حجز فوري', REQUEST: 'طلب بيتأكد', CONTACT_ONLY: 'اتصال بس' };
const WD = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const slotFmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
let csrfToken = '';

async function api(path: string, method = 'GET', body?: unknown) {
  const res = await fetch(`${apiBase}${path}`, {
    method, credentials: 'include', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', ...(method !== 'GET' ? { 'x-csrf-token': csrfToken } : {}) },
    body: body ? JSON.stringify(body) : method === 'GET' ? undefined : '{}',
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

/** A doctor's own page: their profile, their services and hours, and the appointment slots customers can take. */
export default function DoctorMePage() {
  const [checking, setChecking] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [bio, setBio] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api('/me/doctor');
    if (r.ok) { const d = r.data as Me; setMe(d); setBio(d.professionalBio ?? ''); setMsg(''); }
    else setMsg(r.status === 404 ? 'الحساب ده مش مربوط بملف طبيب. اطلب من إدارة المنصة تربطه بملفك.' : 'تعذر تحميل بياناتك. جرّب تحديث الصفحة.');
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await api('/auth/me');
        if (alive && r.ok) { csrfToken = (r.data as { csrfToken?: string | null }).csrfToken ?? ''; setSignedIn(true); await load(); }
      } catch { /* not signed in */ }
      if (alive) setChecking(false);
    })();
    return () => { alive = false; };
  }, [load]);

  async function login(identifier: string, password: string): Promise<LoginResult> {
    setMsg('');
    let r: Awaited<ReturnType<typeof api>>;
    try { r = await api('/auth/login', 'POST', { identifier, password }); } catch { return { ok: false, status: 0, networkError: true }; }
    if (!r.ok) return { ok: false, status: r.status };
    csrfToken = (r.data as { csrfToken?: string }).csrfToken ?? '';
    setSignedIn(true); await load();
    return { ok: true, status: r.status };
  }

  async function saveBio() {
    setBusy(true); setMsg('');
    const r = await api('/me/doctor', 'PATCH', { professionalBio: bio });
    setBusy(false);
    setMsg(r.ok ? 'اتحفظت النبذة.' : 'مش اتحفظ. جرّب تاني.');
    if (r.ok) await load();
  }

  const card: React.CSSProperties = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14, margin: '10px 0' };

  return <main className="shell search-page">
    <header className="topbar"><a href="/" className="brand">دليل مطوبس الطبي</a><nav className="top-links"><a href="/staff">الحجوزات</a><span>بياناتي ومواعيدي</span></nav></header>
    {checking && <p className="manage-message">جاري التحقق...</p>}
    {!checking && !signedIn && <section className="manage-panel"><h1>دخول الأطباء</h1><p className="intro">سجّل دخولك بالإيميل والباسورد اللي إدارة المنصة عملتهم لك.</p><LoginForm title="دخول الأطباء" idLabel="الإيميل" idKind="email" submit={login} checking={checking} /></section>}
    {!checking && signedIn && <>
      {msg && <p className="manage-message">{msg}</p>}
      {me && <>
        <section style={card}>
          <p className="eyebrow">د. {me.fullName}</p>
          <p>{me.specialties.map((s) => s.specialty.nameAr).join('، ') || 'بدون تخصص مسجل'} · {me.verification === 'VERIFIED' ? 'موثق' : 'لسه بيتأكد'}</p>
          <label htmlFor="bio" style={{ fontWeight: 700, display: 'block', marginTop: 8 }}>نبذة عنك (بتظهر للمرضى)</label>
          <textarea id="bio" value={bio} onChange={(e) => setBio(e.target.value)} rows={4} maxLength={1500} style={{ width: '100%', padding: 10, font: 'inherit' }} />
          <button type="button" onClick={() => void saveBio()} disabled={busy}>{busy ? 'جاري الحفظ...' : 'حفظ النبذة'}</button>
        </section>

        <section style={card}>
          <h2>خدماتك ومواعيد العمل</h2>
          {me.services.length === 0 && <p>لسه مفيش خدمات مربوطة بيك. إدارة المنشأة بتربط الخدمات بالفروع.</p>}
          {me.services.map((s) => <div key={s.id} style={{ borderTop: '1px solid #e2e8f0', paddingTop: 8, marginTop: 8 }}>
            <p><strong>{s.medicalService.nameAr}</strong> · {s.branch.organization.name} / {s.branch.name} · {MODE_AR[s.bookingMode] ?? s.bookingMode}{s.durationMinutes ? ` · ${s.durationMinutes} دقيقة` : ''}{s.isActive ? '' : ' · موقوفة'}</p>
            {s.schedules.length ? <p>{s.schedules.map((h) => `${WD[h.weekday]} ${h.startTime}-${h.endTime}`).join(' · ')}</p> : <p>مفيش مواعيد عمل مسجلة للخدمة دي.</p>}
          </div>)}
        </section>

        <section style={card}>
          <h2>المواعيد الفاضية الجاية (14 يوم)</h2>
          {me.upcomingSlots.length
            ? <p>{me.upcomingSlots.map((s) => <span key={s.id} className="chip" style={{ marginInlineEnd: 6, marginBottom: 6 }}>{slotFmt.format(new Date(s.startsAt))}{s.capacity > 1 ? ` (${s.capacity - s.bookedCount} متاح)` : ''}</span>)}</p>
            : <p>مفيش مواعيد فاضية متاحة للحجز دلوقتي. المواعيد بتتولد من مواعيد العمل المسجلة، فلما تتسجل هتظهر هنا.</p>}
        </section>
      </>}
    </>}
  </main>;
}
