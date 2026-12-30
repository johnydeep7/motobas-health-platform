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

/**
 * «رسائل التواصل والشراكة وطلبات الاستلام: ١٢ شهر من آخر رد عليها، وبعدها بتتمسح» — the second promise §11 makes, and
 * the second period this job keeps.
 *
 * The clock starts at the reply, not at the message: the sentence says «آخر رد عليها», so a message nobody has replied
 * to yet has no instant to count from and is never deleted by this rule. That gap is counted and reported instead of
 * being filled with a guess — see `RetentionMessagesService`, which reports how many such rows exist.
 */
export const RETENTION_MESSAGE_MONTHS = 12;

/**
 * «حساب العيادة أو الموظف: طول ما الحساب شغال، وبيتشال بعد ٩٠ يوم من إيقافه» — the third promise.
 *
 * Days, not calendar months: the policy says ٩٠ يوم, and a day here is 24 hours in UTC, so the boundary is one instant
 * rather than a month whose length depends on where it falls.
 */
export const RETENTION_ACCOUNT_DAYS = 90;

/** The same instant `days` days earlier, in UTC. */
export function daysBefore(now: Date, days: number): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

/** The instant a message has to be older than (counted from its last reply) to be past the period. */
export function messagesCutoff(now: Date = new Date()): Date {
  return monthsBefore(now, RETENTION_MESSAGE_MONTHS);
}

/** The instant a revoked account has to be older than (counted from its last revocation) to be past the period. */
export function accountsCutoff(now: Date = new Date()): Date {
  return daysBefore(now, RETENTION_ACCOUNT_DAYS);
}

/**
 * Contact and partner messages whose last reply is strictly older than the cutoff.
 *
 * `answeredAt` is the reply the policy counts from: the panel sets it when he marks a message ANSWERED, and answering a
 * second time moves it, which is exactly «آخر رد». A row with no reply is not matched at all.
 */
export function repliedMessagesPastRetention(cutoff: Date): Prisma.InboundMessageWhereInput {
  return { answeredAt: { lt: cutoff } };
}

/**
 * «طلبات الاستلام» whose decision is strictly older than the cutoff. The decision (approved or rejected) is the reply
 * the person got, and `decidedAt` is when it happened. A request still waiting for a decision is not matched.
 */
export function decidedClaimsPastRetention(cutoff: Date): Prisma.DirectoryClaimWhereInput {
  return { decidedAt: { lt: cutoff } };
}

/**
 * Every account whose access ended before the cutoff: at least one membership, and every one of them revoked before
 * the cutoff. The newest revocation is the one that matters — an account that lost its last clinic ninety-one days ago
 * but was still working at another one ten days ago is not an account that has been idle for the period.
 */
export function revokedAccountsPastRetention(cutoff: Date): Prisma.UserWhereInput {
  return { memberships: { some: {}, every: { status: 'REVOKED', revokedAt: { lt: cutoff } } } };
}

/**
 * The accounts this job may delete: the ones above, that are not also a clinic's owner account, and that are not also a
 * patient's own account.
 *
 *   - **An owner account is a clinic's account.** §11's clinic sentence is the one this build does not act on: the
 *     platform has no instant at which a facility was deactivated, and removing a facility would take its bookings,
 *     visit notes and attachments with it, which §11 keeps for 24 months and a clinic may have to keep by law. So an
 *     owner's account is counted and left alone (see `RetentionAccountsService`).
 *   - **A patient account is the patient's file.** Deleting the staff login would cascade the patient account with it,
 *     and the file and the visits are not this rule's to remove: the policy keeps the file «لحد ما تمسحه إنت».
 */
export function accountsPastRetention(cutoff: Date): Prisma.UserWhereInput {
  return {
    ...revokedAccountsPastRetention(cutoff),
    patientAccount: { is: null },
    NOT: { memberships: { some: { role: 'OWNER' } } },
  };
}
