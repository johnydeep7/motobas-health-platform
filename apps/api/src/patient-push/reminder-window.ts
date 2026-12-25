/**
 * When a patient reminder is due.
 *
 * Kept as one pure function so the windows can be read, argued about and tested without a database: the job only asks
 * "given this appointment, this clock and the clinic's clock, which reminder (if any) is due now, and if none, why?".
 *
 * The free Render instance is NOT awake around the clock. The keep-alive monitors are set to Up at 09:05 Cairo and
 * Paused at 20:00 Cairo, because the free plan's 750 instance-hours a month have to cover two services. Every window
 * below is therefore placed inside that warm stretch:
 *
 *   - EVENING, the day before: sent only between 17:00 and 19:30 Cairo, half an hour before the monitors pause, for
 *     appointments two to twenty hours ahead. A morning appointment is reminded the evening before, while there is
 *     certainly a live instance to send from.
 *   - HOUR, the last stretch: fifteen to ninety minutes before the appointment, but only once the instance is inside
 *     the warm window (09:05 onward). For a morning appointment whose hour-before falls in the sleep window, the first
 *     pass after the instance wakes sends it, as long as MIN_LEAD_MINUTES are still left.
 *
 * A reminder that has become too close to be useful (inside MIN_LEAD_MINUTES, or already started) is never sent: the
 * caller records a skip with its reason and logs it, so a reminder missed to the sleep window is visible, not silent.
 */
export type ReminderKind = 'EVENING' | 'HOUR' | 'QUEUE_SOON';

/** The keep-alive warm window, in Cairo minutes from midnight: monitors Up at 09:05, Paused at 20:00. */
export const WARM_FROM_MINUTE = 9 * 60 + 5;
export const WARM_TO_MINUTE = 20 * 60;
/** The evening reminder only goes out in the last stretch of the warm window. */
export const EVENING_FROM_MINUTE = 17 * 60;
export const EVENING_TO_MINUTE = 19 * 60 + 30;
/** How far ahead the evening reminder looks, in hours. */
export const EVENING_LEAD_HOURS = { from: 2, to: 20 } as const;
/** How far ahead the hour reminder looks, in hours. */
export const HOUR_WINDOW = { from: 0.25, to: 1.5 } as const;
/** Below this a reminder is stale: it would tell the patient about an appointment they are already leaving for. */
export const MIN_LEAD_MINUTES = 30;

export type SkipReason = 'not-due' | 'quiet-hours' | 'too-close';
export interface ReminderDecision {
  kind: ReminderKind | null;
  reason: 'window' | SkipReason;
}

/**
 * The four clock bounds and the lead, as one object: what the owner set in «قواعد المنصة», or the values this file
 * shipped with when he has not touched them. Passing them in keeps this function pure and testable while the numbers
 * stop being a deploy.
 */
export interface ReminderWindow {
  fromMinute: number;
  toMinute: number;
  eveningFromMinute: number;
  eveningToMinute: number;
  minLeadMinutes: number;
}

export const DEFAULT_REMINDER_WINDOW: ReminderWindow = {
  fromMinute: WARM_FROM_MINUTE,
  toMinute: WARM_TO_MINUTE,
  eveningFromMinute: EVENING_FROM_MINUTE,
  eveningToMinute: EVENING_TO_MINUTE,
  minLeadMinutes: MIN_LEAD_MINUTES,
};

export function reminderDecision(
  start: Date,
  now: Date,
  cairoMinute: number,
  window: ReminderWindow = DEFAULT_REMINDER_WINDOW,
): ReminderDecision {
  const leadMinutes = (start.getTime() - now.getTime()) / 60_000;
  if (!Number.isFinite(leadMinutes) || leadMinutes <= 0) return { kind: null, reason: 'not-due' };
  if (leadMinutes < window.minLeadMinutes) return { kind: null, reason: 'too-close' };

  const warm = cairoMinute >= window.fromMinute && cairoMinute < window.toMinute;
  const hoursAhead = leadMinutes / 60;
  // The last stretch wins when both apply: "بعد ساعة" is the more useful thing to read.
  if (warm && hoursAhead >= HOUR_WINDOW.from && hoursAhead <= HOUR_WINDOW.to) return { kind: 'HOUR', reason: 'window' };
  const eveningSlot = cairoMinute >= window.eveningFromMinute && cairoMinute < window.eveningToMinute;
  if (eveningSlot && hoursAhead >= EVENING_LEAD_HOURS.from && hoursAhead <= EVENING_LEAD_HOURS.to)
    return { kind: 'EVENING', reason: 'window' };
  return { kind: null, reason: warm || eveningSlot ? 'not-due' : 'quiet-hours' };
}

/** Minutes since midnight in Cairo (0–1439), the clock every clinic in Mutubas runs on. */
export function cairoMinuteOfDay(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return hour * 60 + minute;
}

/** The hour of the day in Cairo (0–23), from the one Cairo clock in packages/contracts/src/cairo.ts. */
export { cairoHour } from '@motobas/contracts';

/**
 * Which turns are close enough to be told «فاضل ٣ على دورك»: the first `limit` of each branch's remaining list, in the
 * order the clinic will see them. Kept here, away from the job, so the rule can be read and tested on its own.
 */
export function queueSoonTargets<T extends { branchId: string }>(rows: T[], limit = 3): T[] {
  const seen = new Map<string, number>();
  const out: T[] = [];
  for (const row of rows) {
    const count = seen.get(row.branchId) ?? 0;
    if (count < limit) out.push(row);
    seen.set(row.branchId, count + 1);
  }
  return out;
}
