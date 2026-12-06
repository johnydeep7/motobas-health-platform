'use client';

import { useCallback, useEffect, useState } from 'react';
import LoginForm from '../../_components/LoginForm';
import type { LoginResult } from '../../_components/LoginForm';
import { apiBase } from '../../_lib/api-base';

type Slot = { id: string; startsAt: string; endsAt: string; capacity: number; bookedCount: number };
type Schedule = { id: string; weekday: number; startTime: string; endTime: string; effectiveFrom: string; effectiveTo: string | null };
type Service = { id: string; isActive: boolean; bookingMode: string; durationMinutes: number | null; capacity: number; medicalService: { nameAr: string }; branch: { name: string; organization: { name: string } }; schedules: Schedule[] };
type Me = { id: string; fullName: string; professionalBio: string | null; defaultAppointmentMinutes: number; verification: string; specialties: Array<{ specialty: { nameAr: string } }>; services: Service[]; upcomingSlots: Slot[] };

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
  const [minutes, setMinutes] = useState('20');
  const [hours, setHours] = useState({ weekday: '0', start: '09:00', end: '17:00' });
  const [lineMsg, setLineMsg] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api('/me/doctor');
    if (r.ok) { const d = r.data as Me; setMe(d); setBio(d.professionalBio ?? ''); setMinutes(String(d.defaultAppointmentMinutes ?? 20)); setMsg(''); }
    else setMsg(r.status === 404 ? 'الحساب ده مش مربوط بملف طبيب. اطلب من إدارة المنصة تربطه بملفك.' : 'تعذر تحميل بياناتك. جرّب تحديث الصفحة.');
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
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

  async function saveMinutes() {
    const n = Number(minutes);
    if (!Number.isInteger(n) || n < 5 || n > 240) { setMsg('مدة الكشف لازم تكون بين 5 و240 دقيقة.'); return; }
    setBusy(true); setMsg('');
    const r = await api('/me/doctor', 'PATCH', { defaultAppointmentMinutes: n });
    setBusy(false);
    setMsg(r.ok ? 'اتحفظت مدة الكشف.' : 'مش اتحفظت. جرّب تاني.');
    if (r.ok) await load();
  }

  async function addHours(serviceId: string) {
    setBusy(true); setLineMsg('');
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
    const r = await api(`/me/doctor/services/${serviceId}/hours`, 'POST', {
      weekday: Number(hours.weekday), startTime: hours.start, endTime: hours.end, effectiveFrom: today,
    });
    setBusy(false);
    setLineMsg(r.ok ? 'اتسجلت ساعات العمل. اضغط «ولّد المواعيد» عشان تبقى متاحة للمرضى.' : r.status === 409 ? 'فيه تعارض مع مواعيد تانية لنفس الخدمة.' : 'مش اتسجلت. اتأكد إن البداية قبل النهاية.');
    if (r.ok) await load();
  }

  async function removeHours(serviceId: string, ruleId: string) {
    setBusy(true); setLineMsg('');
    const r = await api(`/me/doctor/services/${serviceId}/hours/${ruleId}`, 'DELETE');
    setBusy(false);
    setLineMsg(r.ok ? 'اتشالت ساعات العمل دي.' : 'مش اتحذفت. جرّب تاني.');
    if (r.ok) await load();
  }

  async function generate(serviceId: string) {
    setBusy(true); setLineMsg('');
    const from = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
    const to = new Date(Date.now() + 14 * 86400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
    const r = await api(`/me/doctor/services/${serviceId}/slots/generate`, 'POST', { fromDate: from, toDate: to });
    setBusy(false);
    const d = r.data as { inserted?: number; attempted?: number };
    setLineMsg(r.ok ? `اتولّد ${d.inserted ?? 0} ميعاد فاضي من ${d.attempted ?? 0}.` : 'مش اتعملوا. اتأكد إن فيه ساعات عمل مسجلة وإن مدة الكشف متظبطة على الخدمة.');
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
          <label htmlFor="mins" style={{ fontWeight: 700, display: 'block', marginTop: 12 }}>مدة الكشف (بالدقايق)</label>
          <p className="note" style={{ margin: '2px 0 6px' }}>دي المدة الافتراضية لكل ميعاد. الإدارة تقدر تغيّرها لكل خدمة لو حبت.</p>
          <input id="mins" type="number" min={5} max={240} value={minutes} onChange={(e) => setMinutes(e.target.value)} style={{ width: 120, padding: 10, font: 'inherit' }} />
          <button type="button" onClick={() => void saveMinutes()} disabled={busy}>حفظ المدة</button>
        </section>

        <section style={card}>
          <h2>خدماتك ومواعيد العمل</h2>
          {me.services.length === 0 && <p>لسه مفيش خدمات مربوطة بيك. إدارة المنشأة بتربط الخدمات بالفروع.</p>}
          {me.services.map((s) => <div key={s.id} style={{ borderTop: '1px solid #e2e8f0', paddingTop: 8, marginTop: 8 }}>
            <p><strong>{s.medicalService.nameAr}</strong> · {s.branch.organization.name} / {s.branch.name} · {MODE_AR[s.bookingMode] ?? s.bookingMode}{s.durationMinutes ? ` · ${s.durationMinutes} دقيقة` : ''}{s.isActive ? '' : ' · موقوفة'}</p>
            {s.schedules.length
              ? <div>{s.schedules.map((h) => <p key={h.id}>{WD[h.weekday]} {h.startTime}-{h.endTime} <button type="button" disabled={busy} onClick={() => void removeHours(s.id, h.id)} style={{ marginInlineStart: 8 }}>شيل</button></p>)}</div>
              : <p>مفيش ساعات عمل مسجلة للخدمة دي.</p>}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
              <select aria-label="اليوم" value={hours.weekday} onChange={(e) => setHours({ ...hours, weekday: e.target.value })}>{WD.map((w, i) => <option key={w} value={i}>{w}</option>)}</select>
              <input aria-label="من" type="time" value={hours.start} onChange={(e) => setHours({ ...hours, start: e.target.value })} />
              <input aria-label="إلى" type="time" value={hours.end} onChange={(e) => setHours({ ...hours, end: e.target.value })} />
              <button type="button" disabled={busy} onClick={() => void addHours(s.id)}>أضف ساعات عمل</button>
              <button type="button" disabled={busy} onClick={() => void generate(s.id)}>ولّد المواعيد (14 يوم)</button>
            </div>
          </div>)}
          {lineMsg && <p className="manage-message">{lineMsg}</p>}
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
