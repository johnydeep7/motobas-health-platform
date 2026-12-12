'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiBase } from '../../_lib/api-base';
import { filterListings, hoursSummary } from '../../_lib/directory-admin';
import LoginForm from '../../_components/LoginForm';
import FacilityPagePanel from '../../_components/FacilityPagePanel';
import SecurityPanel from '../../_components/SecurityPanel';
import AnnouncementsPanel from '../../_components/AnnouncementsPanel';
import GrowthPanel from '../../_components/GrowthPanel';
import ReviewQueuePanel from '../../_components/ReviewQueuePanel';
import PasswordAction from '../../_components/PasswordAction';
import AdminInboxPanel from '../../_components/AdminInboxPanel';
import SiteContactSettingsPanel from '../../_components/SiteContactSettingsPanel';
import type { LoginResult } from '../../_components/LoginForm';
import { apiClient, getCsrfToken, setCsrfToken } from '../../_lib/api-client';

type Json = Record<string, unknown>;
type Village = { id: string; nameAr: string; _count?: { branches: number } };
type District = { id: string; nameAr: string; villages: Village[] };
type Gov = { id: string; nameAr: string; districts: District[] };
type BranchSvc = { id: string; isActive: boolean; bookingMode: string; price: string | number | null; currency: string; durationMinutes: number | null; capacity: number; bufferMinutes: number; homeCollectionAvailable: boolean; acceptsOnlinePayment: boolean; preparationInstructions: string | null; medicalService: { id: string; nameAr: string }; doctor: { id: string; fullName: string; verification: string } | null; _count: { bookings: number } };
type Branch = { id: string; name: string; addressLine: string; isActive: boolean; phone: string | null; directions: string | null; village: { id: string; nameAr: string; district: { id: string; nameAr: string } }; services: BranchSvc[] };
type Org = { id: string; name: string; type: string; verificationStatus: string; paymentDestination: string; paymentAccount: { id: string } | null; branches: Branch[]; _count: { memberships: number }; isFeatured?: boolean };
type MedSvc = { id: string; nameAr: string; nameEn: string | null; category: string; description: string | null; isActive: boolean; _count: { offerings: number } };
type Doctor = { id: string; fullName: string; professionalBio: string | null; credentialRef: string | null; verification: string; specialties: { specialty: { id: string; nameAr: string } }[]; organizationLinks: { isActive: boolean; branch: { id: string; name: string; organization: { id: string; name: string } } }[]; _count: { services: number } };
type Specialty = { id: string; nameAr: string; nameEn: string | null; _count: { doctors: number } };
type DayHours = { weekday: number; closed: boolean; windows: Array<{ opensAt: string; closesAt: string; endsNextDay?: boolean }> };
type Listing = { id: string; kind: string; nameAr: string; specialtyAr: string; villageNameAr: string; addressText: string | null; phone: string | null; notes: string | null; verificationStatus: string; organizationId: string | null; isFeatured?: boolean; organization: { id: string; name: string } | null; hours: { note: string | null; checkedAt: string | null; days: DayHours[] } | null; sources: Array<{ url?: string | null; label?: string | null }> | null };
type Claim = { id: string; status: string; contactName: string; contactPhone: string | null; contactEmail: string | null; submittedPlacePhone: string | null; specialtyAr: string | null; message: string | null; createdAt: string; decidedAt: string | null; listing: { id: string; nameAr: string; kind: string; villageNameAr: string; phone: string | null; organizationId: string | null }; organization: { id: string; name: string; verificationStatus: string } | null; user: { id: string; displayName: string; email: string | null; phone: string | null } | null };
type UserRow = { id: string; email: string | null; phone: string | null; displayName: string; status: string; createdAt: string; memberships: { id: string; role: string; status: string; organization: { id: string; name: string } }[]; doctorProfile: { id: string } | null; patientProfile: { id: string } | null };
type Member = { id: string; role: string; status: string; branchName: string | null; userId: string; displayName: string; email: string | null; userStatus: string };
type Payment = { id: string; status: string; amountCents: number; currency: string; provider: string; destination: string; paidAt: string | null; createdAt: string; bookingReference: string; bookingStatus: string; serviceName: string; branchName: string; organizationName: string };
type AdminBooking = { id: string; publicReference: string; patientNameSnapshot: string; patientPhoneSnapshot: string; status: string; mode: string; source: string; preferredStartAt: string | null; confirmedStartAt: string | null; confirmedEndAt: string | null; operationalNote: string | null; cancellationReason: string | null; createdAt: string; paymentMethod: string; payment: { status: string; amountCents: number; currency: string; destination: string } | null; branch: { id: string; name: string; phone: string | null }; clinic: { id: string; name: string }; service: string; doctor: string | null; price: string | number | null; currency: string };
type FunnelRow = { channel: string; searches: number; placeViews: number; bookingStarted: number; bookingConfirmed: number };
type Analytics = { days: number; totals: { pageViews: Record<string, number>; providerViews: Record<string, number>; contactTaps: Record<string, number>; bookings: { bySourceStatus: { source: string; status: string; count: number }[] } }; perOrganization: { organizationId: string; name: string; views: number; contactTaps: Record<string, number> }[]; perListing: { directoryListingId: string; name: string; events: number }[]; bookingsPerOrganization: { organizationId: string; name: string; bookings: number; confirmed: number }[]; funnel?: { searches: number; placeViews: number; bookingStarted: number; bookingConfirmed: number }; channels?: FunnelRow[]; topSearches?: { words: string; count: number }[] };

const ORG_TYPES: Record<string, string> = { CLINIC: 'عيادة', LABORATORY: 'معمل', RADIOLOGY: 'أشعة', INDIVIDUAL_PRACTICE: 'عيادة فردية', PHARMACY: 'صيدلية', HOSPITAL: 'مستشفى', MEDICAL_COMPLEX: 'مجمع طبي', OPTICS: 'نظارات وبصريات', MEDICAL_SUPPLIES: 'مستلزمات طبية' };
const ORG_STATUS: Record<string, string> = { UNVERIFIED: 'غير موثقة', PENDING: 'قيد المراجعة', VERIFIED: 'موثقة', REJECTED: 'مرفوضة', SUSPENDED: 'موقوفة' };
const CATEGORIES: Record<string, string> = { CONSULTATION: 'كشف', LAB_TEST: 'تحليل', RADIOLOGY_EXAM: 'أشعة', OTHER: 'خدمة' };
const ROLES: Record<string, string> = { OWNER: 'مالك', MANAGER: 'مدير', DOCTOR: 'طبيب', RECEPTION: 'استقبال', STAFF: 'موظف' };
const CHANNEL_AR: Record<string, string> = { WHATSAPP: 'واتساب', FACEBOOK: 'فيسبوك', INSTAGRAM: 'انستجرام', TIKTOK: 'تيك توك', GOOGLE: 'جوجل', DIRECT: 'مباشر', OTHER: 'مصدر تاني', UNKNOWN: 'مش متسجل' };
const KINDS: Record<string, string> = { HOSPITAL: 'مستشفى', CLINIC: 'عيادة', PHARMACY: 'صيدلية', DOCTOR: 'طبيب', LAB: 'معمل', RADIOLOGY: 'أشعة', FAMILY_HEALTH_UNIT: 'وحدة صحية', OPTICS: 'نظارات وبصريات', MEDICAL_SUPPLIES: 'مستلزمات طبية' };
const BOOKING_STATUS: Record<string, string> = { PENDING: 'قيد المراجعة', CONFIRMED: 'مؤكد', CHECKED_IN: 'وصل', COMPLETED: 'تمت الزيارة', CANCELLED: 'ملغي', NO_SHOW: 'لم يحضر', EXPIRED: 'منتهي' };
const BOOKING_SOURCE: Record<string, string> = { WEBSITE: 'الموقع', APP: 'التطبيق', PHONE: 'تليفون', WALK_IN: 'حضور شخصي', ADMIN: 'إدارة' };
const WEEKDAYS: string[] = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

const api = apiClient('/platform-admin');

function DeleteBtn({ name, onDelete, small }: { name: string; onDelete: (reason: string) => Promise<string>; small?: boolean }) {
  const [open, setOpen] = useState(false); const [confirm, setConfirm] = useState(''); const [reason, setReason] = useState(''); const [err, setErr] = useState('');
  if (!open) return <button type="button" className="danger-button" style={small ? { fontSize: 12, padding: '4px 8px' } : undefined} onClick={() => setOpen(true)}>حذف</button>;
  return <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 4, border: '1px solid #d33', borderRadius: 8, padding: 8, margin: 4 }}>
    <input aria-label="سبب الحذف" placeholder="سبب الحذف (5 حروف على الأقل)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ padding: 6 }} />
    <input aria-label="تأكيد الاسم" placeholder={`اكتب الاسم للتأكيد: ${name}`} value={confirm} onChange={(e) => setConfirm(e.target.value)} style={{ padding: 6 }} />
    {err && <span style={{ color: '#b00', fontSize: 12 }}>{err}</span>}
    <span><button type="button" className="danger-button" onClick={() => { if (reason.trim().length < 5) { setErr('اكتب سبب 5 حروف على الأقل.'); return; } if (confirm.trim() !== name.trim()) { setErr('الاسم غير مطابق.'); return; } void onDelete(reason.trim()).then((m) => { if (m) setErr(m); else setOpen(false); }); }}>تأكيد الحذف</button>
    <button type="button" onClick={() => setOpen(false)}>إلغاء</button></span>
  </span>;
}

function ReasonBtn({ label, danger, onRun }: { label: string; danger?: boolean; onRun: (reason: string) => Promise<string> }) {
  const [open, setOpen] = useState(false); const [reason, setReason] = useState(''); const [err, setErr] = useState('');
  if (!open) return <button type="button" className={danger ? 'danger-button' : undefined} onClick={() => setOpen(true)}>{label}</button>;
  return <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
    <input aria-label="سبب القرار" placeholder="سبب القرار (5 حروف+)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ padding: 6 }} />
    {err && <span style={{ color: '#b00', fontSize: 12 }}>{err}</span>}
    <button type="button" onClick={() => { if (reason.trim().length < 5) { setErr('اكتب سبب 5 حروف على الأقل.'); return; } void onRun(reason.trim()).then((m) => { if (m) setErr(m); else { setOpen(false); setReason(''); } }); }}>تنفيذ</button>
    <button type="button" onClick={() => setOpen(false)}>إلغاء</button>
  </span>;
}


type EField = { key: string; label: string; value: string | number | null | undefined; type?: 'text' | 'number' | 'select'; options?: [string, string][] };
/** Inline edit form: shows the current values, sends only what changed. */
function EditBtn({ fields, onSave, needReason, small, label }: { fields: EField[]; onSave: (changes: Record<string, string | number>, reason: string) => Promise<string>; needReason?: boolean; small?: boolean; label?: string }) {
  const init = () => Object.fromEntries(fields.map((f) => [f.key, f.value == null ? '' : String(f.value)]));
  const [open, setOpen] = useState(false); const [v, setV] = useState<Record<string, string>>(init); const [reason, setReason] = useState(''); const [err, setErr] = useState('');
  if (!open) return <button type="button" style={small ? { fontSize: 12, padding: '4px 8px' } : undefined} onClick={() => { setV(init()); setErr(''); setReason(''); setOpen(true); }}>{label ?? 'تعديل'}</button>;
  return <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 4, border: '1px solid #1a7f5a', borderRadius: 8, padding: 8, margin: 4 }}>
    {fields.map((f) => <label key={f.key} style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>{f.label}
      {f.type === 'select'
        ? <select aria-label={f.label} value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })}>{(f.options ?? []).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        : <input aria-label={f.label} type={f.type === 'number' ? 'number' : 'text'} value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} style={{ padding: 6 }} />}
    </label>)}
    {needReason && <input aria-label="سبب التعديل" placeholder="سبب التعديل (5 حروف+)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ padding: 6 }} />}
    {err && <span style={{ color: '#b00', fontSize: 12 }}>{err}</span>}
    <span><button type="button" onClick={() => {
      const changes: Record<string, string | number> = {};
      for (const f of fields) { const nv = v[f.key].trim(); const ov = f.value == null ? '' : String(f.value); if (nv !== ov && nv !== '') changes[f.key] = f.type === 'number' ? Number(nv) : nv; }
      if (!Object.keys(changes).length) { setErr('مفيش تغيير.'); return; }
      if (needReason && reason.trim().length < 5) { setErr('اكتب سبب 5 حروف على الأقل.'); return; }
      void onSave(changes, reason.trim()).then((m) => { if (m) setErr(m); else setOpen(false); });
    }}>حفظ</button> <button type="button" onClick={() => setOpen(false)}>إلغاء</button></span>
  </span>;
}

