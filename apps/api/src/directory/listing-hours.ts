import { BadRequestException } from '@nestjs/common';

/**
 * Opening hours of a directory place. One stored row is either one open window ("09:00" to "14:00") or one closed day.
 * A weekday with no row is a day nobody published hours for, so the pages can say "مش معروف" instead of "مقفول".
 */
export type HoursRow = { weekday: number; isClosed: boolean; opensAt: string | null; closesAt: string | null; endsNextDay: boolean };
/**
 * The three answers a day can give, said out loud so no caller has to infer one from an empty list.
 * UNKNOWN is a day nobody published hours for: it is not open, and it is not closed either.
 */
export type DayState = 'OPEN' | 'CLOSED' | 'UNKNOWN';
export type DayWindow = { opensAt: string; closesAt: string; endsNextDay: boolean };
export type DayHours = { weekday: number; closed: boolean; state: DayState; windows: DayWindow[] };
/** checkedAt is the day someone last read these hours at their published source, so the page can say how fresh they are. */
export type PublicHours = { note: string | null; checkedAt: string | null; days: DayHours[] } | null;

/** Weekday 0 is Sunday, the same numbering the branch hours and the reports use. */
const CLOCK = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const MAX_WINDOWS_PER_DAY = 3;

/** "9:00" and "09:00" both become "09:00"; anything else is refused so no invented time is ever stored. */
export function normalizeClock(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = CLOCK.exec(value.trim());
  if (!m) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

/** Seven days in order, with only what we actually hold: a closed day, open windows, or nothing at all. */
export function toPublicHours(rows: HoursRow[], note: string | null | undefined, checkedAt?: Date | null): PublicHours {
  const noteText = (note ?? '').trim();
  if (!rows.length && !noteText) return null;
  const days: DayHours[] = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    closed: false,
    state: 'UNKNOWN' as DayState,
    windows: [],
  }));
  for (const row of rows) {
    if (!Number.isInteger(row.weekday) || row.weekday < 0 || row.weekday > 6) continue;
    const day = days[row.weekday];
    if (row.isClosed) {
      day.closed = true;
      continue;
    }
    if (row.opensAt && row.closesAt) day.windows.push({ opensAt: row.opensAt, closesAt: row.closesAt, endsNextDay: row.endsNextDay });
  }
  for (const day of days) {
    day.windows.sort((a, b) => a.opensAt.localeCompare(b.opensAt));
    // A day is only open when it carries a window. «Not closed, no times» is a day nobody published, never an all-day opening.
    day.state = day.closed ? 'CLOSED' : day.windows.length ? 'OPEN' : 'UNKNOWN';
  }
  return { note: noteText || null, checkedAt: checkedAt ? checkedAt.toISOString().slice(0, 10) : null, days };
}

/**
 * The one rule every caller must use before turning a day into times: a day yields bookable windows only when it is
 * explicitly open and holds at least one window. An unknown day yields none, so no slot generator can read
 * «closed:false, no windows» as «open all day» and offer a midnight appointment. Callers say «مش معروف» instead.
 */
export function dayState(day: DayHours): DayState {
  return day.state ?? (day.closed ? 'CLOSED' : day.windows.length ? 'OPEN' : 'UNKNOWN');
}

export function bookableWindows(day: DayHours | null | undefined): DayWindow[] {
  if (!day || dayState(day) !== 'OPEN') return [];
  return day.windows.filter((w) => Boolean(w.opensAt) && Boolean(w.closesAt));
}

export type HoursInput = {
  note?: string | null;
  days?: Array<{ weekday: number; closed: boolean; windows?: Array<{ opensAt: string; closesAt: string; endsNextDay?: boolean }> }>;
};

/**
 * Turns what the admin editor sent into rows ready to store. Every rule that keeps a page honest is enforced here,
 * so a closed day never carries a time and a closing time never comes before its opening time.
 */
