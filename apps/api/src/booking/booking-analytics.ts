/** Pure statistics for the doctor/clinic/admin dashboard. No patient identity leaves this file: only counts and rates. */
export type AnalyticsRow = { status: string; at: Date; service: string; phone: string; createdAt: Date };
import { addDaysToKey as addDaysKey, cairoDayKey, cairoHour, cairoWeekday as weekday } from '@motobas/contracts';
export const ACTIVE = new Set(['PENDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED']);
// Re-exported because the reports read the Cairo day and hour from here.
export { cairoDayKey, cairoHour };
export const WD_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

export function buildAnalytics(rows: AnalyticsRow[], daysIn: number, now = new Date(), range?: { from: string; to: string }) {
  const today = cairoDayKey(now);
  const start = range ? range.from : addDaysKey(today, -(daysIn - 1));
  const end = range ? range.to : today;
  const days = Math.max(
    1,
    Math.min(366, Math.round((new Date(`${end}T12:00:00Z`).getTime() - new Date(`${start}T12:00:00Z`).getTime()) / 86400_000) + 1),
  );
  const perDay = new Map<string, number>(); // active bookings per Cairo day (all rows, past and future)
  for (const r of rows)
    if (ACTIVE.has(r.status)) {
      const k = cairoDayKey(r.at);
      perDay.set(k, (perDay.get(k) ?? 0) + 1);
    }
  const inRange = rows.filter((r) => {
    const k = cairoDayKey(r.at);
    return k >= start && k <= end;
  });
  const active = inRange.filter((r) => ACTIVE.has(r.status));

  const daily = Array.from({ length: days }, (_, i) => {
    const date = addDaysKey(start, i);
    return { date, bookings: perDay.get(date) ?? 0 };
  });
  const byStatus: Record<string, number> = {};
  for (const r of inRange) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
  const attendedBase = (byStatus.COMPLETED ?? 0) + (byStatus.CHECKED_IN ?? 0) + (byStatus.NO_SHOW ?? 0);
  const rates = {
    cancelPct: pct(byStatus.CANCELLED ?? 0, inRange.length),
    noShowPct: pct(byStatus.NO_SHOW ?? 0, attendedBase),
    expiredPct: pct(byStatus.EXPIRED ?? 0, inRange.length),
    // The base each percentage is divided by, so the screen can show it under the figure instead of leaving a reader to
    // guess. A percentage whose base is not shown reads as a percentage of whatever number happens to sit next to it.
    bases: { cancel: inRange.length, noShow: attendedBase, expired: inRange.length },
  };

  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, bookings: 0 }));
  for (const r of active) hours[cairoHour(r.at)].bookings++;
  // Peak grid: which weekday/hour actually fills up. Only cells with traffic are sent, so the payload stays small.
  const grid: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const r of active) grid[weekday(cairoDayKey(r.at))][cairoHour(r.at)]++;
  const peakCells: Array<{ weekday: number; hour: number; n: number }> = [];
  for (let w = 0; w < 7; w++) for (let h = 0; h < 24; h++) if (grid[w][h]) peakCells.push({ weekday: w, hour: h, n: grid[w][h] });
  const peakMax = peakCells.reduce((m, c) => Math.max(m, c.n), 0);
  const wdCount = [0, 0, 0, 0, 0, 0, 0];
  const wdDays = [0, 0, 0, 0, 0, 0, 0];
  for (const d of daily) wdDays[weekday(d.date)]++;
  for (const d of daily) wdCount[weekday(d.date)] += d.bookings;
  const weekdays = WD_AR.map((name, i) => ({
    weekday: i,
    name,
    avgBookings: wdDays[i] ? Math.round((wdCount[i] / wdDays[i]) * 10) / 10 : 0,
  }));
  const svc = new Map<string, number>();
  for (const r of active) svc.set(r.service, (svc.get(r.service) ?? 0) + 1);
  const services = [...svc.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, bookings]) => ({ name, bookings, pct: pct(bookings, active.length) }));

  // Trend: last half of the range against the half before it.
  const half = Math.floor(days / 2);
  const recent = sum(daily.slice(days - half).map((d) => d.bookings));
  const before = sum(daily.slice(days - 2 * half, days - half).map((d) => d.bookings));
  const trendPct = before >= 5 ? Math.round(((recent - before) / before) * 100) : null;

  // New vs returning patients (phone is only counted, never returned). Returning = had an active booking earlier in the data we hold.
  const firstSeen = new Map<string, Date>();
  for (const r of [...rows].filter((x) => ACTIVE.has(x.status)).sort((a, b) => a.at.getTime() - b.at.getTime()))
    if (!firstSeen.has(r.phone)) firstSeen.set(r.phone, r.at);
  const patientsInRange = new Set(active.map((r) => r.phone));
  let returning = 0;
  for (const p of patientsInRange) if (cairoDayKey(firstSeen.get(p)!) < start) returning++;

  // Forecast: next 7 days = average of the same weekday over the previous 4 weeks. Simple on purpose, explainable, and never shown as certain.
  const totalActive = active.length;
  const spanDays = days;
  const confidence: 'insufficient' | 'low' | 'medium' =
    totalActive < 10 || spanDays < 14 ? 'insufficient' : totalActive < 40 ? 'low' : 'medium';
  const forecast = Array.from({ length: 7 }, (_, i) => {
    const date = addDaysKey(today, i + 1);
    const hist = [1, 2, 3, 4].map((w) => perDay.get(addDaysKey(date, -7 * w)) ?? 0);
    const expected = Math.round((sum(hist) / 4) * 10) / 10;
    const booked = perDay.get(date) ?? 0;
    return {
      date,
      weekday: WD_AR[weekday(date)],
      alreadyBooked: booked,
      expected: confidence === 'insufficient' ? null : Math.max(expected, booked),
      low: Math.min(...hist),
      high: Math.max(...hist),
    };
  });

  const insights: string[] = [];
  if (confidence === 'insufficient')
    insights.push('البيانات لسه قليلة (أقل من 10 حجوزات أو أقل من أسبوعين). التوقعات والاتجاهات هتبدأ تبان لما الحجوزات تزيد.');
  else {
    const peak = [...hours].sort((a, b) => b.bookings - a.bookings)[0];
    if (peak.bookings > 0) insights.push(`أكتر ساعة زحمة: ${peak.hour}:00 (${peak.bookings} حجز في الفترة).`);
    const bestDay = [...weekdays].sort((a, b) => b.avgBookings - a.avgBookings)[0];
    if (bestDay.avgBookings > 0) insights.push(`أكتر يوم زحمة في الأسبوع: ${bestDay.name} (متوسط ${bestDay.avgBookings} حجز).`);
    const quiet = [...weekdays].filter((w) => w.avgBookings >= 0).sort((a, b) => a.avgBookings - b.avgBookings)[0];
    if (quiet && bestDay.avgBookings > 0 && quiet.weekday !== bestDay.weekday)
      insights.push(`أهدى يوم: ${quiet.name} (متوسط ${quiet.avgBookings}).`);
    if (trendPct !== null)
      insights.push(
        trendPct >= 10
          ? `الحجوزات في زيادة: +${trendPct}% عن الفترة اللي قبلها.`
          : trendPct <= -10
            ? `الحجوزات في نقصان: ${trendPct}% عن الفترة اللي قبلها.`
            : 'الحجوزات ثابتة تقريبا مقارنة بالفترة اللي قبلها.',
      );
    if (rates.noShowPct !== null && rates.noShowPct >= 15)
      insights.push(`نسبة عدم الحضور ${rates.noShowPct}%: ممكن يفيد تفكر في تذكير إضافي للمرضى.`);
    if (rates.cancelPct !== null && rates.cancelPct >= 20) insights.push(`نسبة الإلغاء ${rates.cancelPct}%: عالية نسبيا.`);
    if (confidence === 'low') insights.push('التوقعات مبنية على بيانات قليلة، اعتبرها تقدير تقريبي.');
  }
  return {
    days,
    from: start,
    to: end,
    basis: 'APPOINTMENT_DATE' as const,
    // Appointments after the window's last day are real bookings too; the overview reports the same figure as "upcoming".
    upcoming: rows.filter((r) => ACTIVE.has(r.status) && cairoDayKey(r.at) > end).length,
    totals: {
      bookings: inRange.length,
      activeBookings: totalActive,
      distinctPatients: patientsInRange.size,
      returningPatients: returning,
      newPatients: patientsInRange.size - returning,
      byStatus,
    },
    rates,
    daily,
    weekdays,
    hours: hours.filter((h) => h.bookings > 0 || (h.hour >= 8 && h.hour <= 22)),
    services,
    trendPct,
    peak: { cells: peakCells, max: peakMax, weekdays: WD_AR },
    forecast: { method: 'متوسط نفس اليوم في آخر 4 أسابيع (طريقة بسيطة، مش مضمونة)', confidence, items: forecast },
    insights,
  };
}
