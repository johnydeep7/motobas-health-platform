/**
 * The clock every clinic runs on. Servers render in UTC and phones sit in whatever zone the visitor is in, so
 * "today" and "which weekday is it" are always asked of Intl with the zone spelled out. Cairo has changed its
 * DST rule inside living memory (2023), which is exactly why this is never derived from the device clock.
 *
 * Both apps read this one file, the same way they read specialty.ts.
 */
export const CAIRO_TZ = 'Africa/Cairo';

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: CAIRO_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: CAIRO_TZ, hour: '2-digit', hourCycle: 'h23' });

/** The calendar day in Cairo as YYYY-MM-DD. */
export const cairoDayKey = (now: Date = new Date()): string => dayFmt.format(now);

/** The hour of the day in Cairo, 0 to 23. The hourly reports and the reminder window read it. */
export const cairoHour = (now: Date): number => Number(hourFmt.format(now));

/**
 * Cairo's weekday, 0 = Sunday, so "open today" follows the clinic's day rather than the visitor's device.
 *
 * A YYYY-MM-DD key is read as that calendar day (noon UTC keeps it stable whatever the offset does); a moment is
 * read in Cairo. The server counts reports by day key, the screens ask about now.
 */
export function cairoWeekday(value: Date | string = new Date()): number {
  if (typeof value === 'string') return new Date(`${value}T12:00:00Z`).getUTCDay();
  const short = new Intl.DateTimeFormat('en-US', { timeZone: CAIRO_TZ, weekday: 'short' }).format(value);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(short);
}

/** Move a YYYY-MM-DD key by n days. Noon UTC keeps the key stable whatever the offset does. */
export function addDaysToKey(key: string, n: number): string {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "اليوم" / "بكرة" / "إمبارح", or the weekday and day number for a date further out. */
export function relativeDayLabel(key: string, offset: number): string {
  if (offset === 0) return 'اليوم';
  if (offset === 1) return 'بكرة';
  if (offset === -1) return 'إمبارح';
  return new Date(`${key}T12:00:00+02:00`).toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric' });
}
