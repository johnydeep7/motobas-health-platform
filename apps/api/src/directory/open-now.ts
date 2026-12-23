import { bookableWindows, dayState, type DayHours } from './listing-hours';

/**
 * «مفتوح دلوقتي» worked out from the hours a place already published, in Cairo's own clock.
 *
 * Three answers, and the difference matters to a patient deciding whether to go now: OPEN, CLOSED, and UNKNOWN
 * when nobody published hours for today. A weekday with no row is never read as "closed", because that would turn
 * missing information into a wrong answer. A window that runs past midnight (a pharmacy open 08:00 to 01:00) keeps
 * the place open in the early hours of the next day, which is the case patients actually ask about.
 */
export type OpenState = 'OPEN' | 'CLOSED' | 'UNKNOWN';

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Cairo's wall clock for an instant: weekday (0 = Sunday) and minutes since midnight, DST included. */
export function cairoClock(now: Date = new Date()): { weekday: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  // 24-hour formatting renders midnight as 24 in some ICU builds; both mean the same minute of the day.
  const hour = Number(pick('hour')) % 24;
  return { weekday: WEEKDAY_INDEX[pick('weekday')] ?? 0, minutes: hour * 60 + Number(pick('minute')) };
}

/** Cairo's calendar date for an instant, as yyyy-mm-dd. Reading the date off toISOString() labels Cairo's midnight
 *  as the previous day, which is how a response ends up telling a reader that today is yesterday. */
export function cairoDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

/** The wall clock of one instant read as if it were UTC, so it can be compared with Date.UTC(). */
function wallClockAsUtcMs(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return Date.UTC(pick('year'), pick('month') - 1, pick('day'), pick('hour') % 24, pick('minute'), pick('second'));
}

/**
 * The instant Cairo's own day started, as a real UTC Date. Egypt switches to and from summer time, so the offset is
 * measured at the moment asked for and then checked once against the day's own midnight.
 */
export function cairoDayStart(now: Date = new Date()): Date {
  const wall = wallClockAsUtcMs(now);
  const offset = wall - Math.floor(now.getTime() / 1000) * 1000;
  const wallDayStart = Math.floor(wall / 86_400_000) * 86_400_000;
  let start = new Date(wallDayStart - offset);
  // One correction covers a day whose offset differs from the current one (the clock changed at 00:00).
  const readBack = Math.floor(wallClockAsUtcMs(start) / 86_400_000) * 86_400_000;
  if (readBack !== wallDayStart) start = new Date(start.getTime() + (wallDayStart - readBack));
  return start;
}

const toMinutes = (clock: string): number => {
  const [h, m] = clock.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 0;
};

/**
 * The state of one place at one instant. Null when the place has no published hours at all, so a caller can
 * show nothing rather than «مقفول».
 */
export function openStateNow(days: DayHours[] | null | undefined, now: Date = new Date()): OpenState | null {
  if (!days || !days.length) return null;
  const { weekday, minutes } = cairoClock(now);
  const yesterday = days.find((d) => d.weekday === (weekday + 6) % 7);
  // A window that started yesterday and ends after midnight is still open this morning.
  if (bookableWindows(yesterday).some((w) => w.endsNextDay && minutes < toMinutes(w.closesAt))) return 'OPEN';
  const today = days.find((d) => d.weekday === weekday);
  // «Not closed, no windows» is a day nobody published: unknown, never open around the clock.
  if (!today || dayState(today) === 'UNKNOWN') return 'UNKNOWN';
  if (dayState(today) === 'CLOSED') return 'CLOSED';
  return bookableWindows(today).some((w) => minutes >= toMinutes(w.opensAt) && minutes < toMinutes(w.closesAt)) ? 'OPEN' : 'CLOSED';
}
