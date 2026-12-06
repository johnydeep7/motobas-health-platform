/** Shared helpers for directory places, so the list, the suggestions and the place page all word things the same way. */

export const KIND_AR: Record<string, string> = {
  DOCTOR: 'طبيب', CLINIC: 'عيادة', PHARMACY: 'صيدلية', LAB: 'معمل تحاليل',
  RADIOLOGY: 'مركز أشعة', HOSPITAL: 'مستشفى', FAMILY_HEALTH_UNIT: 'وحدة صحية', OPTICS: 'نظارات وبصريات', MEDICAL_SUPPLIES: 'مستلزمات طبية',
};

/** Local Egyptian numbers (01xxxxxxxxx) become +201xxxxxxxxx for the dialer; the number shown stays the stored one. */
export const telHref = (phone: string) => { const d = phone.replace(/[^\d+]/g, ''); return 'tel:' + (d.startsWith('0') ? '+20' + d.slice(1) : d); };
/** Mobile lines (010/011/012/015) can be reached on WhatsApp; landlines cannot. */
export const isMobile = (phone: string) => /^01[0125]\d{8}$/.test(phone.replace(/\D/g, ''));
export const waHref = (phone: string) => 'https://wa.me/20' + phone.replace(/\D/g, '').slice(1);
export const mapsHref = (name: string, address: string, village: string) =>
  'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${name} ${address} ${village} مطوبس`);
/** The same public page the web shows for a place, so a shared link opens something real. */
export const placeWebUrl = (id: string) => `https://motobas-web.onrender.com/directory/place?id=${encodeURIComponent(id)}`;

export const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/** "14:30" -> "2:30 م", the same reading the web place page uses. */
export function formatClock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h < 12 ? 'ص' : 'م';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** Weekday index in Cairo (0 = Sunday), so "today" follows the place's own day, not the phone's setting. */
export const cairoWeekday = () => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', weekday: 'short' }).format(new Date()));

type DayHours = { weekday: number; closed: boolean; windows: Array<{ opensAt: string; closesAt: string; endsNextDay?: boolean }> };
type Hours = { note: string | null; checkedAt: string | null; days: DayHours[] } | null | undefined;

/** A period that closes after midnight (a pharmacy open 08:00-01:00) is said out loud, so nobody reads it as a typo. */
export const windowLabel = (w: { opensAt: string; closesAt: string; endsNextDay?: boolean }) =>
  `${formatClock(w.opensAt)} إلى ${formatClock(w.closesAt)}${w.endsNextDay ? ' (بعد نص الليل)' : ''}`;

/** "2026-12-06" -> "6 ديسمبر 2026", the day the hours were last read at their source. */
export const readDate = (iso: string) => new Date(`${iso}T12:00:00+02:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });

/** What one weekday says: the published periods, "مقفول", or "مش معروف" when nobody published that day. */
export function dayHoursText(hours: Hours, weekday: number): string {
  const day = hours?.days.find((d) => d.weekday === weekday);
  if (!day) return 'مش معروف';
  if (day.closed) return 'مقفول';
  if (!day.windows.length) return 'مش معروف';
  return day.windows.map(windowLabel).join('، ');
}
