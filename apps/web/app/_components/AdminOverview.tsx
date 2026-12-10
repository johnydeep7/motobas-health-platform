'use client';

import { useEffect, useState } from 'react';

type Ov = { days: number; daily: Array<{ date: string; bookings: number }>; clinicsByStatus: Record<string, number>; activeBranches: number; directoryListings: number; newClinics: number; newAccounts: number;
  window?: { from: string; to: string }; bookings: { total: number; today: number; upcoming?: number; byStatus: Record<string, number>; bySource: Record<string, number> }; rates: { noShowPct: number | null; cancelPct: number | null }; topServices: Array<{ name: string; bookings: number }> };
const AUDIT_AR: Record<string, string> = {
  ORGANIZATION_VERIFIED: 'اعتماد منشأة', ORGANIZATION_SUSPENDED: 'إيقاف منشأة', ORGANIZATION_REJECTED: 'رفض منشأة', ORGANIZATION_CREATED: 'إنشاء منشأة', CLINIC_SELF_SIGNUP: 'تسجيل عيادة جديدة',
  DOCTOR_PROFILE_CREATED: 'إضافة طبيب', DOCTOR_BIO_UPDATED: 'تعديل نبذة طبيب', DOCTOR_VERIFIED: 'اعتماد طبيب', DOCTOR_SUSPENDED: 'إيقاف طبيب', DOCTOR_REJECTED: 'رفض طبيب',
  BRANCH_CREATED: 'إضافة فرع', BRANCH_SERVICE_CREATED_INACTIVE: 'إضافة خدمة (غير مفعلة)', BRANCH_SERVICE_UPDATED: 'تعديل خدمة',
  BOOKING_CREATED: 'حجز جديد', BOOKINGS_DAY_VIEWED: 'عرض حجوزات يوم', ANALYTICS_VIEWED: 'عرض الإحصائيات',
  AVAILABILITY_SLOTS_GENERATED: 'توليد مواعيد', SCHEDULE_RULE_CREATED: 'إضافة جدول عمل', SCHEDULE_RULE_DEACTIVATED: 'إيقاف جدول عمل', SCHEDULE_EXCEPTION_SET: 'تسجيل إجازة أو استثناء',
  ONLINE_PAYMENT_SETTING_CHANGED: 'تغيير إعداد الدفع الأونلاين', PAYMENT_ACCOUNT_SET: 'ضبط حساب دفع', PAYMENT_ACCOUNT_REMOVED: 'إزالة حساب دفع', PAYMENT_DESTINATION_SET: 'ضبط جهة تحويل',
  BOOKING_CONFIRMED: 'تأكيد حجز', BOOKING_CANCELLED: 'إلغاء حجز', BOOKING_COMPLETED: 'إتمام زيارة', BOOKING_NO_SHOW: 'عدم حضور',
  BOOKING_RESCHEDULED: 'تغيير ميعاد حجز', BOOKING_EXPIRED: 'انتهاء حجز غير مؤكد', MANAGE_TOKEN_REISSUED: 'إعادة إصدار رمز إدارة الحجز',
  BRANCH_ACTIVATED: 'تفعيل فرع', BRANCH_DEACTIVATED: 'إيقاف فرع', BRANCH_SERVICE_ACTIVATED: 'تفعيل خدمة', BRANCH_SERVICE_DEACTIVATED: 'إيقاف خدمة',
  DIRECTORY_LISTING_VERIFIED: 'توثيق مكان في الدليل', DIRECTORY_LISTING_SUSPENDED: 'إيقاف مكان في الدليل', DIRECTORY_LISTING_REJECTED: 'رفض مكان في الدليل',
  PAYMENT_PAID: 'دفع أونلاين مكتمل', PAYMENT_REFUND_DUE: 'دفع محتاج استرداد',
};
type Audit = { entries: Array<{ id: string; action: string; actorType: string; entityType: string; reason: string | null; createdAt: string }> };
const STATUS_AR: Record<string, string> = { PENDING: 'قيد المراجعة', CONFIRMED: 'مؤكد', CHECKED_IN: 'وصل', COMPLETED: 'اكتمل', CANCELLED: 'ملغي', NO_SHOW: 'لم يحضر', EXPIRED: 'منتهي', REJECTED: 'مرفوض', VERIFIED: 'موثقة', UNVERIFIED: 'غير موثقة' };
const fmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' });

