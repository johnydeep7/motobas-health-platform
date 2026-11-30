'use client';

import { useEffect, useState } from 'react';

type Ov = { days: number; clinicsByStatus: Record<string, number>; activeBranches: number; directoryListings: number; newClinics: number; newAccounts: number;
  bookings: { total: number; today: number; byStatus: Record<string, number>; bySource: Record<string, number> }; rates: { noShowPct: number | null; cancelPct: number | null }; topServices: Array<{ name: string; bookings: number }> };
type Audit = { entries: Array<{ id: string; action: string; actorType: string; entityType: string; reason: string | null; createdAt: string }> };
const STATUS_AR: Record<string, string> = { PENDING: 'قيد المراجعة', CONFIRMED: 'مؤكد', CHECKED_IN: 'وصل', COMPLETED: 'اكتمل', CANCELLED: 'ملغي', NO_SHOW: 'لم يحضر', EXPIRED: 'منتهي', REJECTED: 'مرفوض', VERIFIED: 'موثقة', UNVERIFIED: 'غير موثقة' };
const fmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' });

/** Platform owner's key numbers (counts only) and the recent audit trail. No patient data is shown or sent anywhere. */
export default function AdminOverview({ call }: { call: (path: string) => Promise<{ ok: boolean; data: unknown }> }) {
  const [ov, setOv] = useState<Ov | null>(null); const [audit, setAudit] = useState<Audit | null>(null); const [days, setDays] = useState(30); const [err, setErr] = useState(false);
  useEffect(() => { let alive = true; (async () => {
    const [a, b] = await Promise.all([call(`/overview?days=${days}`), call('/audit-log?limit=30')]);
    if (!alive) return; setErr(!a.ok); if (a.ok) setOv(a.data as Ov); if (b.ok) setAudit(b.data as Audit);
  })(); return () => { alive = false; }; }, [call, days]);
  if (err) return <p className="manage-message">تعذر تحميل الأرقام.</p>;
  if (!ov) return <p>جاري التحميل...</p>;
  const stat = (label: string, v: string | number) => <div className="result-card" key={label}><strong>{v}</strong><br />{label}</div>;
  return <section aria-label="ملخص المنصة">
    <label htmlFor="ov-days">الفترة</label>
    <select id="ov-days" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>آخر 7 أيام</option><option value={30}>آخر 30 يوم</option><option value={90}>آخر 90 يوم</option></select>
    <div className="results-list">
      {stat('حجوزات النهاردة', ov.bookings.today)}{stat(`حجوزات آخر ${ov.days} يوم`, ov.bookings.total)}
      {stat('نسبة عدم الحضور', ov.rates.noShowPct === null ? 'لا بيانات' : `${ov.rates.noShowPct}%`)}{stat('نسبة الإلغاء', ov.rates.cancelPct === null ? 'لا بيانات' : `${ov.rates.cancelPct}%`)}
      {stat('عيادات جديدة', ov.newClinics)}{stat('حسابات جديدة', ov.newAccounts)}{stat('فروع مفعلة', ov.activeBranches)}{stat('أماكن في الدليل', ov.directoryListings)}
    </div>
    <p>العيادات: {Object.entries(ov.clinicsByStatus).map(([k, v]) => `${STATUS_AR[k] ?? k} ${v}`).join(' · ') || 'لا يوجد'}</p>
    <p>الحجوزات حسب الحالة: {Object.entries(ov.bookings.byStatus).map(([k, v]) => `${STATUS_AR[k] ?? k} ${v}`).join(' · ') || 'لا يوجد'}</p>
    {ov.topServices.length > 0 && <p>أكتر الخدمات حجزًا: {ov.topServices.map((t) => `${t.name} (${t.bookings})`).join(' · ')}</p>}
    <h3>آخر العمليات في سجل المراجعة</h3>
    <ul>{audit?.entries.length ? audit.entries.map((e) => <li key={e.id}>{fmt.format(new Date(e.createdAt))} · {e.action} · {e.entityType}{e.reason ? ` · ${e.reason}` : ''}</li>) : <li>لا توجد عمليات</li>}</ul>
  </section>;
}
