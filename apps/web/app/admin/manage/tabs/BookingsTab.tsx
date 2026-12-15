'use client';

import { useCallback, useEffect, useState } from 'react';
import { BOOKING_STATUS, BOOKING_SOURCE } from '../labels';
import { DeleteBtn, ReasonBtn, errOf } from '../shared';
import { api } from '../shared';
import type { Json, Org, AdminBooking } from '../types';
import { formatPrice } from '../../../_lib/facility';
import DatePicker from '../../../_components/DatePicker';

export function BookingsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const EMPTY = { search: '', status: '', organizationId: '', from: '', to: '' };
  const [items, setItems] = useState<AdminBooking[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v) p.set(k, v);
    const r = await api(`/manage/bookings?${p.toString()}`);
    if (r.ok) { setItems((r.data as { bookings: AdminBooking[] }).bookings); setLoaded(true); } else setMsg(errOf(r.data as Json));
  }, [filters, setMsg]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void (async () => { const r = await api('/manage/organizations'); if (r.ok) setOrgs(r.data as Org[]); })(); }, []);
  const fmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
  const set = (k: keyof typeof EMPTY, v: string) => setFilters((f) => ({ ...f, [k]: v }));
  const filtered = Object.values(filters).some(Boolean);
  return <>
    <h2>الحجوزات ({items.length})</h2>
    <p>كل الحجوزات على المنصة من كل العيادات. الإلغاء بيرجّع الميعاد متاح تاني للمرضى، والحذف بيشيل الحجز خلاص بعد ما يتلغي.</p>
    <div className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      <input aria-label="بحث في الحجوزات" placeholder="رقم الحجز أو اسم/تليفون المريض أو الخدمة أو العيادة" value={search} onChange={(e) => setSearch(e.target.value)} style={{ padding: 6, minWidth: 240 }} />
      <button type="button" onClick={() => set('search', search.trim())}>بحث</button>
      <select aria-label="حالة الحجز" value={filters.status} onChange={(e) => set('status', e.target.value)}>
        <option value="">كل الحالات</option>{Object.entries(BOOKING_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <select aria-label="عيادة الحجز" value={filters.organizationId} onChange={(e) => set('organizationId', e.target.value)}>
        <option value="">كل العيادات</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>من <DatePicker ariaLabel="من تاريخ" value={filters.from} onChange={(v) => set('from', v)} /></label>
      <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>إلى <DatePicker ariaLabel="إلى تاريخ" value={filters.to} onChange={(v) => set('to', v)} /></label>
      {filtered && <button type="button" onClick={() => { setSearch(''); setFilters(EMPTY); }}>مسح الفلاتر</button>}
    </div>
    <div className="results-list">{!loaded ? <p className="manage-message">جاري التحميل...</p> : items.length ? items.map((b) => {
      const at = b.confirmedStartAt ?? b.preferredStartAt;
      const canCancel = b.status === 'PENDING' || b.status === 'CONFIRMED';
      return <article className="result-card" key={b.id}>
        <h2>{b.patientNameSnapshot} <span className="result-type">{BOOKING_STATUS[b.status] ?? b.status}</span></h2>
        <p>{b.clinic.name} - {b.branch.name} · {b.service}{b.doctor ? ` · د. ${b.doctor}` : ''}</p>
        <p>{b.publicReference} · {at ? fmt.format(new Date(at)) : 'من غير ميعاد محدد'} · {b.patientPhoneSnapshot} · {b.mode === 'DIRECT' ? 'ميعاد محدد' : 'طلب ميعاد'} · {BOOKING_SOURCE[b.source] ?? b.source}</p>
        {b.operationalNote ? <p>ملاحظة: {b.operationalNote}</p> : null}
        {b.payment ? <p>دفع: {b.payment.status === 'PAID' ? 'مدفوع' : b.payment.status === 'PENDING' ? 'معلق' : b.payment.status} · {formatPrice(b.payment.amountCents / 100, b.payment.currency)}</p> : null}
        {b.cancellationReason ? <p>سبب الإلغاء: {b.cancellationReason}</p> : null}
        <div className="result-meta">
          <ConsentView bookingId={b.id} />
          {canCancel && <ReasonBtn label="إلغاء الحجز" danger onRun={async (reason) => { const r = await api(`/manage/bookings/${b.id}/cancel`, 'POST', { reason }); if (!r.ok) return errOf(r.data as Json); setMsg('اتلغى الحجز ورجع الميعاد متاح.'); void load(); return ''; }} />}
          <DeleteBtn name={b.publicReference} onDelete={async (reason) => { const r = await api(`/manage/bookings/${b.id}`, 'DELETE', { reason, confirmName: b.publicReference }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحذف الحجز.'); void load(); return ''; }} />
        </div>
      </article>;
    }) : <div className="empty-state"><p>مفيش حجوزات مطابقة للفلاتر دي.</p></div>}</div>
  </>;
}

export function ConsentView({ bookingId }: { bookingId: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ consent: { version: string; textAr: string; channel: string; acceptedAt: string; attestedBy: { displayName: string } | null } | null } | null>(null);
  const [err, setErr] = useState('');
  const fmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
  async function toggle() {
    if (open) { setOpen(false); return; }
    setOpen(true);
    if (data || err) return;
    const r = await api(`/manage/bookings/${bookingId}/consent`);
    if (r.ok) setData(r.data as typeof data); else setErr(errOf(r.data as Json));
  }
  return <div>
    <button type="button" onClick={() => void toggle()}>موافقة المريض</button>
    {open && (err ? <p>{err}</p> : !data ? <p>جاري التحميل...</p> : !data.consent
      ? <p>مفيش موافقة مسجّلة على الحجز ده (حجز قديم أو اتاخد قبل ما نسجّل الموافقة).</p>
      : <>
        <p>النسخة {data.consent.version} · {data.consent.channel === 'PHONE' ? `تليفون${data.consent.attestedBy ? ` (${data.consent.attestedBy.displayName})` : ''}` : 'الموقع'} · {fmt.format(new Date(data.consent.acceptedAt))}</p>
        <pre style={{ whiteSpace: 'pre-wrap', font: 'inherit', background: '#f7faf9', border: '1px solid var(--line)', borderRadius: 10, padding: 12 }}>{data.consent.textAr}</pre>
      </>)}
  </div>;
}
