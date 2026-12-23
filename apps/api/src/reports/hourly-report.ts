/**
 * The hourly report: one grouping over the bookings that already exist, by the hour of the Cairo day they sit in.
 *
 * Nothing here is projected, averaged or filled in. A booking counts in the hour it is booked for, an empty hour stays
 * empty, and the answer says which window it covered so a reader never mistakes a quiet week for a quiet hour. The
 * window is capped, because a report is not a reason to read a whole year of rows.
 */
import { ACTIVE, WD_AR, cairoDayKey, cairoHour } from '../booking/booking-analytics';

/** The longest window a report may cover, and the most rows one report may read. */
export const HOURLY_MAX_DAYS = 31;
export const HOURLY_ROW_LIMIT = 20000;
/** A report nobody dated is the last week, which is what a manager checks on a Monday morning. */
export const HOURLY_DEFAULT_DAYS = 7;

export type HourlyRow = { status: string; at: Date };
export type HourlyWindow = { from: string; to: string };
/** Every booking that sits in the hour, and how many of them still hold their time. */
export type HourlyPoint = { hour: number; bookings: number; active: number };

export type HourlyReport = {
  from: string;
  to: string;
  days: number;
  clamped: boolean;
  totals: { bookings: number; active: number };
  byHour: HourlyPoint[];
  byWeekday: Array<{ weekday: number; nameAr: string; bookings: number }>;
  cells: Array<{ weekday: number; hour: number; n: number }>;
  peak: { weekday: number; hour: number; n: number } | null;
  max: number;
  truncated: boolean;
};

const dayMs = 86400_000;
const isKey = (value?: string) => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));
const keyShift = (key: string, n: number) => new Date(Date.parse(`${key}T12:00:00Z`) + n * dayMs).toISOString().slice(0, 10);
const span = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / dayMs) + 1;
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

/**
 * The window the report really covers: the days it was asked for, or the last week, and never more than a month. A
 * request for longer is trimmed to the most recent month and says so, instead of reading more than it should.
 */
export function clampWindow(rangeIn: { from?: string; to?: string }, now = new Date()): HourlyWindow & { clamped: boolean } {
  const today = cairoDayKey(now);
  const asked =
    isKey(rangeIn.from) && isKey(rangeIn.to)
      ? { from: rangeIn.from! <= rangeIn.to! ? rangeIn.from! : rangeIn.to!, to: rangeIn.from! <= rangeIn.to! ? rangeIn.to! : rangeIn.from! }
      : { from: keyShift(today, -(HOURLY_DEFAULT_DAYS - 1)), to: today };
  // A window that ends in the future would count nothing for those days and read as a drop: end it today.
  const to = asked.to > today ? today : asked.to;
  const from = span(asked.from, to) > HOURLY_MAX_DAYS ? keyShift(to, -(HOURLY_MAX_DAYS - 1)) : asked.from;
  return { from, to, clamped: from !== asked.from || to !== asked.to };
}

/** The grouping itself. Every hour is listed, so a quiet hour is visible as a zero rather than missing. */
export function buildHourlyReport(rows: HourlyRow[], window: HourlyWindow, truncated: boolean): HourlyReport {
  const inRange = rows.filter((r) => {
    const key = cairoDayKey(r.at);
    return key >= window.from && key <= window.to;
  });
  const active = inRange.filter((r) => ACTIVE.has(r.status));
  const grid: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const row of active) grid[new Date(`${cairoDayKey(row.at)}T12:00:00Z`).getUTCDay()][cairoHour(row.at)] += 1;
  const allByHour = Array(24).fill(0);
  for (const row of inRange) allByHour[cairoHour(row.at)] += 1;
  // Both numbers per hour: every booking that sits in it, and the ones that still hold their time. A cancelled booking
  // is still a booking someone made, so the column adds up to the total instead of leaving it unexplained.
  const byHour: HourlyPoint[] = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    bookings: allByHour[hour],
    active: grid.reduce((n, day) => n + day[hour], 0),
  }));
  const cells: HourlyReport['cells'] = [];
  for (let weekday = 0; weekday < 7; weekday++) {
    for (let hour = 0; hour < 24; hour++) if (grid[weekday][hour]) cells.push({ weekday, hour, n: grid[weekday][hour] });
  }
  const peak = cells.reduce<HourlyReport['peak']>((best, cell) => (best && best.n >= cell.n ? best : cell), null);
  return {
    from: window.from,
    to: window.to,
    days: span(window.from, window.to),
    clamped: false,
    totals: { bookings: inRange.length, active: active.length },
    byHour,
    byWeekday: WD_AR.map((nameAr, weekday) => ({ weekday, nameAr, bookings: grid[weekday].reduce((a, b) => a + b, 0) })),
    cells,
    peak,
    max: peak?.n ?? 0,
    truncated,
  };
}
