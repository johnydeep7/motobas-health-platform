'use client';

import { useEffect, useState } from 'react';
import HourlyReport from '../../../_components/HourlyReport';
import { CHANNEL_AR } from '../labels';
import { errOf } from '../shared';
import { api } from '../shared';
import type { Json, Analytics } from '../types';
import { ReportStat, ReportStats } from '../../../_components/ReportBlocks';
import { arabicDigits, figure } from '../../../_lib/digits';

export function AnalyticsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [data, setData] = useState<Analytics | null>(null);
  const [days, setDays] = useState('30');
  useEffect(() => {
    void (async () => {
      const r = await api(`/manage/analytics?days=${days}`);
      if (r.ok) setData(r.data as Analytics);
      else setMsg(errOf(r.data as Json));
    })();
  }, [days, setMsg]);
  if (!data) return <p className="manage-message">جاري التحميل...</p>;
  const t = data.totals;
  const bookingsBySource = new Map<string, number>();
  for (const b of t.bookings.bySourceStatus) bookingsBySource.set(b.source, (bookingsBySource.get(b.source) ?? 0) + b.count);
  const confirmedBySource = new Map<string, number>();
  for (const b of t.bookings.bySourceStatus)
    if (['CONFIRMED', 'CHECKED_IN', 'COMPLETED'].includes(b.status))
      confirmedBySource.set(b.source, (confirmedBySource.get(b.source) ?? 0) + b.count);
  const SRC: Record<string, string> = {
    WEBSITE: 'الموقع',
    APP: 'التطبيق',
    PHONE: 'تليفون',
    WALK_IN: 'حضور شخصي',
    ADMIN: 'إدارة',
    UNKNOWN: 'عميل ما قالش',
  };
  /** A step-to-step rate; a step nobody reached is shown as a dash rather than as 0%, which reads like a failure. */
  const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—');
  /** One search can open many places, so this step is a ratio. Shown as a percentage it would pass 100%, which is not a rate. */
  const perSearch = (views: number, searches: number) => (searches > 0 ? (views / searches).toFixed(1) : '—');
  return (
    <>
      <h2>الزيارات والحجوزات (آخر {days} يوم)</h2>
      <div className="manage-panel" style={{ display: 'flex', gap: 6 }}>
        <select aria-label="الفترة" value={days} onChange={(e) => setDays(e.target.value)}>
          <option value="7">آخر 7 أيام</option>
          <option value="30">آخر 30 يوم</option>
          <option value="90">آخر 90 يوم</option>
        </select>
      </div>
      {/* The numbers are figures, not a paragraph: this is the screen the owner reads to judge the site, and a rate or a
        count has to be scannable in one glance. Same block as the clinic's report (ReportBlocks), so the two screens
        cannot drift apart. */}
      <ReportStats>
        {[
          { label: 'زيارات الموقع', value: figure(t.pageViews.WEBSITE ?? 0) },
          { label: 'زيارات التطبيق', value: figure(t.pageViews.APP ?? 0) },
          {
            label: 'زيارات صفحات مقدمي الخدمة',
            value: figure((t.providerViews.WEBSITE ?? 0) + (t.providerViews.APP ?? 0)),
            hint: `موقع ${arabicDigits(t.providerViews.WEBSITE ?? 0)} · تطبيق ${arabicDigits(t.providerViews.APP ?? 0)}`,
          },
          { label: 'ضغطات اتصال', value: figure(t.contactTaps.CALL ?? 0) },
          { label: 'ضغطات واتساب', value: figure(t.contactTaps.WHATSAPP ?? 0) },
          { label: 'ضغطات الاتجاهات', value: figure(t.contactTaps.DIRECTIONS ?? 0) },
          {
            label: 'حجوزات',
            value: figure([...bookingsBySource.values()].reduce((a, b) => a + b, 0)),
            hint: [...bookingsBySource.entries()].map(([s, n]) => `${SRC[s] ?? s} ${arabicDigits(n)}`).join(' · ') || 'لا يوجد',
          },
          { label: 'مؤكدة أو منفذة (بالمصدر)', value: figure([...confirmedBySource.values()].reduce((a, b) => a + b, 0)) },
        ].map((stat) => (
          <ReportStat key={stat.label} label={stat.label} value={stat.value} hint={stat.hint} />
        ))}
      </ReportStats>
      {confirmedBySource.size === 0 && data.funnel && data.funnel.bookingConfirmed > 0 && (
        <p className="report-note">
          الحجوزات المؤكدة دي جت من غير مصدر مسجل، فمش ظاهرة في خانة «بالمصدر». العدد الكلي في «من البحث للحجز» تحت:{' '}
          <span className="tnum">{data.funnel.bookingConfirmed}</span>.
        </p>
      )}
      {data.funnel && (
        <>
          <h2>من البحث للحجز</h2>
          <ReportStats>
            {[
              { label: 'بحث', value: figure(data.funnel.searches) },
              { label: 'فتح صفحة مكان', value: figure(data.funnel.placeViews) },
              { label: 'بدأ حجز', value: figure(data.funnel.bookingStarted) },
              { label: 'حجز اتأكد', value: figure(data.funnel.bookingConfirmed) },
            ].map((stat) => (
              <ReportStat key={stat.label} label={stat.label} value={stat.value} />
            ))}
          </ReportStats>
          <p className="report-note">
            {/* A search opens more than one place, so that first step is a ratio, not a percentage: a conversion rate over
            100% is not a rate and reads as a bug. */}
            كل بحث بيفتح <span className="tnum">{perSearch(data.funnel.placeViews, data.funnel.searches)}</span> صفحة مكان · من صفحة المكان
            لبدء الحجز <span className="tnum">{pct(data.funnel.bookingStarted, data.funnel.placeViews)}</span> · من بدء الحجز للتأكيد{' '}
            <span className="tnum">{pct(data.funnel.bookingConfirmed, data.funnel.bookingStarted)}</span>
          </p>
        </>
      )}
      {data.channels && data.channels.length > 0 && (
        <>
          <h2>الزيارات بتيجي منين</h2>
          <div className="manage-panel">
            <p className="table-hint">اسحب لعرض باقي الأعمدة</p>
            <div className="table-scroll">
              <table className="clinic-hours">
                <thead>
                  <tr>
                    <th>المصدر</th>
                    <th>بحث</th>
                    <th>صفحة مكان</th>
                    <th>بدأ حجز</th>
                    <th>حجز اتأكد</th>
                  </tr>
                </thead>
                <tbody>
                  {data.channels.map((c) => (
                    <tr key={c.channel}>
                      <th scope="row">{CHANNEL_AR[c.channel] ?? c.channel}</th>
                      <td>{c.searches}</td>
                      <td>{c.placeViews}</td>
                      <td>{c.bookingStarted}</td>
                      <td>{c.bookingConfirmed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="note">
              المصدر بيتسجل من لينك عليه <code dir="ltr">?src=whatsapp</code> أو <code dir="ltr">?src=facebook</code> أو من الصفحة اللي
              الزائر جاي منها (جوجل، فيسبوك، واتساب). «مش متسجل» يعني العدادات القديمة اللي اتسجلت قبل ما المصدر يتسجل.
            </p>
          </div>
        </>
      )}
      {data.topSearches && data.topSearches.length > 0 && (
        <>
          <h2>أكتر اللي بيتكتب في البحث</h2>
          <div className="manage-panel">
            <p>{data.topSearches.map((s) => `${s.words} (${s.count})`).join(' · ')}</p>
          </div>
        </>
      )}
      <h2>زيارات كل منشأة</h2>
      <div className="results-list">
        {data.perOrganization.length ? (
          data.perOrganization.map((o) => {
            const bk = data.bookingsPerOrganization.find((b) => b.organizationId === o.organizationId);
            return (
              <article className="result-card" key={o.organizationId}>
                <h2>{o.name}</h2>
                <p>
                  زيارات الصفحة: {o.views} · اتصال: {o.contactTaps.CALL ?? 0} · واتساب: {o.contactTaps.WHATSAPP ?? 0} · حجوزات:{' '}
                  {bk?.bookings ?? 0} (مؤكد أو أكثر: {bk?.confirmed ?? 0})
                </p>
              </article>
            );
          })
        ) : (
          <div className="empty-state">
            <p>مفيش زيارات لسه.</p>
          </div>
        )}
      </div>
      <HourlyReport load={api} base="/reports" />
      <h2>زيارات وضغطات الأماكن</h2>
      <div className="results-list">
        {data.perListing.length ? (
          data.perListing.map((l) => (
            <article className="result-card" key={l.directoryListingId}>
              <h2>{l.name}</h2>
              <p>أحداث مسجلة: {l.events}</p>
            </article>
          ))
        ) : (
          <div className="empty-state">
            <p>مفيش بيانات لسه.</p>
          </div>
        )}
      </div>
    </>
  );
}
