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

/**
 * The delete pass runs unless somebody says otherwise.
 *
 * The published policy promises the patient that a booking and its visit are deleted after the period, so a switch that
 * has to be found and set before the promise is kept is a promise waiting on a deploy nobody remembers. The variable
 * now only closes the door: the exact string `false` (any case, trimmed) turns deletion off, and everything else —
 * unset, empty, anything else — leaves the job doing what the page says it does.
 */
export function retentionDeletionEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.RETENTION_DELETE_ENABLED ?? '').trim().toLowerCase() !== 'false';
}

/**
 * «رسائل التواصل والشراكة وطلبات الاستلام: ١٢ شهر من آخر رد عليها، وبعدها بتتمسح» — the second promise §11 makes, and
 * the second period this job keeps.
 *
 * The clock starts at the reply when there is one — «آخر رد» — and at the moment the message arrived when there is not.
 * A message nobody answered is not kept for ever: the sentence is a ceiling on how long the platform holds a message,
 * and holding one indefinitely would be the worse reading of a promise about retention. A second reply moves the
 * clock, because the sentence says «آخر» رد.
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

/** The instant a message has to be older than (counted from its last reply, or from its arrival) to be past the period. */
export function messagesCutoff(now: Date = new Date()): Date {
  return monthsBefore(now, RETENTION_MESSAGE_MONTHS);
}

/** The instant a closed account has to be older than (counted from the moment its access ended) to be past the period. */
export function accountsCutoff(now: Date = new Date()): Date {
  return daysBefore(now, RETENTION_ACCOUNT_DAYS);
}

/**
 * Contact and partner messages past the period.
 *
 * Two ways in, one period: a message that was answered is aged from `answered_at` (the panel sets it when he marks a
 * message ANSWERED, and answering again moves it, which is exactly «آخر رد»), and a message nobody answered is aged
 * from `created_at`, the moment it arrived.
 */
export function messagesPastRetention(cutoff: Date): Prisma.InboundMessageWhereInput {
  return { OR: [{ answeredAt: { lt: cutoff } }, { answeredAt: null, createdAt: { lt: cutoff } }] };
}

/**
 * «طلبات الاستلام» past the period, on the same two clocks: `decided_at` when a decision was taken (that decision is
 * the reply the person got), and `created_at` when the request is still waiting for one.
 */
export function claimsPastRetention(cutoff: Date): Prisma.DirectoryClaimWhereInput {
  return { OR: [{ decidedAt: { lt: cutoff } }, { decidedAt: null, createdAt: { lt: cutoff } }] };
}

/**
 * One membership whose access ended before the cutoff. Two ways for access to end, and the platform records each at its
 * own instant:
 *
 *   - **revoked** by the clinic: `revoked_at`, set when the membership goes REVOKED and cleared if it is restored;
 *   - **suspended with the facility**: `organizations.suspended_at`, the instant the platform suspended the facility
 *     the person works at. A suspension closes the door for everybody in it, so their accounts are closed too.
 *
 * A membership that is still ACTIVE at a facility that is not suspended matches neither, which is the whole point: an
 * account that still works is not past any period.
 */
export function endedMembership(cutoff: Date): Prisma.OrganizationMembershipWhereInput {
  return {
    OR: [
      { status: 'REVOKED', revokedAt: { not: null, lt: cutoff } },
      { organization: { verificationStatus: 'SUSPENDED', suspendedAt: { not: null, lt: cutoff } } },
    ],
  };
}

/**
 * The accounts this job may delete: every membership ended before the cutoff, and the login is not also a patient's own
 * account.
 *
 * **What «بيتشال» means here, and what it does not.** It is the login: the account, its sessions, its tokens and its
 * memberships. The facility is not touched — its row, its page, its directory listing and its bookings stay exactly as
 * the suspension left them — so nothing the clinic recorded is deleted by this rule, and §11's 24-month sentence stays
 * the only thing that removes a booking.
 *
 * **A patient account is not this rule's to remove.** The staff login and the patient account are one row in the
 * schema, so deleting the login would take the patient's file access with it, and the policy keeps the file «لحد ما
 * تمسحه إنت». Those accounts are counted and left for a person (`RetentionAccountsService`).
 */
export function accountsPastRetention(cutoff: Date): Prisma.UserWhereInput {
  return {
    memberships: { some: {}, every: endedMembership(cutoff) },
    patientAccount: { is: null },
  };
}

/** Past the period, held because the person is also a patient with an account of their own. Counted, never deleted. */
export function heldPatientAccountsPastRetention(cutoff: Date): Prisma.UserWhereInput {
  return { memberships: { some: {}, every: endedMembership(cutoff) }, patientAccount: { isNot: null } };
}

/**
 * Owner accounts that cannot be aged at all: their facility is suspended but carries no `suspended_at`, so there is no
 * instant to count ninety days from. Counted and held rather than deleted on a guess. The column is stamped on every
 * suspension from the migration that added it, so this should stay at zero; it exists so that a row which slips through
 * shows up in the numbers instead of being deleted early.
 */
export function undatedOwnerAccounts(): Prisma.UserWhereInput {
  return {
    memberships: { some: { role: 'OWNER', organization: { verificationStatus: 'SUSPENDED', suspendedAt: null } } },
    patientAccount: { is: null },
  };
}
