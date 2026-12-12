/**
 * The clock every clinic in Mutubas runs on.
 *
 * The server runs in UTC on Render, and Cairo has changed its DST rule inside living memory (2023), so
 * "today" and "this hour" are always asked of Intl with an explicit zone rather than derived from the
 * process clock. Three services had their own cairoToday and two their own cairoHour before this file.
 */
export const CAIRO_TZ = 'Africa/Cairo';

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: CAIRO_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: CAIRO_TZ, hour: '2-digit', hourCycle: 'h23' });

/** The calendar day in Cairo as YYYY-MM-DD. */
export const cairoDayKey = (now: Date = new Date()): string => dayFmt.format(now);

/** The hour of the day in Cairo, 0 to 23. */
export const cairoHour = (now: Date): number => Number(hourFmt.format(now));

/** A weekday from a calendar key or a moment, 0 = Sunday. Noon UTC keeps the key stable in any offset. */
export const cairoWeekday = (value: Date | string): number =>
  new Date(`${typeof value === 'string' ? value : cairoDayKey(value)}T12:00:00Z`).getUTCDay();

/** Move a YYYY-MM-DD key by n days. */
export const addDaysToKey = (key: string, n: number): string => {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
