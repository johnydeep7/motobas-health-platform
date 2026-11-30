'use client';

import { useCallback, useEffect, useState } from 'react';
import LoginForm from '../_components/LoginForm';
import type { LoginResult } from '../_components/LoginForm';
import ReportsPanel from '../_components/ReportsPanel';
import PaymentsPanel from '../_components/PaymentsPanel';
import { apiBase } from '../_lib/api-base';

type Membership = { organizationId: string; branchId: string | null; role: string; organization: { name: string } };
type Booking = { paymentMethod?: string; payment?: { status: string } | null; id: string; publicReference: string; patientNameSnapshot: string; patientPhoneSnapshot: string; status: string; mode: string; preferredStartAt: string | null; confirmedStartAt: string | null; operationalNote: string | null; branchServiceId: string };
type Slot = { id: string; startsAt: string; capacity: number; bookedCount: number; status: string };
const fmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
const timeOnly = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });
let csrfToken = ''; // returned by /auth/login; the cookie itself is scoped to the API path and not readable here
const csrf = () => csrfToken;

async function api(path: string, method = 'GET', body?: unknown) {
  const res = await fetch(`${apiBase}${path}`, { method, credentials: 'include', cache: 'no-store', headers: { 'Content-Type': 'application/json', ...(method !== 'GET' ? { 'x-csrf-token': csrf() } : {}) }, body: body ? JSON.stringify(body) : method === 'POST' ? '{}' : undefined });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export default function StaffPage() {
  const [checking, setChecking] = useState(true);
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  const [scope, setScope] = useState('');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [status, setStatus] = useState('');
  const [msg, setMsg] = useState('');
  const [picker, setPicker] = useState<{ booking: Booking; date: string; slots: Slot[] } | null>(null);
  const [view, setView] = useState<'list' | 'reports' | 'payments'>('list');
  const [issued, setIssued] = useState<{ ref: string; token: string } | null>(null);

  const load = useCallback(async (s: string, st: string) => {
    const [org, branch] = s.split('|'); if (!org || !branch) return;
    if (branch === 'ALL') { setBookings([]); setView('reports'); return; }
    const r = await api(`/bookings/organizations/${org}/branches/${branch}${st ? `?status=${st}` : ''}`);
    if (r.ok) setBookings((r.data as { bookings: Booking[] }).bookings); else setMsg('تعذر تحميل الحجوزات.');
  }, []);

  const enter = useCallback((user: { memberships: Membership[] }) => {
    const ms = user.memberships.filter((m) => m.branchId || ['OWNER', 'MANAGER'].includes(m.role));
    setMemberships(ms);
    if (ms[0]) { const sc = `${ms[0].organizationId}|${ms[0].branchId ?? 'ALL'}`; setScope(sc); void load(sc, ''); }
    else setMsg('الحساب مش مربوط بفرع. اطلب من المدير يضيفك على فرع.');
  }, [load]);

  // Reload or reopen the page: pick the session up again instead of asking for the password.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await api('/auth/me');
        if (alive && r.ok) { csrfToken = (r.data as { csrfToken?: string | null }).csrfToken ?? ''; enter((r.data as { user: { memberships: Membership[] } }).user); }
      } catch { /* not signed in */ }
      if (alive) setChecking(false);
    })();
    return () => { alive = false; };
  }, [enter]);

  async function login(identifier: string, password: string): Promise<LoginResult> {
    setMsg('');
    let r: Awaited<ReturnType<typeof api>>;
    try { r = await api('/auth/login', 'POST', { identifier, password }); } catch { return { ok: false, status: 0, networkError: true }; }
    if (!r.ok) return { ok: false, status: r.status };
    csrfToken = (r.data as { csrfToken?: string }).csrfToken ?? '';
    enter((r.data as { user: { memberships: Membership[] } }).user);
    return { ok: true, status: r.status };
  }
  async function act(b: Booking, action: 'cancel' | 'reissue-token') {
    const [org, branch] = scope.split('|'); setMsg('');
    if (action === 'cancel' && !window.confirm(`إلغاء الحجز ${b.publicReference}؟`)) return;
    const r = await api(`/bookings/organizations/${org}/branches/${branch}/${b.id}/${action}`, 'POST');
    if (!r.ok) { setMsg('العملية فشلت أو مش مسموحة لدورك.'); return; }
    if (action === 'reissue-token') setIssued({ ref: b.publicReference, token: (r.data as { manageToken: string }).manageToken });
    void load(scope, status);
  }
  async function openPicker(b: Booking, date: string) {
    const [org, branch] = scope.split('|');
    setPicker({ booking: b, date, slots: [] });
    if (!date) return;
    const r = await api(`/organizations/${org}/branches/${branch}/services/${b.branchServiceId}/schedule/slots?from=${date}&to=${date}`);
    if (r.ok) setPicker({ booking: b, date, slots: (r.data as Slot[]).filter((x) => x.status === 'OPEN' && x.bookedCount < x.capacity && new Date(x.startsAt) > new Date()) });
    else setMsg('تعذر تحميل المواعيد.');
  }
  async function assign(slotId: string) {
    if (!picker) return;
    const [org, branch] = scope.split('|'); const b = picker.booking;
    const action = b.status === 'PENDING' ? 'confirm' : 'reschedule';
    const r = await api(`/bookings/organizations/${org}/branches/${branch}/${b.id}/${action}`, 'POST', { slotId });
    if (!r.ok) { setMsg(r.status === 409 ? 'الموعد ده مبقاش متاح أو الحجز اتغير. اختار موعد تاني.' : 'العملية فشلت أو مش مسموحة لدورك.'); return; }
    setMsg(action === 'confirm' ? 'تم تأكيد الحجز.' : 'تم تغيير الموعد.'); setPicker(null); void load(scope, status);
  }
  const api2 = useCallback(async (path: string) => { const r = await api(path); return { ok: r.ok, data: r.data }; }, []);
  const isOwner = !!memberships?.some((m) => m.organizationId === scope.split('|')[0] && m.role === 'OWNER' && !m.branchId);
  const api3 = useCallback((path: string, method?: string, body?: unknown) => api(path, method, body), []);
  const clinicWide = scope.endsWith('|ALL');
  async function logout() { await api('/auth/logout', 'POST'); csrfToken = ''; setMemberships(null); setBookings([]); setIssued(null); }

  return <main className="shell manage-page">
    <header className="topbar"><a href="/" className="brand">دليل مطوبس الطبي</a><nav className="top-links"><span>لوحة الاستقبال</span></nav></header>
    {!memberships ? <LoginForm title="دخول الموظفين" idLabel="البريد الإلكتروني أو رقم الموبايل" idKind="identifier" submit={login} checking={checking}
      intro="للعيادات والمعامل: ادخل بالحساب اللي المدير عملهولك."
      footer={<><p className="security-note">نسيت كلمة المرور؟ كلّم مدير المنشأة يعيد ضبطها لك.</p>{msg && <p className="manage-message">{msg}</p>}</>} />
    : <section className="results-head">
      <h1>الحجوزات</h1>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <select value={scope} onChange={(e) => { setScope(e.target.value); void load(e.target.value, status); }}>{memberships.map((m) => <option key={`${m.organizationId}${m.branchId}${m.role}`} value={`${m.organizationId}|${m.branchId ?? 'ALL'}`}>{m.organization.name} ({m.role}){m.branchId ? '' : ' - كل الفروع'}</option>)}</select>
        <select value={status} onChange={(e) => { setStatus(e.target.value); void load(scope, e.target.value); }}><option value="">كل الحالات</option><option value="PENDING">قيد المراجعة</option><option value="CONFIRMED">مؤكد</option><option value="CANCELLED">ملغي</option><option value="EXPIRED">منتهي</option></select>
        <button type="button" onClick={() => setView(view === 'reports' ? 'list' : 'reports')}>{view === 'reports' ? 'الحجوزات' : 'التقارير والإحصائيات'}</button>{isOwner && <button type="button" onClick={() => setView(view === 'payments' ? 'list' : 'payments')}>{view === 'payments' ? 'رجوع' : 'الدفع الأونلاين'}</button>}<button type="button" className="danger-button" onClick={() => void logout()}>خروج</button></div>
      {msg && <p className="manage-message">{msg}</p>}
      {picker && <div className="manage-message"><strong>اختار موعد لـ {picker.booking.patientNameSnapshot}</strong><br /><input type="date" aria-label="اليوم" value={picker.date} onChange={(e) => void openPicker(picker.booking, e.target.value)} />
        {picker.date && (picker.slots.length ? picker.slots.map((sl) => <button key={sl.id} type="button" style={{ margin: 4 }} onClick={() => void assign(sl.id)}>{timeOnly.format(new Date(sl.startsAt))}</button>) : <p>مفيش مواعيد فاضية في اليوم ده.</p>)}
        <button type="button" style={{ margin: 4 }} onClick={() => setPicker(null)}>إغلاق</button></div>}
      {issued && <p className="manage-message">رمز جديد للحجز {issued.ref}: <strong dir="ltr">{issued.token}</strong> (يظهر مرة واحدة، ابعته للمريض).</p>}
      {view === 'payments' && isOwner ? <PaymentsPanel call={api3} organizationId={scope.split('|')[0]} /> : null}
      {view === 'reports' ? <ReportsPanel load={api2} base={clinicWide ? `/bookings/organizations/${scope.split('|')[0]}` : `/bookings/organizations/${scope.split('|')[0]}/branches/${scope.split('|')[1]}`} /> : null}
      {view === 'list' && <div className="results-list">{bookings.length ? bookings.map((b) => <article className="result-card" key={b.id}>
        <h2>{b.patientNameSnapshot} <span className="result-type">{b.status}</span></h2><p>{b.paymentMethod === 'ONLINE' ? (b.payment?.status === 'PAID' ? 'مدفوع أونلاين' : b.payment?.status === 'REFUND_DUE' ? 'مستحق رد المبلغ' : 'أونلاين: لسه ما اتدفعش') : 'كاش في العيادة'}</p>
        <p dir="ltr" style={{ textAlign: 'right' }}>{b.patientPhoneSnapshot} · {b.publicReference}</p>
        <p>{b.confirmedStartAt ? `الموعد: ${fmt.format(new Date(b.confirmedStartAt))}` : b.preferredStartAt ? `الوقت المفضل: ${fmt.format(new Date(b.preferredStartAt))}` : ''}</p>
        {['PENDING', 'CONFIRMED'].includes(b.status) && <div className="result-meta">{(b.mode === 'REQUEST' && b.status === 'PENDING') || (b.status === 'CONFIRMED') ? <button type="button" onClick={() => void openPicker(b, '')}>{b.status === 'PENDING' ? 'تأكيد' : 'تغيير الموعد'}</button> : null}<button type="button" onClick={() => void act(b, 'reissue-token')}>رمز إدارة جديد</button><button type="button" className="danger-button" onClick={() => void act(b, 'cancel')}>إلغاء</button></div>}
      </article>) : <div className="empty-state"><h2>مفيش حجوزات</h2></div>}</div>}
      
    </section>}
  </main>;
}
