import type { Prisma } from '../generated/prisma/client';

/**
 * «الاحتفاظ بالبيانات»: how long a booking, and the visit filed against it, stay.
 *
 * The published privacy policy (§11) promises the patient, in their own words: «بيانات الحجز: ٢٤ شهر من تاريخ الميعاد،
 * وبعدها بتتمسح» and «نماذج الزيارات والمرفقات ... بتتمسح مع الحجز بعد ٢٤ شهر». This file is that promise in code: one
 * period, one way to work out the instant it ends, and one predicate that says which bookings are past it. Nothing else
 * in the platform decides the period: a second copy of "24" in a service or a query is how the promise drifts away from
 * the page the patient read.
 *
 * Three rules sit beside the period:
 *   1. **Money outlives the booking.** A booking with a payment row, a dental case or a physiotherapy plan is never
 *      deleted here. An accountant's year is not a privacy question, and a case that still carries a price and a cost
 *      is a clinic's book of work, not a patient's appointment.
 *   2. **The boundary is a calendar month, not a number of days.** 24 months before now, in UTC, clamped to the last
 *      day of a shorter month, so 29 February can never roll the cutoff into March and delete a month too much.
 *   3. **The appointment decides the age.** The confirmed time, else the time the patient asked for, else the moment
 *      the request was made, so a booking nobody confirmed still ages from the day it was made.
 */

/** The period the published policy states, in months. Changing it here without changing the policy text is a bug. */
export const RETENTION_MONTHS = 24;

/** The same instant `months` calendar months earlier, in UTC, clamped to the last day of a shorter target month. */
export function monthsBefore(now: Date, months: number): Date {
  const target = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth() - months,
      1,
      now.getUTCHours(),
      now.getUTCMinutes(),
      now.getUTCSeconds(),
      now.getUTCMilliseconds(),
    ),
  );
  const daysInTarget = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(now.getUTCDate(), daysInTarget));
  return target;
}

/** The instant a booking has to be older than to be past the period. */
export function retentionCutoff(now: Date = new Date()): Date {
  return monthsBefore(now, RETENTION_MONTHS);
}

/** The instant the booking is for: the confirmed time, else the requested one, else the moment it was made. */
export function appointmentOf(booking: { confirmedStartAt: Date | null; preferredStartAt: Date | null; createdAt: Date }): Date {
  return booking.confirmedStartAt ?? booking.preferredStartAt ?? booking.createdAt;
}

/** The booking itself is past the period, whatever money it carries. */
export function olderThanCutoff(cutoff: Date): Prisma.BookingWhereInput {
  return {
    OR: [
      { confirmedStartAt: { lt: cutoff } },
      { confirmedStartAt: null, preferredStartAt: { lt: cutoff } },
      { confirmedStartAt: null, preferredStartAt: null, createdAt: { lt: cutoff } },
    ],
  };
}

/**
 * The bookings this job may count and delete: past the period, with no payment of any status against them, and not
 * named by a dental case or a physiotherapy plan.
 *
 * `blockedIds` is the money side of the rule: those two tables carry a booking id with no foreign key, so the database
 * cannot enforce the exclusion and the caller passes the list it read.
 */
export function pastRetention(input: { cutoff: Date; blockedIds?: string[] }): Prisma.BookingWhereInput {
  const and: Prisma.BookingWhereInput[] = [olderThanCutoff(input.cutoff), { payments: { none: {} } }];
  if (input.blockedIds && input.blockedIds.length > 0) and.push({ id: { notIn: input.blockedIds } });
  return { AND: and };
}

/** «مفيش حذف» is a state, not a missing value: only the exact string `true` opens the door. */
export function retentionDeletionEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.RETENTION_DELETE_ENABLED === 'true';
}