/** "09:00-14:00, 17:00-22:00" as the admin writes it. An empty field means the day's hours are unknown, not closed. */
function parseWindows(text: string): { windows: Array<{ opensAt: string; closesAt: string; endsNextDay: boolean }>; error: string } {
  const windows: Array<{ opensAt: string; closesAt: string; endsNextDay: boolean }> = [];
  for (const part of text.split(/[،,]/).map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})(\+1)?$/.exec(part);
    if (!m) return { windows: [], error: `اكتب الوقت بالشكل 09:00-14:00 (أو 08:00-01:00+1 لو بيفضل فاتح بعد نص الليل). لقيته: ${part}` };
    const [oh, om, ch, cm] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
    if (oh > 23 || ch > 23 || om > 59 || cm > 59) return { windows: [], error: `الوقت ${part} مش صحيح.` };
    const opensAt = `${String(oh).padStart(2, '0')}:${m[2]}`;
    const closesAt = `${String(ch).padStart(2, '0')}:${m[4]}`;
    if (closesAt === opensAt) return { windows: [], error: `وقت الفتح والإغلاق مش ممكن يكونوا نفس الحاجة (${part}).` };
    // Only an explicit +1 says the place stays open past midnight; anything else must close after it opens.
    const endsNextDay = m[5] === '+1';
    if (endsNextDay && closesAt > opensAt) return { windows: [], error: `لو كتبت +1 وقت الإغلاق لازم يكون قبل الفتح (${part}).` };
    if (!endsNextDay && closesAt < opensAt) return { windows: [], error: `وقت الإغلاق لازم يكون بعد الفتح (${part}). لو المكان بيفضل فاتح بعد نص الليل اكتب +1 بعد الوقت زي 08:00-01:00+1.` };
    if (endsNextDay && windows.some((w) => w.endsNextDay)) return { windows: [], error: 'فترة واحدة بس في اليوم ممكن تعدي نص الليل.' };
    if (endsNextDay && windows.length) return { windows: [], error: 'الفترة اللي بتعدي نص الليل لازم تكون لوحدها في اليوم.' };
    windows.push({ opensAt, closesAt, endsNextDay });
  }
  return { windows, error: '' };
}

/**
 * The opening-hours editor of one directory place. A day can be closed, open for up to three periods, or left empty
 * when nobody published its hours; nothing is guessed, and the page shows an empty day as "مش معروف".
 */