/** Dependency-free SVG charts: no chart library, no third party, nothing extra to download on mobile. */
function Bars({ data, label, color = '#0f766e' }: { data: Array<{ k: string; v: number }>; label: string; color?: string }) {
  const max = Math.max(1, ...data.map((d) => d.v)); const w = 300, h = 110, bw = w / Math.max(1, data.length);
  return <figure style={{ margin: '12px 0' }}><svg viewBox={`0 0 ${w} ${h + 18}`} role="img" aria-label={label} style={{ width: '100%', maxWidth: 560 }}>
    {data.map((d, i) => <g key={d.k}><rect x={i * bw + 1} y={h - (d.v / max) * h} width={Math.max(1, bw - 2)} height={(d.v / max) * h} fill={color} rx="2"><title>{`${d.k}: ${d.v}`}</title></rect>
      {i % Math.ceil(data.length / 6) === 0 && <text x={i * bw} y={h + 13} fontSize="9" fill="#475569">{d.k.slice(-5)}</text>}</g>)}
    <line x1="0" y1={h} x2={w} y2={h} stroke="#cbd5e1" /></svg><figcaption style={{ fontSize: 13 }}>{label} (أعلى قيمة {max})</figcaption></figure>;
}
const COLORS: Record<string, string> = { COMPLETED: '#15803d', CONFIRMED: '#0f766e', CHECKED_IN: '#0369a1', PENDING: '#b45309', CANCELLED: '#64748b', NO_SHOW: '#b91c1c', EXPIRED: '#94a3b8', REJECTED: '#7f1d1d', VERIFIED: '#15803d', UNVERIFIED: '#94a3b8' };
function HBars({ rows, label }: { rows: Array<{ k: string; name: string; v: number }>; label: string }) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return <figure style={{ margin: '12px 0' }} aria-label={label}><figcaption style={{ fontSize: 13, fontWeight: 700 }}>{label}</figcaption>
    {rows.length ? rows.map((r) => <div key={r.k} style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '4px 0', fontSize: 13 }}>
      <span style={{ width: 96, flexShrink: 0 }}>{r.name}</span><div style={{ flex: 1, background: '#e2e8f0', borderRadius: 4, height: 14 }}><div style={{ width: `${(r.v / max) * 100}%`, background: COLORS[r.k] ?? '#0f766e', height: 14, borderRadius: 4 }} /></div><span style={{ width: 32 }}>{r.v}</span></div>) : <p>لا يوجد</p>}
  </figure>;
}

/** Platform owner's key numbers (counts only) and the recent audit trail. No patient data is shown or sent anywhere. */
export default function AdminOverview({ call }: { call: (path: string) => Promise<{ ok: boolean; data: unknown }> }) {
  const [ov, setOv] = useState<Ov | null>(null); const [audit, setAudit] = useState<Audit | null>(null); const [days, setDays] = useState(30); const [err, setErr] = useState(false);
  useEffect(() => { let alive = true; void (async () => {
    const [a, b] = await Promise.all([call(`/overview?days=${days}`), call('/audit-log?limit=30')]);
    if (!alive) return; setErr(!a.ok); if (a.ok) setOv(a.data as Ov); if (b.ok) setAudit(b.data as Audit);
  })(); return () => { alive = false; }; }, [call, days]);
  if (err) return <p className="manage-message">تعذر تحميل الأرقام.</p>;
  if (!ov) return <p>جاري التحميل...</p>;
  const stat = (label: string, v: string | number) => <div className="result-card" key={label} style={{ padding: 12, margin: 0 }}><strong style={{ fontSize: 20 }}>{v}</strong><br /><span style={{ fontSize: 13 }}>{label}</span></div>;
  return <section aria-label="ملخص المنصة">
    <label htmlFor="ov-days">الفترة</label>
    <select id="ov-days" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>آخر 7 أيام</option><option value={30}>آخر 30 يوم</option><option value={90}>آخر 90 يوم</option></select>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, margin: '12px 0' }}>
      {stat('مواعيد النهاردة', ov.bookings.today)}{stat(`مواعيد آخر ${ov.days} يوم`, ov.bookings.total)}{ov.bookings.upcoming === undefined ? null : stat('مواعيد جاية', ov.bookings.upcoming)}
      {stat('نسبة عدم الحضور', ov.rates.noShowPct === null ? 'لا بيانات' : `${ov.rates.noShowPct}%`)}{stat('نسبة الإلغاء', ov.rates.cancelPct === null ? 'لا بيانات' : `${ov.rates.cancelPct}%`)}
      {stat('عيادات جديدة', ov.newClinics)}{stat('حسابات جديدة', ov.newAccounts)}{stat('فروع مفعلة', ov.activeBranches)}{stat('أماكن في الدليل', ov.directoryListings)}
    </div>
    {ov.window && <p style={{ fontSize: 13 }}>الأرقام بتعد المواعيد حسب يوم الموعد (بتوقيت القاهرة) من {ov.window.from} لحد {ov.window.to}، والمواعيد الجاية بعد كده بتتعد لوحدها.</p>}
    <Bars data={ov.daily.map((d) => ({ k: d.date, v: d.bookings }))} label={`الحجوزات كل يوم (آخر ${ov.days} يوم)`} />
    <HBars label="الحجوزات حسب الحالة" rows={Object.entries(ov.bookings.byStatus).map(([k, v]) => ({ k, name: STATUS_AR[k] ?? k, v }))} />
    <HBars label="أكتر الخدمات حجزًا" rows={ov.topServices.map((t) => ({ k: t.name, name: t.name, v: t.bookings }))} />
    <HBars label="العيادات حسب التوثيق" rows={Object.entries(ov.clinicsByStatus).map(([k, v]) => ({ k, name: STATUS_AR[k] ?? k, v }))} />
    <h3>آخر العمليات في سجل المراجعة</h3>
    <ul>{audit?.entries.length ? audit.entries.map((e) => <li key={e.id}>{fmt.format(new Date(e.createdAt))} · {AUDIT_AR[e.action] ?? e.action}{e.reason ? ` · ${e.reason}` : ''}</li>) : <li>لا توجد عمليات</li>}</ul>
  </section>;
}
