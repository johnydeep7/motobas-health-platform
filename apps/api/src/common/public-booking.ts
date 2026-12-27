import type { Prisma } from '../generated/prisma/client';

/**
 * What counts as a real booking on a public page.
 *
 * The home page turns the month's confirmed bookings into a goal a visitor reads («وصلنا ١٥ من ١٠٠»). A test booking
 * is not a booking: a figure built on review agents' clicks is a false number on a page whose whole argument is that
 * its numbers are real. So the public counter reads this one rule, and nothing else decides what a "real" booking is.
 *
 * Two things make a booking a test one:
 *
 * 1. `isTest`, the flag written by whoever seeds test data. It is the marker to use from now on, and it is explicit:
 *    a row nobody marked is a real row.
 * 2. The names the test data used before the flag existed. The bookings seeded by this repository's own suites are
 *    called «اختبار», and review agents used «تجربة» and «Test Patient». They are skipped by name so that rows written
 *    before the flag cannot inflate a public figure.
 *
 * The rule can only make the public figure smaller than the raw count. That is the direction an honest number errs in:
 * a real patient whose name happens to start with «تجربة» is left out of a marketing figure, which is a smaller harm
 * than advertising activity that never happened.
 */
const TEST_NAME_WORDS = ['اختبار', 'تجريب', 'تجربة', 'تست', 'test', 'demo', 'dummy'] as const;

/** The condition a booking must meet to be counted on a public page. Spread it into a `where`. */
export function publicBookingWhere(extra: Prisma.BookingWhereInput = {}): Prisma.BookingWhereInput {
  return {
    ...extra,
    isTest: false,
    // NOT with a list means none of these may match, which is what keeps the whole rule in one query.
    NOT: TEST_NAME_WORDS.map((word) => ({ patientNameSnapshot: { contains: word, mode: 'insensitive' as const } })),
  };
}

/**
 * One count of the confirmed bookings a public page may speak about, from a month's start.
 *
 * The statuses are the same three the rest of the platform treats as a booking that happened: a pending request or a
 * cancelled one is not a visit somebody got.
 */
export function publicConfirmedBookingsSince(since: Date): Prisma.BookingWhereInput {
  return publicBookingWhere({
    createdAt: { gte: since },
    status: { in: ['CONFIRMED', 'CHECKED_IN', 'COMPLETED'] },
  });
}