function HoursBtn({ listing, onSaved, setMsg }: { listing: Listing; onSaved: () => void; setMsg: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [days, setDays] = useState<Array<{ closed: boolean; text: string }>>([]);
  function start() {
    setDays(Array.from({ length: 7 }, (_, i) => {
      const d = listing.hours?.days.find((x) => x.weekday === i);
      if (!d) return { closed: false, text: '' };
      if (d.closed) return { closed: true, text: '' };
      return { closed: false, text: d.windows.map((w) => `${w.opensAt}-${w.closesAt}${w.endsNextDay ? '+1' : ''}`).join(', ') };
    }));
    setNote(listing.hours?.note ?? ''); setReason(''); setErr(''); setOpen(true);
  }
  async function save() {
    if (reason.trim().length < 5) { setErr('اكتب سبب التعديل (5 حروف على الأقل).'); return; }
    const payloadDays: Array<{ weekday: number; closed: boolean; windows: Array<{ opensAt: string; closesAt: string; endsNextDay: boolean }> }> = [];
    for (let i = 0; i < 7; i++) {
      const day = days[i];
      if (day.closed) { payloadDays.push({ weekday: i, closed: true, windows: [] }); continue; }
      if (!day.text.trim()) continue;
      const parsed = parseWindows(day.text);
      if (parsed.error) { setErr(`${WEEKDAYS[i]}: ${parsed.error}`); return; }
      if (parsed.windows.length) payloadDays.push({ weekday: i, closed: false, windows: parsed.windows });
    }
    setBusy(true);
    const r = await api(`/manage/directory-listings/${listing.id}/hours`, 'PUT', { days: payloadDays, note: note.trim(), reason: reason.trim() });
    setBusy(false);
    if (!r.ok) { setErr(errOf(r.data as Json)); return; }
    setMsg(payloadDays.length ? 'اتحفظت مواعيد العمل.' : 'اتمسحت المواعيد، والصفحة هتقول إنها مش منشورة.');
    setOpen(false); onSaved();
  }
  if (!open) return <button type="button" onClick={start}>{listing.hours ? 'المواعيد ✓' : 'المواعيد'}</button>;
  return <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 6, border: '1px solid #1a7f5a', borderRadius: 8, padding: 8, margin: 4, minWidth: 280 }}>
    <strong style={{ fontSize: 13 }}>مواعيد العمل</strong>
    <span style={{ fontSize: 12, color: '#555' }}>كل يوم: وقت الفتح والإغلاق زي 09:00-14:00، وفترة تانية بعد فاصلة لو فيه. سيب اليوم فاضي لو المواعيد مش منشورة، وعلّم «مقفول» لو المكان بيقفل اليوم ده. لو بيفضل فاتح بعد نص الليل اكتب +1 بعد وقت الإغلاق زي 08:00-01:00+1.</span>
    {listing.hours?.checkedAt ? <span style={{ fontSize: 12, color: '#555' }}>آخر مراجعة للمواعيد: {new Date(`${listing.hours.checkedAt}T12:00:00+02:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })}</span> : null}
    {WEEKDAYS.map((day, i) => <span key={day} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <span style={{ width: 60, fontSize: 12 }}>{day}</span>
      <input aria-label={`مواعيد ${day}`} placeholder="09:00-14:00" dir="ltr" value={days[i]?.text ?? ''} disabled={days[i]?.closed}
        onChange={(e) => setDays(days.map((d, j) => (j === i ? { ...d, text: e.target.value } : d)))} style={{ padding: 6, flex: 1 }} />
      <label style={{ fontSize: 12, display: 'inline-flex', gap: 4, alignItems: 'center' }}>
        <input type="checkbox" checked={days[i]?.closed ?? false}
          onChange={(e) => setDays(days.map((d, j) => (j === i ? { closed: e.target.checked, text: '' } : d)))} /> مقفول
      </label>
    </span>)}
    <input aria-label="ملحوظة المواعيد" placeholder="ملحوظة تظهر تحت الجدول (اختياري)" value={note} onChange={(e) => setNote(e.target.value)} style={{ padding: 6 }} />
    <input aria-label="سبب التعديل" placeholder="سبب التعديل (5 حروف على الأقل)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ padding: 6 }} />
    {err && <span style={{ color: '#b00', fontSize: 12 }}>{err}</span>}
    <span><button type="button" disabled={busy} onClick={() => void save()}>{busy ? 'جاري الحفظ...' : 'حفظ المواعيد'}</button> <button type="button" onClick={() => setOpen(false)}>إلغاء</button></span>
  </span>;
}

/** Reads coordinates from a pasted Google Maps / OpenStreetMap link or a plain "lat,lng" pair. Short links (goo.gl) cannot be read here. */
function parseMapLink(input: string): { latitude: number; longitude: number } | null {
  const t = decodeURIComponent(input.trim()).slice(0, 2048); // a link longer than this is not a real map link
  // Every repetition is bounded and no two quantifiers can match the same characters, so a pasted
  // hostile link cannot make this parsing super-linear (Sonar S8786).
  const pats = [
    /@(-?\d{1,3}\.\d{1,20}),(-?\d{1,3}\.\d{1,20})/,
    /!3d(-?\d{1,3}\.\d{1,20})!4d(-?\d{1,3}\.\d{1,20})/,
    /[?&](?:q|ll|query|center)=(-?\d{1,3}\.\d{1,20})[ ,]+(-?\d{1,3}\.\d{1,20})/,
    /mlat=(-?\d{1,3}\.\d{1,20})&mlon=(-?\d{1,3}\.\d{1,20})/,
    /^(-?\d{1,3}\.\d{1,20})[ ,]+(-?\d{1,3}\.\d{1,20})$/,
  ];
  for (const re of pats) { const m = re.exec(t); if (m) { const a = Number(m[1]); const b = Number(m[2]); if (Math.abs(a) <= 90 && Math.abs(b) <= 180) return { latitude: a, longitude: b }; } }
  return null;
}
/** Turns the optional mapUrl field of a form into latitude/longitude; returns an error text when the link cannot be read. */
function withLocation(c: Record<string, string | number>): { body: Record<string, string | number>; error: string } {
  const { mapUrl, ...rest } = c; const body: Record<string, string | number> = { ...rest };
  if (typeof mapUrl === 'string' && mapUrl) {
    const loc = parseMapLink(mapUrl);
    if (!loc) return { body, error: 'مش قادر أقرا الموقع من اللينك. الصق لينك طويل من جوجل ماب (فيه @ وأرقام) أو اكتب الإحداثيات كده: 31.30,30.60. اللينكات المختصرة (goo.gl) مش بتشتغل.' };
    body.latitude = loc.latitude; body.longitude = loc.longitude;
  }
  return { body, error: '' };
}

const errOf = (data: Json) => (typeof data.message === 'string' ? data.message : Array.isArray(data.message) ? String(data.message[0]) : '') || 'العملية فشلت.';

export default function ManagePage() {
  const [authed, setAuthed] = useState(false); const [checking, setChecking] = useState(true);
  const [tab, setTab] = useState<'orgs' | 'pages' | 'services' | 'doctors' | 'specialties' | 'listings' | 'claims' | 'places' | 'bookings' | 'users' | 'payments' | 'analytics' | 'announcements' | 'inbox' | 'contact' | 'account' | 'security' | 'growth' | 'review'>('orgs');
  const [secAlert, setSecAlert] = useState<{ count: number; first: string } | null>(null);
  const [inboxAlert, setInboxAlert] = useState<{ count: number; who: string } | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { if (typeof window !== 'undefined' && window.location.hash === '#password') setTab('account'); void (async () => { const r = await api('/health'); if (r.ok) { setCsrfToken((r.data as { csrfToken?: string | null }).csrfToken ?? ''); setAuthed(true); } setChecking(false); })(); }, []);
  // One look at the security log when the panel opens, so a running alert is visible without hunting for the tab.
  useEffect(() => {
    if (!authed) return;
    void (async () => {
      const r = await api('/security/status');
      if (!r.ok) return;
      const tripped = (r.data as { tripped?: Array<{ title: string }> }).tripped ?? [];
      setSecAlert(tripped.length ? { count: tripped.length, first: tripped[0].title } : null);
    })();
  }, [authed]);

  // A message that came in through /contact or /partner is something he has to answer, so the panel says so on open
  // and then every minute it stays open: no email, no push service, nothing to buy.
  useEffect(() => {
    if (!authed) return;
    let stopped = false;
    const check = async () => {
      const r = await api('/manage/inbox/unread');
      if (stopped || !r.ok) return;
      const data = r.data as { new?: number; latest?: { name?: string; kind?: string } | null };
      setInboxAlert(data.new ? { count: data.new, who: data.latest?.name ?? '' } : null);
    };
    void check();
    const timer = setInterval(() => { void check(); }, 60_000);
    return () => { stopped = true; clearInterval(timer); };
  }, [authed]);

  async function login(email: string, password: string): Promise<LoginResult> {
    let r: Awaited<ReturnType<typeof api>>;
    try { r = await api('/login', 'POST', { email, password }); } catch { return { ok: false, status: 0, networkError: true }; }
    if (!r.ok) return { ok: false, status: r.status };
    // Password accepted, second factor required: hand the challenge back to the form, which asks for the code.
    const challenge = (r.data as { challenge?: string }).challenge;
    if ((r.data as { totpRequired?: boolean }).totpRequired && challenge) return { ok: false, status: r.status, totpChallenge: challenge };
    setCsrfToken((r.data as { csrfToken?: string }).csrfToken ?? ''); setAuthed(true);
    return { ok: true, status: r.status };
  }
  async function loginTotp(challenge: string, code: string): Promise<LoginResult> {
    let r: Awaited<ReturnType<typeof api>>;
    try { r = await api('/login/totp', 'POST', { challenge, code }); } catch { return { ok: false, status: 0, networkError: true }; }
    if (!r.ok) return { ok: false, status: r.status };
    setCsrfToken((r.data as { csrfToken?: string }).csrfToken ?? ''); setAuthed(true);
    return { ok: true, status: r.status };
  }
  if (checking) return <main className="shell manage-page"><p className="manage-message">جاري التحميل...</p></main>;
  if (!authed) return <main className="shell manage-page"><header className="topbar"><a href="/" className="brand">ميعاد</a></header><LoginForm title="دخول الإدارة" idLabel="البريد الإلكتروني" idKind="email" submit={login} submitTotp={loginTotp} checking={checking} /></main>;
  const GROUPS: { title: string; tabs: [typeof tab, string, string][] }[] = [
    { title: 'المنشآت والخدمات', tabs: [['orgs', '🏥', 'المنشآت والفروع'], ['pages', '🖼️', 'صفحات المنشآت'], ['services', '🩺', 'الخدمات'], ['doctors', '👨‍⚕️', 'الأطباء'], ['specialties', '🏷️', 'التخصصات']] },
    { title: 'الدليل والأماكن', tabs: [['listings', '📒', 'الدليل'], ['claims', '🙋', 'طلبات استلام الصفحات'], ['review', '📝', 'طلبات تعديل المنشآت'], ['places', '📍', 'القرى والمراكز']] },
    { title: 'الحجوزات والناس والمدفوعات', tabs: [['bookings', '📅', 'الحجوزات'], ['inbox', '📥', 'الرسائل والطلبات'], ['users', '👥', 'المستخدمين'], ['payments', '💳', 'المدفوعات']] },
    { title: 'التقارير والإعلانات والأمان وحسابي', tabs: [['analytics', '📊', 'الزيارات'], ['growth', '🧩', 'المفاتيح والمساحات'], ['announcements', '📣', 'الإعلانات'], ['contact', '📞', 'بيانات التواصل'], ['security', '🛡️', 'الأمان والتنبيهات'], ['account', '🔐', 'حسابي والباسورد']] },
  ];
  return <main className="shell manage-page">
    <header className="topbar"><a href="/" className="brand">ميعاد</a><nav className="top-links"><a href="/admin">مراجعة التوثيق</a><span>لوحة التحكم الكاملة</span></nav></header>
    <section className="results-head">
      <nav className="admin-tabs" aria-label="أقسام لوحة التحكم">{GROUPS.map((g) => <div className="admin-tab-group" key={g.title}><h3>{g.title}</h3><div className="admin-tab-row">{g.tabs.map(([k, icon, l]) => <button key={k} type="button" className={`admin-tab${tab === k ? ' active' : ''}`} aria-current={tab === k ? 'page' : undefined} onClick={() => { setTab(k); setMsg(''); }}><span aria-hidden="true">{icon}</span><span>{l}</span></button>)}</div></div>)}</nav>
      {secAlert && <p role="alert" className="manage-message admin-msg" style={{ borderColor: '#a83232', background: '#fdeaea', fontWeight: 700 }}>
        فيه تنبيه أمني شغال دلوقتي ({secAlert.first}). افتح تبويب «الأمان والتنبيهات» للتفاصيل.
        <button type="button" style={{ marginInlineStart: 8 }} onClick={() => setTab('security')}>افتح</button>
      </p>}
      {inboxAlert && <p role="status" className="manage-message admin-msg" style={{ borderColor: '#0f6b4f', background: '#eef7f5', fontWeight: 700 }}>
        وصلتك {inboxAlert.count} رسالة جديدة{inboxAlert.who ? `، آخرها من ${inboxAlert.who}` : ''}.
        <button type="button" style={{ marginInlineStart: 8 }} onClick={() => setTab('inbox')}>افتح الرسائل</button>
      </p>}
      {msg && <p className="manage-message admin-msg" role="status">{msg}</p>}
      {tab === 'orgs' && <OrgsTab setMsg={setMsg} />}
      {tab === 'pages' && <PagesTab setMsg={setMsg} />}
      {tab === 'services' && <ServicesTab setMsg={setMsg} />}
      {tab === 'doctors' && <DoctorsTab setMsg={setMsg} />}
      {tab === 'specialties' && <SpecialtiesTab setMsg={setMsg} />}
      {tab === 'listings' && <ListingsTab setMsg={setMsg} />}
      {tab === 'claims' && <ClaimsTab setMsg={setMsg} />}
      {tab === 'places' && <PlacesTab setMsg={setMsg} />}
      {tab === 'bookings' && <BookingsTab setMsg={setMsg} />}
      {tab === 'users' && <UsersTab setMsg={setMsg} />}
      {tab === 'payments' && <PaymentsTab setMsg={setMsg} />}
      {tab === 'analytics' && <AnalyticsTab setMsg={setMsg} />}
      {tab === 'announcements' && <AnnouncementsPanel call={(path, method, body) => api(path, method, body)} />}
      {tab === 'growth' && <GrowthPanel call={(path, method, body) => api(path, method, body)} />}
      {tab === 'review' && <ReviewQueuePanel call={(path, method, body) => api(path, method, body)} />}
      {tab === 'inbox' && <AdminInboxPanel call={(path, method, body) => api(path, method, body)} />}
      {tab === 'contact' && <SiteContactSettingsPanel call={(path, method, body) => api(path, method, body)} />}
      {tab === 'security' && <SecurityPanel call={(path, method, body) => api(path, method, body)} />}
      {tab === 'account' && <AccountTab setMsg={setMsg} />}
    </section>
  </main>;
}

/** Every facility's public page, branch by branch: photos, catalogue, offers. The admin can fix anything here. */
function PagesTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [open, setOpen] = useState('');
  const [q, setQ] = useState('');
  const load = useCallback(async () => { const r = await api('/manage/organizations'); if (r.ok) setOrgs(r.data as Org[]); else setMsg('تعذر تحميل المنشآت.'); }, [setMsg]);
  useEffect(() => { void load(); }, [load]);
  const adminCall = useCallback((path: string, method?: string, body?: unknown) => api(`/manage${path}`, method, body), []);
  const term = q.trim();
  const shown = term ? orgs.filter((o) => o.name.includes(term) || o.branches.some((b) => b.name.includes(term))) : orgs;
  return <>
    <h2>صفحات المنشآت</h2>
    <p className="hint">الصفحة اللي المرضى بيشوفوها لكل فرع: الصور، المنتجات أو الأقسام والأسعار، والعروض. تقدر تعدّل أي حاجة هنا حتى لو المنشأة ما عدّلتهاش بنفسها.</p>
    <input aria-label="ابحث عن منشأة" placeholder="ابحث باسم المنشأة أو الفرع" value={q} onChange={(e) => setQ(e.target.value)} style={{ padding: 8, marginBottom: 8 }} />
    {shown.length ? <div className="results-list">{shown.map((o) => <article className="result-card" key={o.id}>
      <h2>{o.name} <span className="result-type">{ORG_TYPES[o.type] ?? o.type} · {ORG_STATUS[o.verificationStatus] ?? o.verificationStatus}</span></h2>
      {o.branches.length ? o.branches.map((b) => <div key={b.id} style={{ borderTop: '1px solid #e3e9ec', paddingTop: 8, marginTop: 8 }}>
        <p><strong>{b.name}</strong> · {b.village.nameAr} · {b.isActive ? 'مفعّل' : 'غير مفعّل'}</p>
        <div className="result-meta">
          <button type="button" onClick={() => setOpen(open === b.id ? '' : b.id)}>{open === b.id ? 'إغلاق' : 'الصور والمنتجات والعروض'}</button>
          <a href={`/clinic/${b.id}`} target="_blank" rel="noopener noreferrer">افتح الصفحة</a>
        </div>
        {open === b.id && <FacilityPagePanel call={adminCall} branchId={b.id} organizationId={o.id} admin title={`صفحة ${b.name}`} />}
      </div>) : <p className="hint">المنشأة ملهاش فروع لسه، فمفيش صفحة تظهر للمرضى.</p>}
    </article>)}</div> : <div className="empty-state"><p>مفيش منشآت مطابقة.</p></div>}
  </>;
}

function OrgsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [orgs, setOrgs] = useState<Org[]>([]); const [places, setPlaces] = useState<Gov[]>([]); const [medSvcs, setMedSvcs] = useState<MedSvc[]>([]); const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [form, setForm] = useState({ name: '', type: 'CLINIC', status: 'UNVERIFIED', withBranch: false, villageId: '', branchName: '', addressLine: '', phone: '', withOwner: false, ownerEmail: '', ownerName: '', ownerPassword: '' });
  const [expanded, setExpanded] = useState(''); const [members, setMembers] = useState<Member[]>([]); const [memberForm, setMemberForm] = useState({ email: '', displayName: '', role: 'RECEPTION', branchId: '', reason: '' });
  const load = useCallback(async () => {
    const [o, p, ms, dc] = await Promise.all([api('/manage/organizations'), api('/manage/places'), api('/manage/medical-services'), api('/manage/doctors')]);
    if (o.ok) setOrgs(o.data as Org[]);
    if (p.ok) setPlaces(p.data as Gov[]);
    if (ms.ok) setMedSvcs(ms.data as MedSvc[]);
    if (dc.ok) setDoctors(dc.data as Doctor[]);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const allVillages = places.flatMap((g) => g.districts.flatMap((d) => d.villages.map((v) => ({ ...v, district: d.nameAr }))));
  async function createOrg() {
    const body: Json = { name: form.name, type: form.type, status: form.status };
    if (form.withBranch) body.branch = { villageId: form.villageId, name: form.branchName, addressLine: form.addressLine, phone: form.phone || undefined };
    if (form.withOwner) body.owner = { email: form.ownerEmail, displayName: form.ownerName || undefined, temporaryPassword: form.ownerPassword || undefined };
    const r = await api('/manage/organizations', 'POST', body);
    if (!r.ok) { setMsg(errOf(r.data as Json)); return; }
    const d = r.data as { owner?: { temporaryPassword?: string } | null };
    setMsg(`تم إنشاء المنشأة.${d.owner?.temporaryPassword ? ` باسورد مؤقت للمالك: ${d.owner.temporaryPassword} (يظهر مرة واحدة)` : ''}`);
    setForm({ ...form, name: '', ownerEmail: '', ownerPassword: '' }); void load();
  }
  async function loadMembers(orgId: string) { const r = await api(`/manage/organizations/${orgId}/members`); if (r.ok) setMembers(r.data as Member[]); }
  return <>
    <h2>إضافة منشأة جديدة</h2>
    <div className="manage-panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <input aria-label="اسم المنشأة" placeholder="اسم المنشأة" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={{ padding: 8 }} />
      <select aria-label="النوع" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{Object.entries(ORG_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <select aria-label="الحالة" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="UNVERIFIED">غير موثقة (تحتاج مراجعة)</option><option value="VERIFIED">موثقة</option></select>
      <label><input type="checkbox" checked={form.withBranch} onChange={(e) => setForm({ ...form, withBranch: e.target.checked })} /> إضافة فرع</label>
      {form.withBranch && <>
        <select aria-label="القرية" value={form.villageId} onChange={(e) => setForm({ ...form, villageId: e.target.value })}><option value="">اختار القرية</option>{allVillages.map((v) => <option key={v.id} value={v.id}>{v.nameAr} (مركز {v.district})</option>)}</select>
        <input aria-label="اسم الفرع" placeholder="اسم الفرع" value={form.branchName} onChange={(e) => setForm({ ...form, branchName: e.target.value })} style={{ padding: 8 }} />
        <input aria-label="العنوان" placeholder="العنوان" value={form.addressLine} onChange={(e) => setForm({ ...form, addressLine: e.target.value })} style={{ padding: 8 }} />
        <input aria-label="تليفون الفرع" placeholder="تليفون الفرع (اختياري)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} style={{ padding: 8 }} />
      </>}
      <label><input type="checkbox" checked={form.withOwner} onChange={(e) => setForm({ ...form, withOwner: e.target.checked })} /> إضافة حساب مالك</label>
      {form.withOwner && <>
        <input aria-label="إيميل المالك" placeholder="إيميل المالك" value={form.ownerEmail} onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })} style={{ padding: 8 }} />
        <input aria-label="اسم المالك" placeholder="اسم المالك (اختياري)" value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} style={{ padding: 8 }} />
        <input aria-label="باسورد مؤقت" placeholder="باسورد مؤقت (اختياري، 12 حرف+؛ لو سيبته فاضي النظام يولد واحد)" value={form.ownerPassword} onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })} style={{ padding: 8 }} />
      </>}
      <button type="button" onClick={() => void createOrg()}>إنشاء المنشأة</button>
    </div>
    <h2>المنشآت ({orgs.length})</h2>
    <div className="results-list">{orgs.map((o) => <article className="result-card" key={o.id}>
      <h2>{o.name} <span className="result-type">{ORG_TYPES[o.type] ?? o.type} · {ORG_STATUS[o.verificationStatus] ?? o.verificationStatus}</span></h2>
      <p className="hint">التثبيت في أول النتائج: {o.isFeatured ? 'مثبتة، وبتظهر عليها علامة «إعلان» لما مفتاح التثبيت يكون مفتوح' : 'مش مثبتة'}</p>
      <p>الدفع الأونلاين: {o.paymentDestination === 'PLATFORM' ? 'على حساب المنصة' : o.paymentAccount ? 'على حساب العيادة' : 'كاش فقط'} · الأعضاء: {o._count.memberships}</p>
      <div className="result-meta" style={{ flexWrap: 'wrap' }}>
        <ReasonBtn label={o.isFeatured ? 'شيل التثبيت' : 'ثبّتها في الأول'} onRun={async () => { const r = await api(`/manage/organizations/${o.id}`, 'PATCH', { isFeatured: !o.isFeatured }); if (!r.ok) return errOf(r.data as Json); setMsg(o.isFeatured ? 'اتشال التثبيت.' : 'اتثبتت في أول النتائج. العلامة «إعلان» بتظهر بس لما مفتاح التثبيت مفتوح في «المفاتيح والمساحات».'); void load(); return ''; }} />
        <ReasonBtn label="توثيق" onRun={async (reason) => { const r = await api(`/manage/organizations/${o.id}/status`, 'POST', { status: 'VERIFIED', reason }); if (!r.ok) return errOf(r.data as Json); setMsg('تم التوثيق. تحت، جنب كل عضو، تقدر تحدد باسورد المالك دلوقتي.'); setExpanded(o.id); void loadMembers(o.id); void load(); return ''; }} />
        <ReasonBtn label="إيقاف" danger onRun={async (reason) => { const r = await api(`/manage/organizations/${o.id}/status`, 'POST', { status: 'SUSPENDED', reason }); if (!r.ok) return errOf(r.data as Json); setMsg('تم الإيقاف (الفروع والخدمات اتوقفت).'); void load(); return ''; }} />
        <ReasonBtn label="رفض" danger onRun={async (reason) => { const r = await api(`/manage/organizations/${o.id}/status`, 'POST', { status: 'REJECTED', reason }); if (!r.ok) return errOf(r.data as Json); setMsg('تم الرفض.'); void load(); return ''; }} />
        <EditBtn fields={[{ key: 'name', label: 'الاسم', value: o.name }, { key: 'type', label: 'النوع', value: o.type, type: 'select', options: Object.entries(ORG_TYPES) }]} onSave={async (c, reason) => { const r = await api(`/manage/organizations/${o.id}`, 'PATCH', c); if (!r.ok) return errOf(r.data as Json); setMsg('اتحفظ التعديل.'); void load(); return ''; }} /> <DeleteBtn name={o.name} onDelete={async (reason) => { const r = await api(`/manage/organizations/${o.id}`, 'DELETE', { reason, confirmName: o.name }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحذفت المنشأة.'); void load(); return ''; }} />
        <button type="button" onClick={() => { setExpanded(expanded === o.id ? '' : o.id); void loadMembers(o.id); }}>{expanded === o.id ? 'إخفاء التفاصيل' : 'الفروع والأعضاء'}</button>
      </div>
      {expanded === o.id && <div style={{ borderTop: '1px solid #dce5e9', marginTop: 8, paddingTop: 8 }}>
        <h3>الفروع</h3>
        {o.branches.map((b) => <div key={b.id} style={{ border: '1px solid #e3e9ec', borderRadius: 8, padding: 8, marginBottom: 8 }}>
          <p><strong>{b.name}</strong> · {b.village.nameAr} · {b.addressLine} · {b.isActive ? 'مفعّل' : 'غير مفعّل'}</p>
          <div className="result-meta"><EditBtn small fields={[{ key: 'name', label: 'اسم الفرع', value: b.name }, { key: 'addressLine', label: 'العنوان', value: b.addressLine }, { key: 'phone', label: 'التليفون', value: b.phone }, { key: 'directions', label: 'الوصف/الاتجاهات', value: b.directions }, { key: 'mapUrl', label: 'الموقع على الخريطة: الصق لينك جوجل ماب أو إحداثيات', value: '' }]} onSave={async (c) => { const w = withLocation(c); if (w.error) return w.error; const r = await api(`/manage/organizations/${o.id}/branches/${b.id}`, 'PATCH', w.body); if (!r.ok) return errOf(r.data as Json); setMsg('اتحفظ التعديل.'); void load(); return ''; }} /> <DeleteBtn small name={b.name} onDelete={async (reason) => { const r = await api(`/manage/organizations/${o.id}/branches/${b.id}`, 'DELETE', { reason, confirmName: b.name }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحذف الفرع.'); void load(); return ''; }} /></div>
          <BranchServices branch={b} medSvcs={medSvcs} doctors={doctors} reload={load} setMsg={setMsg} />
        </div>)}
        <AddBranch orgId={o.id} villages={allVillages} reload={load} setMsg={setMsg} />
        <h3>الأعضاء</h3>
        {members.map((m) => <p key={m.id}>{m.displayName} ({m.email ?? m.userId}) · {ROLES[m.role] ?? m.role}{m.branchName ? ` · ${m.branchName}` : ''} · {m.status === 'ACTIVE' ? 'نشط' : m.status === 'REVOKED' ? 'موقوف' : 'مدعو'}
          {' '}<PasswordAction small account={m.email ?? m.displayName} onSubmit={async (body) => { const r = await api(`/manage/users/${m.userId}/password`, 'POST', body); if (!r.ok) return { ok: false, message: errOf(r.data as Json) }; return { ok: true, password: (r.data as { password?: string }).password }; }} />
          {' '}<ReasonBtn label={m.status === 'ACTIVE' ? 'إيقاف العضو' : 'تفعيل العضو'} danger={m.status === 'ACTIVE'} onRun={async (reason) => { const r = await api(`/manage/organizations/${o.id}/members/${m.id}/status`, 'POST', { status: m.status === 'ACTIVE' ? 'REVOKED' : 'ACTIVE', reason }); if (!r.ok) return errOf(r.data as Json); void loadMembers(o.id); return ''; }} /></p>)}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <input aria-label="إيميل العضو" placeholder="إيميل العضو" value={memberForm.email} onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })} style={{ padding: 6 }} />
          <input aria-label="اسم العضو" placeholder="الاسم (لحساب جديد)" value={memberForm.displayName} onChange={(e) => setMemberForm({ ...memberForm, displayName: e.target.value })} style={{ padding: 6 }} />
          <select aria-label="الدور" value={memberForm.role} onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select aria-label="الفرع" value={memberForm.branchId} onChange={(e) => setMemberForm({ ...memberForm, branchId: e.target.value })}><option value="">كل الفروع</option>{o.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <input aria-label="سبب الإضافة" placeholder="سبب الإضافة (5 حروف+)" value={memberForm.reason} onChange={(e) => setMemberForm({ ...memberForm, reason: e.target.value })} style={{ padding: 6 }} />
          <button type="button" onClick={async () => { const r = await api(`/manage/organizations/${o.id}/members`, 'POST', { email: memberForm.email, displayName: memberForm.displayName || undefined, role: memberForm.role, branchId: memberForm.branchId || undefined, reason: memberForm.reason }); if (!r.ok) { setMsg(errOf(r.data as Json)); return; } const d = r.data as { temporaryPassword?: string }; setMsg(`اتضاف العضو.${d.temporaryPassword ? ` باسورد مؤقت: ${d.temporaryPassword} (يظهر مرة واحدة)` : ''}`); setMemberForm({ email: '', displayName: '', role: 'RECEPTION', branchId: '', reason: '' }); void loadMembers(o.id); }}>إضافة عضو</button>
        </div>
      </div>}
    </article>)}</div>
  </>;
}

function AddBranch({ orgId, villages, reload, setMsg }: { orgId: string; villages: { id: string; nameAr: string; district: string }[]; reload: () => void; setMsg: (m: string) => void }) {
  const [f, setF] = useState({ villageId: '', name: '', addressLine: '', phone: '', mapUrl: '' });
  return <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
    <select aria-label="قرية الفرع الجديد" value={f.villageId} onChange={(e) => setF({ ...f, villageId: e.target.value })}><option value="">قرية الفرع الجديد</option>{villages.map((v) => <option key={v.id} value={v.id}>{v.nameAr} (مركز {v.district})</option>)}</select>
    <input aria-label="اسم الفرع الجديد" placeholder="اسم الفرع" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} style={{ padding: 6 }} />
    <input aria-label="عنوان الفرع الجديد" placeholder="العنوان" value={f.addressLine} onChange={(e) => setF({ ...f, addressLine: e.target.value })} style={{ padding: 6 }} />
    <input aria-label="تليفون الفرع الجديد" placeholder="تليفون (اختياري)" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} style={{ padding: 6 }} />
    <input aria-label="موقع الفرع الجديد" placeholder="الموقع: لينك جوجل ماب أو إحداثيات (اختياري)" value={f.mapUrl} onChange={(e) => setF({ ...f, mapUrl: e.target.value })} style={{ padding: 6 }} />
    <button type="button" onClick={async () => { const loc = f.mapUrl.trim() ? parseMapLink(f.mapUrl) : null; if (f.mapUrl.trim() && !loc) { setMsg('مش قادر أقرا الموقع من اللينك. الصق لينك طويل من جوجل ماب أو اكتب الإحداثيات كده: 31.30,30.60.'); return; } const r = await api(`/manage/organizations/${orgId}/branches`, 'POST', { ...(loc ?? {}), villageId: f.villageId, name: f.name, addressLine: f.addressLine, phone: f.phone || undefined }); if (!r.ok) { setMsg(errOf(r.data as Json)); return; } setMsg('اتضاف الفرع.'); setF({ villageId: '', name: '', addressLine: '', phone: '', mapUrl: '' }); reload(); }}>إضافة فرع</button>
  </div>;
}

function BranchServices({ branch, medSvcs, doctors, reload, setMsg }: { branch: Branch; medSvcs: MedSvc[]; doctors: Doctor[]; reload: () => void; setMsg: (m: string) => void }) {
  const [f, setF] = useState({ medicalServiceId: '', doctorId: '', bookingMode: 'REQUEST', price: '', durationMinutes: '' });
  return <div style={{ marginRight: 8 }}>
    <p><strong>الخدمات المعروضة:</strong></p>
    {branch.services.map((s) => <p key={s.id}>· {s.medicalService.nameAr}{s.doctor ? ` · د. ${s.doctor.fullName}` : ''} · {s.price !== null ? `${s.price} ${s.currency}` : 'بدون سعر'} · {s.isActive ? 'مفعّلة' : 'موقوفة'} · حجوزات: {s._count.bookings}
      {' '}<EditBtn small fields={[{ key: 'doctorId', label: 'الطبيب', value: s.doctor?.id ?? '__none', type: 'select', options: [['__none', 'بدون طبيب محدد'], ...doctors.map((d) => [d.id, d.fullName] as [string, string])] }, { key: 'price', label: 'السعر', value: s.price, type: 'number' }, { key: 'durationMinutes', label: 'المدة (دقيقة)', value: s.durationMinutes, type: 'number' }, { key: 'capacity', label: 'السعة', value: s.capacity, type: 'number' }]} onSave={async (c, reason) => { const body: Record<string, unknown> = { ...c }; if (typeof body.doctorId === 'string' && body.doctorId === '__none') { delete body.doctorId; body.clearDoctor = true; } const r = await api(`/manage/branches/${branch.id}/services/${s.id}`, 'PATCH', body); if (!r.ok) return errOf(r.data as Json); setMsg('اتحفظ التعديل.'); reload(); return ''; }} /> <DeleteBtn small name={s.medicalService.nameAr} onDelete={async (reason) => { const r = await api(`/manage/branches/${branch.id}/services/${s.id}`, 'DELETE', { reason, confirmName: s.medicalService.nameAr }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحذفت الخدمة من الفرع.'); reload(); return ''; }} /></p>)}
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      <select aria-label="الخدمة" value={f.medicalServiceId} onChange={(e) => setF({ ...f, medicalServiceId: e.target.value })}><option value="">اختار خدمة</option>{medSvcs.filter((m) => m.isActive).map((m) => <option key={m.id} value={m.id}>{m.nameAr}</option>)}</select>
      <select aria-label="الطبيب" value={f.doctorId} onChange={(e) => setF({ ...f, doctorId: e.target.value })}><option value="">بدون طبيب محدد</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}</select>
      <select aria-label="طريقة الحجز" value={f.bookingMode} onChange={(e) => setF({ ...f, bookingMode: e.target.value })}><option value="REQUEST">طلب يحتاج تأكيد</option><option value="DIRECT">حجز مباشر</option><option value="CONTACT_ONLY">تواصل فقط</option></select>
      <input aria-label="السعر" placeholder="السعر" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} style={{ padding: 6, width: 80 }} />
      <input aria-label="المدة بالدقائق" placeholder="المدة (دقيقة)" value={f.durationMinutes} onChange={(e) => setF({ ...f, durationMinutes: e.target.value })} style={{ padding: 6, width: 100 }} />
      <button type="button" onClick={async () => { const r = await api(`/manage/branches/${branch.id}/services`, 'POST', { medicalServiceId: f.medicalServiceId, doctorId: f.doctorId || undefined, bookingMode: f.bookingMode, price: f.price ? Number(f.price) : undefined, durationMinutes: f.durationMinutes ? Number(f.durationMinutes) : undefined }); if (!r.ok) { setMsg(errOf(r.data as Json)); return; } setMsg('اتضافت الخدمة للفرع.'); reload(); }}>إضافة خدمة</button>
    </div>
  </div>;
}

function ServicesTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<MedSvc[]>([]); const [f, setF] = useState({ nameAr: '', nameEn: '', category: 'CONSULTATION', description: '' });
  const load = useCallback(async () => { const r = await api('/manage/medical-services'); if (r.ok) setItems(r.data as MedSvc[]); }, []);
  useEffect(() => { void load(); }, [load]);
  return <>
    <h2>إضافة خدمة للكتالوج</h2>
    <div className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <input aria-label="اسم الخدمة بالعربي" placeholder="اسم الخدمة بالعربي" value={f.nameAr} onChange={(e) => setF({ ...f, nameAr: e.target.value })} style={{ padding: 8 }} />
      <input aria-label="الاسم بالإنجليزي" placeholder="الاسم بالإنجليزي (اختياري)" value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} style={{ padding: 8 }} />
      <select aria-label="الفئة" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <input aria-label="الوصف" placeholder="الوصف (اختياري)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} style={{ padding: 8 }} />
      <button type="button" onClick={async () => { const r = await api('/manage/medical-services', 'POST', { nameAr: f.nameAr, nameEn: f.nameEn || undefined, category: f.category, description: f.description || undefined }); if (!r.ok) { setMsg(errOf(r.data as Json)); return; } setMsg('اتضافت الخدمة.'); setF({ nameAr: '', nameEn: '', category: 'CONSULTATION', description: '' }); void load(); }}>إضافة</button>
    </div>
    <h2>الخدمات ({items.length})</h2>
    <div className="results-list">{items.map((s) => <article className="result-card" key={s.id}>
      <h2>{s.nameAr} <span className="result-type">{CATEGORIES[s.category] ?? s.category} · {s.isActive ? 'مفعّلة' : 'موقوفة'} · معروضة في {s._count.offerings} فرع</span></h2>
      <div className="result-meta">
        <button type="button" onClick={async () => { const r = await api(`/manage/medical-services/${s.id}`, 'PATCH', { isActive: !s.isActive }); if (!r.ok) { setMsg(errOf(r.data as Json)); return; } void load(); }}>{s.isActive ? 'إيقاف' : 'تفعيل'}</button>
        <EditBtn fields={[{ key: 'nameAr', label: 'الاسم', value: s.nameAr }, { key: 'nameEn', label: 'الاسم بالإنجليزي', value: s.nameEn }, { key: 'description', label: 'الوصف', value: s.description }, { key: 'category', label: 'النوع', value: s.category, type: 'select', options: Object.entries(CATEGORIES) }]} onSave={async (c, reason) => { const r = await api(`/manage/medical-services/${s.id}`, 'PATCH', c); if (!r.ok) return errOf(r.data as Json); setMsg('اتحفظ التعديل.'); void load(); return ''; }} /> <DeleteBtn name={s.nameAr} onDelete={async (reason) => { const r = await api(`/manage/medical-services/${s.id}`, 'DELETE', { reason, confirmName: s.nameAr }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحذفت الخدمة.'); void load(); return ''; }} />
      </div>
    </article>)}</div>
  </>;
}

function DoctorsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<Doctor[]>([]); const [orgs, setOrgs] = useState<Org[]>([]); const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [f, setF] = useState({ fullName: '', credentialRef: '', professionalBio: '', verification: 'UNVERIFIED', email: '', accountName: '', password: '', orgId: '', branchId: '', minutes: '20' });
  const load = useCallback(async () => { const [d, o, s] = await Promise.all([api('/manage/doctors'), api('/manage/organizations'), api('/manage/specialties')]); if (d.ok) setItems(d.data as Doctor[]); if (o.ok) setOrgs(o.data as Org[]); if (s.ok) setSpecialties(s.data as Specialty[]); }, []);
  useEffect(() => { void load(); }, [load]);
  return <>
    <h2>إضافة طبيب</h2>
    <div className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <input aria-label="اسم الطبيب" placeholder="اسم الطبيب" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} style={{ padding: 8 }} />
      <input aria-label="مرجع الترخيص" placeholder="مرجع الترخيص (اختياري)" value={f.credentialRef} onChange={(e) => setF({ ...f, credentialRef: e.target.value })} style={{ padding: 8 }} />
      <input aria-label="نبذة" placeholder="نبذة (اختياري)" value={f.professionalBio} onChange={(e) => setF({ ...f, professionalBio: e.target.value })} style={{ padding: 8 }} />
      <select aria-label="التوثيق" value={f.verification} onChange={(e) => setF({ ...f, verification: e.target.value })}><option value="UNVERIFIED">غير موثق</option><option value="VERIFIED">موثق</option></select>
      <input aria-label="إيميل دخول الطبيب" placeholder="إيميل دخول الطبيب (اختياري)" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} style={{ padding: 8 }} />
      <input aria-label="اسم صاحب الحساب" placeholder="اسم صاحب الحساب (اختياري)" value={f.accountName} onChange={(e) => setF({ ...f, accountName: e.target.value })} style={{ padding: 8 }} />
      <input aria-label="باسورد مبدئي" placeholder="باسورد مبدئي (8 حروف+، سيبه فاضي ونجيبه إحنا)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} style={{ padding: 8 }} />
      <input aria-label="مدة الكشف بالدقايق" placeholder="مدة الكشف (دقيقة)" inputMode="numeric" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value.replace(/\D/g, '') })} style={{ padding: 8, width: 130 }} />
      <select aria-label="المنشأة" value={f.orgId} onChange={(e) => setF({ ...f, orgId: e.target.value, branchId: '' })}><option value="">بدون منشأة</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
      <select aria-label="الفرع" value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })}><option value="">كل الفروع</option>{orgs.filter((o) => o.id === f.orgId).flatMap((o) => o.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>))}</select>
      <button type="button" onClick={async () => { const r = await api('/manage/doctors', 'POST', { fullName: f.fullName, credentialRef: f.credentialRef || undefined, professionalBio: f.professionalBio || undefined, verification: f.verification, email: f.email || undefined, accountName: f.accountName || undefined, temporaryPassword: f.password || undefined, organizationId: f.orgId || undefined, branchId: f.branchId || undefined, defaultAppointmentMinutes: f.minutes ? Number(f.minutes) : undefined }); if (!r.ok) { setMsg(errOf(r.data as Json)); return; } const d = r.data as { account?: { email: string; temporaryPassword?: string } | null }; setMsg(`اتضاف الطبيب.${d.account?.temporaryPassword ? ` حساب الدخول: ${d.account.email} · باسورد مبدئي: ${d.account.temporaryPassword} (يظهر مرة واحدة)` : d.account ? ` اتربط بحساب دخول: ${d.account.email}` : ''}`); setF({ fullName: '', credentialRef: '', professionalBio: '', verification: 'UNVERIFIED', email: '', accountName: '', password: '', orgId: '', branchId: '', minutes: '20' }); void load(); }}>إضافة</button>
    </div>
    <h2>الأطباء ({items.length})</h2>
    <div className="results-list">{items.map((d) => <article className="result-card" key={d.id}>
      <h2>د. {d.fullName} <span className="result-type">{d.verification === 'VERIFIED' ? 'موثق' : d.verification === 'REJECTED' ? 'مرفوض' : 'غير موثق'} · {d._count.services} خدمة</span></h2>
      <p>{d.specialties.map((s) => s.specialty.nameAr).join('، ') || 'بدون تخصص'} · الفروع: {d.organizationLinks.filter((l) => l.isActive).map((l) => `${l.branch.organization.name} - ${l.branch.name}`).join('، ') || 'لا يوجد'}</p>
      <div className="result-meta" style={{ flexWrap: 'wrap' }}>
        <ReasonBtn label={d.verification === 'VERIFIED' ? 'إلغاء التوثيق' : 'توثيق'} onRun={async (reason) => { const r = await api(`/doctors/${d.id}/review`, 'POST', { decision: d.verification === 'VERIFIED' ? 'REJECTED' : 'VERIFIED', reason }); if (!r.ok) return errOf(r.data as Json); void load(); return ''; }} />
        <select aria-label="ربط بفرع" value="" onChange={async (e) => { if (!e.target.value) return; const r = await api(`/manage/doctors/${d.id}/link`, 'POST', { branchId: e.target.value }); setMsg(r.ok ? 'تم الربط بالفرع.' : errOf(r.data as Json)); void load(); }}><option value="">ربط بفرع...</option>{orgs.flatMap((o) => o.branches.map((b) => <option key={b.id} value={b.id}>{o.name} - {b.name}</option>))}</select>
        <EditBtn fields={[{ key: 'fullName', label: 'الاسم', value: d.fullName }, { key: 'professionalBio', label: 'نبذة', value: d.professionalBio }, { key: 'credentialRef', label: 'رقم الترخيص/المرجع', value: d.credentialRef }]} onSave={async (c, reason) => { const r = await api(`/manage/doctors/${d.id}`, 'PATCH', c); if (!r.ok) return errOf(r.data as Json); setMsg('اتحفظ التعديل.'); void load(); return ''; }} /> <DeleteBtn name={d.fullName} onDelete={async (reason) => { const r = await api(`/manage/doctors/${d.id}`, 'DELETE', { reason, confirmName: d.fullName }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحذف الطبيب.'); void load(); return ''; }} />
      </div>
    </article>)}</div>
  </>;
}

function SpecialtiesTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<Specialty[]>([]); const [name, setName] = useState('');
  const load = useCallback(async () => { const r = await api('/manage/specialties'); if (r.ok) setItems(r.data as Specialty[]); }, []);
  useEffect(() => { void load(); }, [load]);
  return <>
    <h2>إضافة تخصص</h2>
    <div className="manage-panel" style={{ display: 'flex', gap: 6 }}>
      <input aria-label="اسم التخصص" placeholder="اسم التخصص" value={name} onChange={(e) => setName(e.target.value)} style={{ padding: 8 }} />
      <button type="button" onClick={async () => { const r = await api('/manage/specialties', 'POST', { nameAr: name }); if (!r.ok) { setMsg(errOf(r.data as Json)); return; } setMsg('اتضاف التخصص.'); setName(''); void load(); }}>إضافة</button>
    </div>
    <div className="results-list">{items.map((s) => <article className="result-card" key={s.id}>
      <h2>{s.nameAr} <span className="result-type">{s._count.doctors} طبيب</span></h2>
      <div className="result-meta"><EditBtn fields={[{ key: 'nameAr', label: 'الاسم', value: s.nameAr }, { key: 'nameEn', label: 'الاسم بالإنجليزي', value: s.nameEn }]} onSave={async (c) => { const r = await api(`/manage/specialties/${s.id}`, 'PATCH', { nameAr: s.nameAr, ...c }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحفظ التعديل.'); void load(); return ''; }} /> <DeleteBtn name={s.nameAr} onDelete={async (reason) => { const r = await api(`/manage/specialties/${s.id}`, 'DELETE', { reason, confirmName: s.nameAr }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحذف التخصص.'); void load(); return ''; }} /></div>
    </article>)}</div>
  </>;
}

const LISTING_STATUS: Record<string, string> = { VERIFIED: 'ظاهر على الموقع', UNVERIFIED: 'ظاهر (بياناته لسه مش متأكدة)', REJECTED: 'مخفي من الموقع', SUSPENDED: 'مخفي من الموقع' };
const LISTING_STATUS_FILTERS: [string, string][] = [['ALL', 'الكل'], ['VERIFIED', 'ظاهر'], ['UNVERIFIED', 'غير متأكد'], ['SUSPENDED', 'مخفي'], ['REJECTED', 'مرفوض']];

/** The public sources a place was gathered from, so the owner can check a row before he verifies it. */
function ListingSources({ listing }: { listing: Listing }) {
  const sources = listing.sources ?? [];
  if (!sources.length) return <p className="note">مفيش مصادر مسجلة للمكان ده.</p>;
  return <p className="note" style={{ wordBreak: 'break-word' }}>
    المصادر: {sources.map((s, i) => <span key={`${s.url ?? s.label ?? ''}-${i}`}>
      {s.label ? `${s.label} ` : ''}{s.url ? <a href={s.url} target="_blank" rel="noreferrer noopener">{s.url}</a> : 'بدون لينك'}{i < sources.length - 1 ? ' · ' : ''}
    </span>)}
  </p>;
}

function ListingsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<Listing[]>([]);
  const [orgs, setOrgs] = useState<Array<{ id: string; name: string; branches: Array<{ id: string; name: string }> }>>([]);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [why, setWhy] = useState<Record<string, string>>({});
  const [f, setF] = useState({ kind: 'CLINIC', nameAr: '', specialtyAr: '', villageNameAr: '', addressText: '', phone: '', notes: '', sourceUrl: '', sourceLabel: '', mapUrl: '' });
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('ALL');
  const [bulkReason, setBulkReason] = useState('');
  const [bulkNote, setBulkNote] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [toggling, setToggling] = useState<Record<string, boolean>>({});
  const load = useCallback(async () => {
    setLoading(true);
    const [r, o] = await Promise.all([api('/manage/directory-listings'), api('/manage/organizations')]);
    const rows = (r.data as { items?: unknown }).items;
    if (r.ok && Array.isArray(rows)) { setItems(rows as Listing[]); setErr(''); }
    // A failed request used to leave the section saying "الدليل (0)", which reads as an empty directory.
    else setErr(r.status === 401 ? 'الجلسة انتهت. حدّث الصفحة وسجّل الدخول تاني.' : `تعذّر تحميل الدليل (${r.status}). جرّب تاني.`);
    if (o.ok) setOrgs(o.data as Array<{ id: string; name: string; branches: Array<{ id: string; name: string }> }>);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const shown = useMemo(() => filterListings(items, { q, status }), [items, q, status]);
  const hidden = items.filter((l) => l.verificationStatus === 'SUSPENDED' || l.verificationStatus === 'REJECTED').length;
  const unconfirmed = items.filter((l) => l.verificationStatus === 'UNVERIFIED').length;
  // Only places nobody has confirmed yet: a hidden place stays hidden until the owner shows it on purpose.
  const pending = shown.filter((l) => l.verificationStatus === 'UNVERIFIED');
  /** The switch next to a place's name: it leaves the public pages, or comes back. Every toggle is audited. */
  async function toggleVisibility(listing: Listing) {
    const active = listing.verificationStatus === 'SUSPENDED' || listing.verificationStatus === 'REJECTED';
    setToggling((t) => ({ ...t, [listing.id]: true }));
    const r = await api(`/manage/directory-listings/${listing.id}/visibility`, 'POST', { active });
    setToggling((t) => ({ ...t, [listing.id]: false }));
    if (!r.ok) { setMsg(errOf(r.data as Json)); return; }
    setMsg(active ? `ظهر ${listing.nameAr} على الموقع.` : `اتخفى ${listing.nameAr} من الموقع، وصفحته بقت مش متاحة.`);
    void load();
  }
  async function review(listing: Listing, decision: 'VERIFIED' | 'UNVERIFIED', reason: string): Promise<string> {
    const r = await api(`/directory-listings/${listing.id}/review`, 'POST', { decision, reason });
    if (!r.ok) return errOf(r.data as Json);
    setMsg(decision === 'VERIFIED' ? `اتوثّق ${listing.nameAr}.` : `رجع ${listing.nameAr} غير موثق.`);
    void load();
    return '';
  }
  /** Verifies every unverified place the filters currently show, one audited review per place. */
  async function bulkVerify() {
    const reason = bulkReason.trim();
    if (reason.length < 5) { setBulkNote('اكتب سبب 5 حروف على الأقل.'); return; }
    const targets = pending.slice();
    if (!targets.length) return;
    setBulkBusy(true); setBulkNote(`جاري التوثيق 0/${targets.length}...`);
    let ok = 0; const failed: string[] = [];
    for (const listing of targets) {
      const r = await api(`/directory-listings/${listing.id}/review`, 'POST', { decision: 'VERIFIED', reason });
      if (r.ok) ok++; else failed.push(listing.nameAr);
      setBulkNote(`جاري التوثيق ${ok + failed.length}/${targets.length}...`);
    }
    setBulkBusy(false);
    setBulkNote(failed.length ? `اتوثّق ${ok} من ${targets.length}. فشل: ${failed.slice(0, 3).join('، ')}${failed.length > 3 ? ' وغيرهم' : ''}` : `اتوثّق ${ok} مكان.`);
    setMsg(`اتوثّق ${ok} من ${targets.length} مكان من لوحة التحكم.`);
    setBulkReason(''); void load();
  }
  return <>
    <h2>إضافة مكان للدليل</h2>
    <p>القاعدة: مصدر عام لكل مكان (لينك أو اسم المصدر). الأماكن الجديدة تبدأ غير موثقة.</p>
    <div className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <select aria-label="النوع" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <input aria-label="الاسم" placeholder="الاسم" value={f.nameAr} onChange={(e) => setF({ ...f, nameAr: e.target.value })} style={{ padding: 8 }} />
      <input aria-label="التخصص" placeholder="التخصص" value={f.specialtyAr} onChange={(e) => setF({ ...f, specialtyAr: e.target.value })} style={{ padding: 8 }} />
      <input aria-label="القرية" placeholder="القرية" value={f.villageNameAr} onChange={(e) => setF({ ...f, villageNameAr: e.target.value })} style={{ padding: 8 }} />
      <input aria-label="العنوان" placeholder="العنوان (اختياري)" value={f.addressText} onChange={(e) => setF({ ...f, addressText: e.target.value })} style={{ padding: 8 }} />
      <input aria-label="التليفون" placeholder="التليفون (اختياري)" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} style={{ padding: 8 }} />
      <input aria-label="الموقع على الخريطة" placeholder="الموقع: لينك جوجل ماب أو إحداثيات (اختياري)" value={f.mapUrl} onChange={(e) => setF({ ...f, mapUrl: e.target.value })} style={{ padding: 8 }} />
      <input aria-label="لينك المصدر" placeholder="لينك المصدر العام" value={f.sourceUrl} onChange={(e) => setF({ ...f, sourceUrl: e.target.value })} style={{ padding: 8 }} />
      <input aria-label="اسم المصدر" placeholder="اسم المصدر" value={f.sourceLabel} onChange={(e) => setF({ ...f, sourceLabel: e.target.value })} style={{ padding: 8 }} />
      <button type="button" onClick={async () => { const loc = f.mapUrl.trim() ? parseMapLink(f.mapUrl) : null; if (f.mapUrl.trim() && !loc) { setMsg('مش قادر أقرا الموقع من اللينك. الصق لينك طويل من جوجل ماب أو اكتب الإحداثيات كده: 31.30,30.60.'); return; } const r = await api('/manage/directory-listings', 'POST', { ...(loc ?? {}), kind: f.kind, nameAr: f.nameAr, specialtyAr: f.specialtyAr, villageNameAr: f.villageNameAr, addressText: f.addressText || undefined, phone: f.phone || undefined, notes: f.notes || undefined, sources: [{ url: f.sourceUrl || undefined, label: f.sourceLabel || undefined }] }); if (!r.ok) { setMsg(errOf(r.data as Json)); return; } setMsg('اتضاف المكان (غير موثق لحد المراجعة).'); setF({ kind: 'CLINIC', nameAr: '', specialtyAr: '', villageNameAr: '', addressText: '', phone: '', notes: '', sourceUrl: '', sourceLabel: '', mapUrl: '' }); void load(); }}>إضافة</button>
    </div>
    <h2>{loading || err ? 'الدليل' : `الدليل (${items.length})`}</h2>
    {loading && <p className="manage-message" role="status">جاري تحميل الدليل...</p>}
    {!loading && err && <div className="manage-panel" role="alert">
      <p style={{ color: '#b00', margin: 0 }}>{err}</p>
      <button type="button" onClick={() => void load()}>جرّب تاني</button>
    </div>}
    {!loading && !err && <>
      <p>الإجمالي {items.length} · ظاهر على الموقع {items.length - hidden} · مخفي {hidden}{unconfirmed ? ` · غير متأكد ${unconfirmed}` : ''}</p>
      <p className="note">جمب اسم كل مكان زرّين: «إخفاء من الموقع» بيشيله من الدليل ومن صفحته على طول (وممكن ترجّعه بـ«إظهار على الموقع»)، و«تعديل» بيفتح بياناته كلها.</p>
      <div className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <input aria-label="بحث في الدليل" placeholder="دوّر بالاسم أو التخصص أو القرية أو التليفون" value={q} onChange={(e) => setQ(e.target.value)} style={{ padding: 8, flex: 1, minWidth: 220 }} />
        <select aria-label="فلتر الحالة" value={status} onChange={(e) => setStatus(e.target.value)}>{LISTING_STATUS_FILTERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <span className="note">ظاهر {shown.length}</span>
      </div>
      {pending.length > 0 && <div className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', borderColor: '#1a7f5a' }}>
        <strong style={{ fontSize: 13 }}>توثيق كل غير الموثقين الظاهرين ({pending.length})</strong>
        <input aria-label="سبب التوثيق الجماعي" placeholder="سبب التوثيق (5 حروف على الأقل)" value={bulkReason} onChange={(e) => setBulkReason(e.target.value)} style={{ padding: 6, flex: 1, minWidth: 220 }} />
        <button type="button" disabled={bulkBusy} onClick={() => void bulkVerify()}>{bulkBusy ? 'جاري التوثيق...' : `توثيق ${pending.length}`}</button>
        {bulkNote && <span className="note" role="status">{bulkNote}</span>}
      </div>}
      <div className="results-list">{shown.map((l) => <article className="result-card" key={l.id}>
        <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {l.nameAr}
          <span className="result-type">{KINDS[l.kind] ?? l.kind} · {l.specialtyAr} · {LISTING_STATUS[l.verificationStatus] ?? l.verificationStatus}</span>
          <button type="button" style={{ fontSize: 12, padding: '4px 8px' }} disabled={!!toggling[l.id]} onClick={() => void toggleVisibility(l)}>
            {toggling[l.id] ? '...' : l.verificationStatus === 'VERIFIED' || l.verificationStatus === 'UNVERIFIED' ? 'إخفاء من الموقع' : 'إظهار على الموقع'}
          </button>
          <button type="button" style={{ fontSize: 12, padding: '4px 8px' }} onClick={async () => { const r = await api(`/manage/directory-listings/${l.id}`, 'PATCH', { isFeatured: !l.isFeatured, reason: l.isFeatured ? 'شيل التثبيت من أول النتائج' : 'تثبيت المكان في أول النتائج' }); if (!r.ok) { setMsg(errOf(r.data as Json)); return; } setMsg(l.isFeatured ? 'اتشال التثبيت.' : 'اتثبت في أول نتائج تخصصه. علامة «إعلان» بتظهر بس لما مفتاح التثبيت مفتوح.'); void load(); }}>
            {l.isFeatured ? 'شيل التثبيت' : 'ثبّته في الأول'}
          </button>
          <EditBtn small needReason fields={[{ key: 'kind', label: 'النوع', value: l.kind.toUpperCase(), type: 'select', options: Object.entries(KINDS) }, { key: 'nameAr', label: 'الاسم', value: l.nameAr }, { key: 'specialtyAr', label: 'التخصص', value: l.specialtyAr }, { key: 'villageNameAr', label: 'القرية', value: l.villageNameAr }, { key: 'addressText', label: 'العنوان', value: l.addressText }, { key: 'phone', label: 'التليفون', value: l.phone }, { key: 'mapUrl', label: 'الموقع على الخريطة: الصق لينك جوجل ماب أو إحداثيات', value: '' }, { key: 'notes', label: 'ملاحظات', value: l.notes }]} onSave={async (c, reason) => { const w = withLocation(c); if (w.error) return w.error; const r = await api(`/manage/directory-listings/${l.id}`, 'PATCH', { ...w.body, reason }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحفظ التعديل.'); void load(); return ''; }} />
        </h2>
        <p>{l.villageNameAr}{l.addressText ? ` · ${l.addressText}` : ''}{l.phone ? ` · ${l.phone}` : ''}</p>
        <p>{l.organization ? <span className="result-type">مربوط بمنشأة: {l.organization.name}</span> : <span className="note">مش مربوط بمنشأة (معلومات بس، مش بيتحجز منه).</span>}</p>
        <ListingSources listing={l} />
        <p className="note">المواعيد: {hoursSummary(l.hours)}</p>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', margin: '8px 0' }}>
          <select aria-label="المنشأة" value={pick[l.id] ?? ''} onChange={(e) => setPick({ ...pick, [l.id]: e.target.value })}>
            <option value="">اختار المنشأة...</option>
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}{l.nameAr && o.name.includes(l.nameAr) ? ' (تشابه في الاسم)' : ''}</option>)}
          </select>
          <input aria-label="سبب الربط" placeholder="سبب الربط (5 حروف+)" value={why[l.id] ?? ''} onChange={(e) => setWhy({ ...why, [l.id]: e.target.value })} style={{ padding: 6 }} />
          <button type="button" onClick={async () => {
            const reason = (why[l.id] ?? '').trim();
            if (!pick[l.id]) { setMsg('اختار المنشأة الأول.'); return; }
            if (reason.length < 5) { setMsg('اكتب سبب 5 حروف على الأقل.'); return; }
            const r = await api(`/manage/directory-listings/${l.id}/link`, 'POST', { organizationId: pick[l.id], reason });
            if (!r.ok) { setMsg(errOf(r.data as Json)); return; }
            setMsg('اتربط المكان بالمنشأة. صفحة المكان هتعرض مواعيدها المتاحة.');
            setPick({ ...pick, [l.id]: '' }); setWhy({ ...why, [l.id]: '' }); void load();
          }}>ربط بمنشأة</button>
          {l.organization && <button type="button" className="danger-button" onClick={async () => {
            const reason = (why[l.id] ?? '').trim();
            if (reason.length < 5) { setMsg('اكتب سبب 5 حروف على الأقل قبل فك الربط.'); return; }
            const r = await api(`/manage/directory-listings/${l.id}/unlink`, 'POST', { reason });
            if (!r.ok) { setMsg(errOf(r.data as Json)); return; }
            setMsg('اتفك الربط. المكان رجع معلومات بس.'); setWhy({ ...why, [l.id]: '' }); void load();
          }}>فك الربط</button>}
        </div>
        <div className="result-meta">
          {(l.verificationStatus === 'VERIFIED' || l.verificationStatus === 'UNVERIFIED') && <ReasonBtn label={l.verificationStatus === 'VERIFIED' ? 'إرجاع لغير موثق' : 'توثيق'} onRun={(reason) => review(l, l.verificationStatus === 'VERIFIED' ? 'UNVERIFIED' : 'VERIFIED', reason)} />}
          <HoursBtn listing={l} setMsg={setMsg} onSaved={() => void load()} />
          <DeleteBtn name={l.nameAr} onDelete={async (reason) => { const r = await api(`/manage/directory-listings/${l.id}`, 'DELETE', { reason, confirmName: l.nameAr }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحذف المكان.'); void load(); return ''; }} />
        </div>
      </article>)}</div>
      {shown.length === 0 && <p className="manage-message">مفيش مكان مطابق للبحث أو الفلتر.</p>}
    </>}
  </>;
}

const CLAIM_STATUS: Record<string, string> = { PENDING: 'تحت المراجعة', APPROVED: 'مقبولة', REJECTED: 'مرفوضة' };

/**
 * Places' owners asking for their page. Approving here is the existing organisation review: it verifies the
 * organisation, links the place to it and fills a phone number the place never had. Rejecting closes both.
 */
function ClaimsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<Claim[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [status, setStatus] = useState('PENDING');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    const r = await api(`/manage/directory-claims?status=${status}`);
    if (r.ok) {
      const d = r.data as { items?: Claim[]; counts?: Record<string, number> };
      setItems(d.items ?? []); setCounts(d.counts ?? {}); setErr('');
    } else setErr(r.status === 401 ? 'الجلسة انتهت. حدّث الصفحة وسجّل الدخول تاني.' : `تعذّر تحميل الطلبات (${r.status}). جرّب تاني.`);
    setLoading(false);
  }, [status]);
  useEffect(() => { void load(); }, [load]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  async function decide(c: Claim, decision: 'VERIFIED' | 'REJECTED', reason: string): Promise<string> {
    if (!c.organization) return 'الطلب ملوش منشأة مرتبطة، فمفيش حاجة تتوثّق.';
    const r = await api(`/manage/organizations/${c.organization.id}/status`, 'POST', { status: decision, reason });
    if (!r.ok) return errOf(r.data as Json);
    const claim = (r.data as { claim?: { linked: boolean; phoneFilled: boolean } | null }).claim;
    setMsg(decision === 'REJECTED'
      ? 'اترفض الطلب، والمنشأة اللي كان هيعملها اتقفلت.'
      : claim?.linked
        ? `اتوثّقت المنشأة واتربط المكان بصفحتها${claim.phoneFilled ? '، واتحط رقم المكان اللي في الطلب' : ''}.`
        : 'اتوثّقت المنشأة، بس المكان مربوط بمنشأة تانية. فك الربط من تبويب «الدليل» الأول.');
    void load();
    return '';
  }
  async function decideOnly(c: Claim, approve: boolean, note: string): Promise<string> {
    const r = await api(`/manage/directory-claims/${c.id}/decision`, 'POST', { approve, note });
    if (!r.ok) return errOf(r.data as Json);
    setMsg(approve
      ? 'اتسجل إن المكان ده بتاع اللي في الطلب. لسه محتاج يعمل حساب من «سجّل مكانك» عشان يستلم الصفحة بنفسه.'
      : 'اترفض الطلب، ومفيش حاجة اتغيرت على المكان.');
    void load();
    return '';
  }
  return <>
    <h2>طلبات استلام الصفحات</h2>
    <p className="hint">صاحب المكان بيبعت طلب من زرار «أنا صاحب المكان» اللي على صفحة المكان، أو بحساب كامل من «سجّل مكانك». الطلب بيعمل منشأة قيد المراجعة، وأنت اللي بتقرر: الاعتماد بيوثّق المنشأة ويربط المكان بيها، ولو المكان كان ملوش رقم بيتحط الرقم اللي في الطلب. مفيش حاجة بتتفعّل لوحدها.</p>
    <div className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      {(['PENDING', 'APPROVED', 'REJECTED'] as const).map((k) => <button key={k} type="button" className={status === k ? 'chip on' : 'chip'} onClick={() => setStatus(k)}>
        {CLAIM_STATUS[k]}{counts[k] ? ` (${counts[k]})` : ''}
      </button>)}
      <span className="note">الإجمالي {total}</span>
    </div>
    {loading && <p className="manage-message" role="status">جاري تحميل الطلبات...</p>}
    {!loading && err && <div className="manage-panel" role="alert">
      <p style={{ color: '#b00', margin: 0 }}>{err}</p>
      <button type="button" onClick={() => void load()}>جرّب تاني</button>
    </div>}
    {!loading && !err && (items.length ? <div className="results-list">{items.map((c) => <article className="result-card" key={c.id}>
      <h2>{c.listing.nameAr} <span className="result-type">{KINDS[c.listing.kind] ?? c.listing.kind} · {c.listing.villageNameAr} · {CLAIM_STATUS[c.status] ?? c.status}</span></h2>
      <p>مقدّم الطلب: <strong>{c.contactName}</strong>{c.contactPhone ? ` · تليفون: ${c.contactPhone}` : ''}{c.contactEmail ? ` · إيميل: ${c.contactEmail}` : ''}</p>
      {c.user && <p className="note">الحساب: {c.user.displayName}{c.user.email ? ` · ${c.user.email}` : ''}{c.user.phone ? ` · ${c.user.phone}` : ''}</p>}
      <p>تليفون المكان في الطلب: {c.submittedPlacePhone ? <span dir="ltr">{c.submittedPlacePhone}</span> : 'مفيش'}{c.listing.phone ? ` · على الصفحة دلوقتي: ${c.listing.phone}` : ' · الصفحة ملهاش رقم لسه'}</p>
      {c.specialtyAr && <p className="note">التخصص وقت الطلب: {c.specialtyAr}</p>}
      {c.message && <p className="note">ملاحظة الطالب: {c.message}</p>}
      <p>{c.organization ? <>المنشأة: <strong>{c.organization.name}</strong> · {ORG_STATUS[c.organization.verificationStatus] ?? c.organization.verificationStatus}</> : 'مفيش منشأة مرتبطة'}</p>
      {c.listing.organizationId && c.listing.organizationId !== c.organization?.id && <p className="note">المكان ده مربوط بمنشأة تانية. الاعتماد مش هيسحبه منها.</p>}
      <p className="note">اتقدّم {new Date(c.createdAt).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' })}{c.decidedAt ? ` · اتقرر ${new Date(c.decidedAt).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</p>
      <div className="result-meta" style={{ flexWrap: 'wrap' }}>
        <a href={`/directory/place/${c.listing.id}`} target="_blank" rel="noopener noreferrer">افتح صفحة المكان</a>
        {c.status === 'PENDING' && c.organization && <>
          <ReasonBtn label="اعتماد واستلام الصفحة" onRun={(reason) => decide(c, 'VERIFIED', reason)} />
          <ReasonBtn label="رفض الطلب" danger onRun={(reason) => decide(c, 'REJECTED', reason)} />
        </>}
        {/* A claim that came from «أنا صاحب المكان» has no account yet: the owner's decision is the record of it. */}
        {c.status === 'PENDING' && !c.organization && <>
          <ReasonBtn label="اعتماد الطلب" onRun={(reason) => decideOnly(c, true, reason)} />
          <ReasonBtn label="رفض الطلب" danger onRun={(reason) => decideOnly(c, false, reason)} />
        </>}
      </div>
    </article>)}</div> : <p className="manage-message">مفيش طلبات في الحالة دي.</p>)}
  </>;
}

function PlacesTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [places, setPlaces] = useState<Gov[]>([]); const [df, setDf] = useState({ governorateId: '', nameAr: '' }); const [vf, setVf] = useState({ districtId: '', nameAr: '' });
  const load = useCallback(async () => { const r = await api('/manage/places'); if (r.ok) setPlaces(r.data as Gov[]); }, []);
  useEffect(() => { void load(); }, [load]);
  return <>
    <h2>إضافة مركز</h2>
    <div className="manage-panel" style={{ display: 'flex', gap: 6 }}>
      <select aria-label="المحافظة" value={df.governorateId} onChange={(e) => setDf({ ...df, governorateId: e.target.value })}><option value="">اختار المحافظة</option>{places.map((g) => <option key={g.id} value={g.id}>{g.nameAr}</option>)}</select>
      <input aria-label="اسم المركز" placeholder="اسم المركز" value={df.nameAr} onChange={(e) => setDf({ ...df, nameAr: e.target.value })} style={{ padding: 8 }} />
      <button type="button" onClick={async () => { const r = await api('/manage/districts', 'POST', df); if (!r.ok) { setMsg(errOf(r.data as Json)); return; } setMsg('اتضاف المركز.'); setDf({ governorateId: '', nameAr: '' }); void load(); }}>إضافة</button>
    </div>
    <h2>إضافة قرية</h2>
    <div className="manage-panel" style={{ display: 'flex', gap: 6 }}>
      <select aria-label="المركز" value={vf.districtId} onChange={(e) => setVf({ ...vf, districtId: e.target.value })}><option value="">اختار المركز</option>{places.flatMap((g) => g.districts.map((d) => <option key={d.id} value={d.id}>{d.nameAr} ({g.nameAr})</option>))}</select>
      <input aria-label="اسم القرية" placeholder="اسم القرية" value={vf.nameAr} onChange={(e) => setVf({ ...vf, nameAr: e.target.value })} style={{ padding: 8 }} />
      <button type="button" onClick={async () => { const r = await api('/manage/villages', 'POST', vf); if (!r.ok) { setMsg(errOf(r.data as Json)); return; } setMsg('اتضافت القرية.'); setVf({ districtId: '', nameAr: '' }); void load(); }}>إضافة</button>
    </div>
    <div className="results-list">{places.map((g) => g.districts.map((d) => <article className="result-card" key={d.id}>
      <h2>{d.nameAr} <span className="result-type">{g.nameAr}</span> <EditBtn small fields={[{ key: 'nameAr', label: 'اسم المركز', value: d.nameAr }]} onSave={async (c) => { const r = await api(`/manage/districts/${d.id}`, 'PATCH', c); if (!r.ok) return errOf(r.data as Json); setMsg('اتحفظ التعديل.'); void load(); return ''; }} /></h2>
      {d.villages.map((v) => <p key={v.id}>· {v.nameAr} ({v._count?.branches ?? 0} فرع) <EditBtn small fields={[{ key: 'nameAr', label: 'اسم القرية', value: v.nameAr }]} onSave={async (c, reason) => { const r = await api(`/manage/villages/${v.id}`, 'PATCH', c); if (!r.ok) return errOf(r.data as Json); setMsg('اتحفظ التعديل.'); void load(); return ''; }} /> <DeleteBtn small name={v.nameAr} onDelete={async (reason) => { const r = await api(`/manage/villages/${v.id}`, 'DELETE', { reason, confirmName: v.nameAr }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحذفت القرية.'); void load(); return ''; }} /></p>)}
    </article>))}</div>
  </>;
}

function UsersTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<UserRow[]>([]); const [rs, setRs] = useState<Record<string, string>>({});
  const load = useCallback(async () => { const r = await api('/manage/users'); if (r.ok) setItems(r.data as UserRow[]); }, []);
  useEffect(() => { void load(); }, [load]);
  return <>
    <h2>المستخدمين ({items.length})</h2>
    <div className="results-list">{items.map((u) => <article className="result-card" key={u.id}>
      <h2>{u.displayName} <span className="result-type">{u.status === 'ACTIVE' ? 'نشط' : u.status === 'SUSPENDED' ? 'موقوف' : 'مدعو'}</span></h2>
      <p dir="ltr" style={{ textAlign: 'right' }}>{u.email ?? ''} {u.phone ?? ''}</p>
      <p>{u.memberships.map((m) => `${m.organization.name} (${ROLES[m.role] ?? m.role}${m.status === 'REVOKED' ? ' - موقوف' : ''})`).join('، ') || 'بدون عضويات'}{u.patientProfile ? ' · لديه ملف مريض' : ''}{u.doctorProfile ? ' · لديه ملف طبيب' : ''}</p>
      {u.memberships.filter((m) => m.status !== 'REVOKED').map((m) => <p key={m.id} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span>عضوية: {m.organization.name} ({ROLES[m.role] ?? m.role})</span>
        <button type="button" className="danger-button" onClick={async () => { const reason = (rs[u.id] ?? '').trim(); if (reason.length < 5) { setMsg('اكتب سبب 5 حروف على الأقل قبل فك العضوية.'); return; } const r = await api(`/manage/organizations/${m.organization.id}/members/${m.id}/status`, 'POST', { status: 'REVOKED', reason }); setMsg(r.ok ? 'اتفكت العضوية وخرج المستخدم من الأجهزة.' : errOf(r.data as Json)); void load(); }}>فك العضوية</button>
      </p>)}
      <div className="result-meta" style={{ flexWrap: 'wrap' }}>
        <input aria-label="سبب إجراء المستخدم" placeholder="سبب القرار (5 حروف+)" value={rs[u.id] ?? ''} onChange={(e) => setRs({ ...rs, [u.id]: e.target.value })} style={{ padding: 6 }} />
        <button type="button" className={u.status === 'ACTIVE' ? 'danger-button' : undefined} onClick={async () => { const reason = (rs[u.id] ?? '').trim(); if (reason.length < 5) { setMsg('اكتب سبب 5 حروف على الأقل.'); return; } const r = await api(`/manage/users/${u.id}/status`, 'POST', { status: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE', reason }); setMsg(r.ok ? (u.status === 'ACTIVE' ? 'اتوقف الحساب وخرج من كل الأجهزة.' : 'اتفعل الحساب.') : errOf(r.data as Json)); void load(); }}>{u.status === 'ACTIVE' ? 'إيقاف الحساب' : 'تفعيل الحساب'}</button>
        <PasswordAction account={u.email ?? u.phone ?? u.displayName} onSubmit={async (body) => { const r = await api(`/manage/users/${u.id}/password`, 'POST', body); if (!r.ok) return { ok: false, message: errOf(r.data as Json) }; return { ok: true, password: (r.data as { password?: string }).password }; }} />
        <EditBtn needReason fields={[{ key: 'displayName', label: 'الاسم', value: u.displayName }, { key: 'email', label: 'الإيميل', value: u.email }, { key: 'phone', label: 'الموبايل', value: u.phone }]} onSave={async (c, reason) => { const r = await api(`/manage/users/${u.id}`, 'PATCH', { ...c, reason }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحفظ التعديل.'); void load(); return ''; }} /> <DeleteBtn name={u.email ?? u.phone ?? u.displayName} onDelete={async (reason) => { const r = await api(`/manage/users/${u.id}`, 'DELETE', { reason, confirmName: u.email ?? u.phone ?? u.displayName }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحذف المستخدم.'); void load(); return ''; }} />
      </div>
    </article>)}</div>
  </>;
}

function PaymentsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<Payment[]>([]); const [status, setStatus] = useState(''); const [days, setDays] = useState('30');
  const load = useCallback(async () => { const r = await api(`/manage/payments?days=${days}${status ? `&status=${status}` : ''}`); if (r.ok) setItems((r.data as { payments: Payment[] }).payments); else setMsg(errOf(r.data as Json)); }, [days, status, setMsg]);
  useEffect(() => { void load(); }, [load]);
  const fmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
  const total = items.filter((p) => p.status === 'PAID').reduce((a, p) => a + p.amountCents, 0) / 100;
  return <>
    <h2>المدفوعات والفواتير ({items.length})</h2>
    <p>إجمالي المدفوع في الفترة: {total} جنيه. ملحوظة: الدفع الأونلاين شغال تجريبيا لحد ما حساب Paymob الحقيقي يتفعل.</p>
    <div className="manage-panel" style={{ display: 'flex', gap: 6 }}>
      <select aria-label="الحالة" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">كل الحالات</option><option value="PENDING">معلق</option><option value="PAID">مدفوع</option><option value="FAILED">فشل</option><option value="EXPIRED">منتهي</option><option value="REFUND_DUE">مستحق رد</option><option value="REFUNDED">اترد</option></select>
      <select aria-label="الفترة" value={days} onChange={(e) => setDays(e.target.value)}><option value="7">آخر 7 أيام</option><option value="30">آخر 30 يوم</option><option value="90">آخر 90 يوم</option></select>
    </div>
    <div className="results-list">{items.length ? items.map((p) => <article className="result-card" key={p.id}>
      <h2>{p.organizationName} - {p.branchName} <span className="result-type">{p.status === 'PAID' ? 'مدفوع' : p.status === 'PENDING' ? 'معلق' : p.status}</span></h2>
      <p>{p.serviceName} · {(p.amountCents / 100).toFixed(2)} {p.currency === 'EGP' ? 'جنيه' : p.currency} · حجز {p.bookingReference} · {p.destination === 'PLATFORM' ? 'على حساب المنصة' : 'على حساب العيادة'}</p>
      <p>{fmt.format(new Date(p.createdAt))}{p.paidAt ? ` · اتدفع ${fmt.format(new Date(p.paidAt))}` : ''}</p>
    </article>) : <div className="empty-state"><p>مفيش مدفوعات في الفترة دي.</p></div>}</div>
  </>;
}

/**
 * Every booking on the platform, across all clinics. The owner can search by reference, patient name or phone,
 * service or clinic, filter by status, clinic and date, then cancel one (its time goes back to available) or
 * delete one that no longer holds a time. The clinic panel and the public flow are untouched.
 */
function BookingsTab({ setMsg }: { setMsg: (m: string) => void }) {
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
      <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>من <input aria-label="من تاريخ" type="date" value={filters.from} onChange={(e) => set('from', e.target.value)} /></label>
      <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>إلى <input aria-label="إلى تاريخ" type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} /></label>
      {filtered && <button type="button" onClick={() => { setSearch(''); setFilters(EMPTY); }}>مسح الفلاتر</button>}
    </div>
    <div className="results-list">{!loaded ? <p className="manage-message">جاري التحميل...</p> : items.length ? items.map((b) => {
      const at = b.confirmedStartAt ?? b.preferredStartAt;
      const canCancel = b.status === 'PENDING' || b.status === 'CONFIRMED';
      return <article className="result-card" key={b.id}>
        <h2>{b.patientNameSnapshot} <span className="result-type">{BOOKING_STATUS[b.status] ?? b.status}</span></h2>
        <p>{b.clinic.name} - {b.branch.name} · {b.service}{b.doctor ? ` · د. ${b.doctor}` : ''}</p>
        <p>{b.publicReference} · {at ? fmt.format(new Date(at)) : 'من غير ميعاد محدد'} · {b.patientPhoneSnapshot} · {b.mode === 'DIRECT' ? 'ميعاد محدد' : 'طلب موعد'} · {BOOKING_SOURCE[b.source] ?? b.source}</p>
        {b.operationalNote ? <p>ملاحظة: {b.operationalNote}</p> : null}
        {b.payment ? <p>دفع: {b.payment.status === 'PAID' ? 'مدفوع' : b.payment.status === 'PENDING' ? 'معلق' : b.payment.status} · {(b.payment.amountCents / 100).toFixed(2)} {b.payment.currency === 'EGP' ? 'جنيه' : b.payment.currency}</p> : null}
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

/** What the patient agreed to on this booking, produced from the record: the version, the channel, when, and the text. */
function ConsentView({ bookingId }: { bookingId: string }) {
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

function AnalyticsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [data, setData] = useState<Analytics | null>(null); const [days, setDays] = useState('30');
  useEffect(() => { void (async () => { const r = await api(`/manage/analytics?days=${days}`); if (r.ok) setData(r.data as Analytics); else setMsg(errOf(r.data as Json)); })(); }, [days, setMsg]);
  if (!data) return <p className="manage-message">جاري التحميل...</p>;
  const t = data.totals;
  const bookingsBySource = new Map<string, number>();
  for (const b of t.bookings.bySourceStatus) bookingsBySource.set(b.source, (bookingsBySource.get(b.source) ?? 0) + b.count);
  const confirmedBySource = new Map<string, number>();
  for (const b of t.bookings.bySourceStatus) if (['CONFIRMED', 'CHECKED_IN', 'COMPLETED'].includes(b.status)) confirmedBySource.set(b.source, (confirmedBySource.get(b.source) ?? 0) + b.count);
  const SRC: Record<string, string> = { WEBSITE: 'الموقع', APP: 'التطبيق', PHONE: 'تليفون', WALK_IN: 'حضور شخصي', ADMIN: 'إدارة' };
  /** A step-to-step rate; a step nobody reached is shown as a dash rather than as 0%, which reads like a failure. */
  const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—');
  return <>
    <h2>الزيارات والحجوزات (آخر {days} يوم)</h2>
    <div className="manage-panel" style={{ display: 'flex', gap: 6 }}>
      <select aria-label="الفترة" value={days} onChange={(e) => setDays(e.target.value)}><option value="7">آخر 7 أيام</option><option value="30">آخر 30 يوم</option><option value="90">آخر 90 يوم</option></select>
    </div>
    <div className="manage-panel">
      <p><strong>زيارات الموقع:</strong> {t.pageViews.WEBSITE ?? 0} · <strong>زيارات التطبيق:</strong> {t.pageViews.APP ?? 0}</p>
      <p><strong>زيارات صفحات مقدمي الخدمة:</strong> {(t.providerViews.WEBSITE ?? 0) + (t.providerViews.APP ?? 0)} (موقع: {t.providerViews.WEBSITE ?? 0} · تطبيق: {t.providerViews.APP ?? 0})</p>
      <p><strong>ضغطات التواصل:</strong> اتصال: {t.contactTaps.CALL ?? 0} · واتساب: {t.contactTaps.WHATSAPP ?? 0} · الاتجاهات: {t.contactTaps.DIRECTIONS ?? 0}</p>
      <p><strong>الحجوزات:</strong> {[...bookingsBySource.entries()].map(([s, n]) => `${SRC[s] ?? s}: ${n}`).join(' · ') || 'لا يوجد'}</p>
      <p><strong>اتأكدت/اتعملت:</strong> {[...confirmedBySource.entries()].map(([s, n]) => `${SRC[s] ?? s}: ${n}`).join(' · ') || 'لا يوجد'}</p>
    </div>
    {data.funnel && <><h2>من البحث للحجز</h2>
      <div className="manage-panel">
        <p><strong>بحث:</strong> {data.funnel.searches} · <strong>فتح صفحة مكان:</strong> {data.funnel.placeViews} · <strong>بدأ حجز:</strong> {data.funnel.bookingStarted} · <strong>حجز اتأكد:</strong> {data.funnel.bookingConfirmed}</p>
        <p className="note">التحويل: من البحث لصفحة المكان {pct(data.funnel.placeViews, data.funnel.searches)} · من صفحة المكان لبدء الحجز {pct(data.funnel.bookingStarted, data.funnel.placeViews)} · من بدء الحجز للتأكيد {pct(data.funnel.bookingConfirmed, data.funnel.bookingStarted)}</p>
      </div></>}
    {data.channels && data.channels.length > 0 && <><h2>الزيارات بتيجي منين</h2>
      <div className="manage-panel">
        <table className="clinic-hours"><thead><tr><th>المصدر</th><th>بحث</th><th>صفحة مكان</th><th>بدأ حجز</th><th>حجز اتأكد</th></tr></thead><tbody>
          {data.channels.map((c) => <tr key={c.channel}><th scope="row">{CHANNEL_AR[c.channel] ?? c.channel}</th><td>{c.searches}</td><td>{c.placeViews}</td><td>{c.bookingStarted}</td><td>{c.bookingConfirmed}</td></tr>)}
        </tbody></table>
        <p className="note">المصدر بيتسجل من لينك عليه <code dir="ltr">?src=whatsapp</code> أو <code dir="ltr">?src=facebook</code> أو من الصفحة اللي الزائر جاي منها (جوجل، فيسبوك، واتساب). «مش متسجل» يعني العدادات القديمة اللي اتسجلت قبل ما المصدر يتسجل.</p>
      </div></>}
    {data.topSearches && data.topSearches.length > 0 && <><h2>أكتر اللي بيتكتب في البحث</h2>
      <div className="manage-panel"><p>{data.topSearches.map((s) => `${s.words} (${s.count})`).join(' · ')}</p></div></>}
    <h2>زيارات كل منشأة</h2>
    <div className="results-list">{data.perOrganization.length ? data.perOrganization.map((o) => { const bk = data.bookingsPerOrganization.find((b) => b.organizationId === o.organizationId); return <article className="result-card" key={o.organizationId}>
      <h2>{o.name}</h2>
      <p>زيارات الصفحة: {o.views} · اتصال: {o.contactTaps.CALL ?? 0} · واتساب: {o.contactTaps.WHATSAPP ?? 0} · حجوزات: {bk?.bookings ?? 0} (مؤكد أو أكثر: {bk?.confirmed ?? 0})</p>
    </article>; }) : <div className="empty-state"><p>مفيش زيارات لسه.</p></div>}</div>
    <h2>زيارات وضغطات أماكن الدليل</h2>
    <div className="results-list">{data.perListing.length ? data.perListing.map((l) => <article className="result-card" key={l.directoryListingId}><h2>{l.name}</h2><p>أحداث مسجلة: {l.events}</p></article>) : <div className="empty-state"><p>مفيش بيانات لسه.</p></div>}</div>
  </>;
}

function AccountTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [cur, setCur] = useState(''); const [nw, setNw] = useState(''); const [again, setAgain] = useState(''); const [show, setShow] = useState(false); const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [me, setMe] = useState<{ displayName: string; email: string } | null>(null);
  const [pf, setPf] = useState({ displayName: '', email: '', currentPassword: '' }); const [pnote, setPnote] = useState<{ ok: boolean; text: string } | null>(null); const [pbusy, setPbusy] = useState(false);
  useEffect(() => { void (async () => { const r = await api('/health'); if (r.ok) { const a = (r.data as { admin?: { displayName: string; email: string } }).admin; if (a) { setMe(a); setPf((x) => ({ ...x, displayName: a.displayName, email: a.email })); } } })(); }, []);
  async function submit() {
    setMsg(''); setNote(null);
    if (!cur) { setNote({ ok: false, text: 'اكتب الباسورد الحالي.' }); return; }
    if (nw.length < 16) { setNote({ ok: false, text: `الباسورد الجديد لازم يكون 16 حرف على الأقل (انت كاتب ${nw.length}).` }); return; }
    if (nw !== again) { setNote({ ok: false, text: 'الباسورد الجديد وتأكيده مش متطابقين.' }); return; }
    if (nw === cur) { setNote({ ok: false, text: 'الباسورد الجديد لازم يختلف عن القديم.' }); return; }
    setBusy(true);
    let r: Awaited<ReturnType<typeof api>>;
    try { r = await api('/manage/change-password', 'POST', { currentPassword: cur, newPassword: nw }); } catch { setBusy(false); setNote({ ok: false, text: 'مفيش اتصال بالسيرفر. جرب تاني.' }); return; }
    setBusy(false);
    if (!r.ok) { setNote({ ok: false, text: r.status === 401 ? 'الباسورد الحالي غلط.' : r.status === 403 ? 'الجلسة انتهت. سجل دخول تاني وجرب.' : errOf(r.data as Json) }); return; }
    setCur(''); setNw(''); setAgain(''); setNote({ ok: true, text: 'اتغير الباسورد بنجاح. استخدم الجديد في الدخول المرة الجاية.' });
  }
  async function saveProfile() {
    setPnote(null);
    const changes: Record<string, string> = {};
    if (me && pf.displayName.trim() !== me.displayName) changes.displayName = pf.displayName.trim();
    if (me && pf.email.trim().toLowerCase() !== me.email) changes.email = pf.email.trim().toLowerCase();
    if (!Object.keys(changes).length) { setPnote({ ok: false, text: 'مفيش تغيير.' }); return; }
    if (!pf.currentPassword) { setPnote({ ok: false, text: 'اكتب الباسورد الحالي لتأكيد التعديل.' }); return; }
    setPbusy(true); const r = await api('/manage/profile', 'PATCH', { ...changes, currentPassword: pf.currentPassword }); setPbusy(false);
    if (!r.ok) { setPnote({ ok: false, text: r.status === 401 ? 'الباسورد الحالي غلط.' : errOf(r.data as Json) }); return; }
    const a = r.data as { displayName: string; email: string }; setMe(a); setPf({ displayName: a.displayName, email: a.email, currentPassword: '' }); setPnote({ ok: true, text: 'اتحفظت بيانات حسابك.' });
  }
  const noteBox = (n: { ok: boolean; text: string } | null) => n ? <p role="alert" style={{ margin: '8px 0', padding: '10px 12px', borderRadius: 10, background: n.ok ? '#e4f6ec' : '#fde8e8', color: n.ok ? '#0d6b3c' : '#a11', fontWeight: 600 }}>{n.text}</p> : null;
  return <>
    <h2>تغيير باسورد الإدارة</h2>
    <p>الباسورد الجديد 16 حرف على الأقل. بعد التغيير بتتقفل أي جلسات تانية مفتوحة بالباسورد القديم.</p>
    <form className="manage-panel admin-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <label>الباسورد الحالي<input type={show ? 'text' : 'password'} autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></label>
      <label>الباسورد الجديد (16 حرف على الأقل)<input type={show ? 'text' : 'password'} autoComplete="new-password" value={nw} onChange={(e) => setNw(e.target.value)} /></label>
      <label>اكتب الجديد تاني<input type={show ? 'text' : 'password'} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
      <label className="admin-check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> إظهار الباسورد</label>
      {noteBox(note)}
      <button type="submit" className="admin-submit" disabled={busy}>{busy ? 'جاري التغيير...' : 'تغيير الباسورد'}</button>
    </form>
    <h2>بيانات حسابي (الاسم والإيميل)</h2>
    <p>تغيير الإيميل بيغير إيميل دخولك. لازم تكتب الباسورد الحالي للتأكيد.</p>
    <form className="manage-panel admin-form" onSubmit={(e) => { e.preventDefault(); void saveProfile(); }}>
      <label>الاسم<input value={pf.displayName} onChange={(e) => setPf({ ...pf, displayName: e.target.value })} /></label>
      <label>الإيميل<input type="email" dir="ltr" value={pf.email} onChange={(e) => setPf({ ...pf, email: e.target.value })} /></label>
      <label>الباسورد الحالي<input type="password" autoComplete="current-password" value={pf.currentPassword} onChange={(e) => setPf({ ...pf, currentPassword: e.target.value })} /></label>
      {noteBox(pnote)}
      <button type="submit" className="admin-submit" disabled={pbusy}>{pbusy ? 'جاري الحفظ...' : 'حفظ بياناتي'}</button>
    </form>
  </>;
}
