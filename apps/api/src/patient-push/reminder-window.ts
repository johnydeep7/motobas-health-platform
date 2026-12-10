/**
 * When a patient reminder is due.
 *
 * Kept as one pure function so the windows can be read, argued about and tested without a database: the job only asks
 * "given this appointment, this clock and the clinic's hour, which reminder (if any) is due now?".
 *
 * Two reminders, both free and both from the browser's own push service:
 *   - EVENING, the day before: anywhere from six to twenty hours ahead, so an appointment tomorrow morning is reminded
 *     tonight and one tomorrow evening is reminded earlier the same day;
 *   - HOUR, the last stretch: from ninety minutes before down to fifteen minutes before.
 * Outside 07:00–22:00 Cairo nothing is sent. The free server sleeps, so a pass can wake up in the middle of the night;
 * a reminder at 03:00 is worse than a late one, and the morning pass still catches the appointment.
 */
export type ReminderKind = 'EVENING' | 'HOUR';

/** Hours before the appointment. */
export const EVENING_WINDOW = { from: 6, to: 20 } as const;
export const HOUR_WINDOW = { from: 0.25, to: 1.5 } as const;
/** The quiet hours, in the clinic's time zone. */
export const AWAKE_FROM = 7;
export const AWAKE_TO = 22;

export function reminderKindFor(start: Date, now: Date, hourInCairo: number): ReminderKind | null {
  const hoursAhead = (start.getTime() - now.getTime()) / 3_600_000;
  if (!Number.isFinite(hoursAhead) || hoursAhead <= 0) return null;
  // The last stretch wins when both windows apply: "بعد ساعة" is the more useful thing to read.
  if (hoursAhead >= HOUR_WINDOW.from && hoursAhead <= HOUR_WINDOW.to) return 'HOUR';
  const awake = hourInCairo >= AWAKE_FROM && hourInCairo < AWAKE_TO;
  if (awake && hoursAhead >= EVENING_WINDOW.from && hoursAhead <= EVENING_WINDOW.to) return 'EVENING';
  return null;
}

/** The hour of the day in Cairo (0–23), which is the clock every clinic in Mutubas runs on. */
export function cairoHour(now: Date): number {
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' }).format(now);
  return Number(hour);
}