export function normalizeHoursInput(input: HoursInput): { note: string | null; rows: HoursRow[] } {
  const rows: HoursRow[] = [];
  const seen = new Set<number>();
  for (const day of input.days ?? []) {
    if (!Number.isInteger(day.weekday) || day.weekday < 0 || day.weekday > 6) {
      throw new BadRequestException({
        code: 'DIRECTORY_WEEKDAY_MUST_BE_0_SUNDAY_TO',
        message: 'weekday must be 0 (Sunday) to 6 (Saturday)',
      });
    }
    if (seen.has(day.weekday))
      throw new BadRequestException({
        code: 'DIRECTORY_WEEKDAY_X_WAS_SENT_TWICE',
        message: `weekday ${day.weekday} was sent twice`,
        weekday: day.weekday,
      });
    seen.add(day.weekday);
    const windows = day.windows ?? [];
    if (day.closed) {
      if (windows.length)
        throw new BadRequestException({
          code: 'DIRECTORY_A_CLOSED_DAY_CANNOT_CARRY_OPENING',
          message: 'a closed day cannot carry opening times',
        });
      rows.push({ weekday: day.weekday, isClosed: true, opensAt: null, closesAt: null, endsNextDay: false });
      continue;
    }
    if (windows.length > MAX_WINDOWS_PER_DAY)
      throw new BadRequestException({
        code: 'DIRECTORY_AT_MOST_X_OPENING_PERIODS_A',
        message: `at most ${MAX_WINDOWS_PER_DAY} opening periods a day`,
        MAX_WINDOWS_PER_DAY: MAX_WINDOWS_PER_DAY,
      });
    const starts = new Set<string>();
    let overnight = 0;
    for (const window of windows) {
      // A closing time written with a trailing +1 (08:00-01:00+1) says plainly that the window ends the next day.
      const rawClose = String(window.closesAt ?? '').trim();
      const endsNextDay = window.endsNextDay === true || /\+1$/.test(rawClose);
      const opensAt = normalizeClock(window.opensAt);
      const closesAt = normalizeClock(rawClose.replace(/\+1$/, ''));
      if (!opensAt || !closesAt)
        throw new BadRequestException({ code: 'DIRECTORY_TIMES_MUST_BE_WRITTEN_AS_HH', message: 'times must be written as HH:MM' });
      if (closesAt === opensAt)
        throw new BadRequestException({
          code: 'DIRECTORY_OPENING_AND_CLOSING_TIME_CANNOT_BE',
          message: 'opening and closing time cannot be the same',
        });
      if (!endsNextDay && closesAt < opensAt) {
        throw new BadRequestException({
          code: 'DIRECTORY_CLOSING_TIME_MUST_BE_AFTER_OPENING',
          message: 'closing time must be after opening time; a period that ends after midnight must say so',
        });
      }
      if (endsNextDay) {
        if (closesAt > opensAt)
          throw new BadRequestException({
            code: 'DIRECTORY_A_PERIOD_THAT_ENDS_THE_NEXT',
            message: 'a period that ends the next day must close before it opens',
          });
        overnight += 1;
        if (overnight > 1)
          throw new BadRequestException({
            code: 'DIRECTORY_ONLY_ONE_PERIOD_A_DAY_CAN',
            message: 'only one period a day can run past midnight',
          });
        if (windows.length > 1)
          throw new BadRequestException({
            code: 'DIRECTORY_A_PERIOD_THAT_RUNS_PAST_MIDNIGHT',
            message: 'a period that runs past midnight must be the only one that day',
          });
      }
      if (starts.has(opensAt))
        throw new BadRequestException({
          code: 'DIRECTORY_TWO_OPENING_PERIODS_START_AT_THE',
          message: 'two opening periods start at the same time',
        });
      starts.add(opensAt);
      rows.push({ weekday: day.weekday, isClosed: false, opensAt, closesAt, endsNextDay });
    }
  }
  const note = (input.note ?? '').trim().slice(0, 300) || null;
  return { note, rows };
}
