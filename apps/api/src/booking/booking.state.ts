import { BookingStatus } from '../generated/prisma/client';

/**
 * Booking state machine. Every status change goes through `assertTransition` (called from recordTransition),
 * so a code path can never move a booking along an edge that is not listed here.
 * Rescheduling keeps CONFIRMED -> CONFIRMED and is allowed explicitly.
 */
export const TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED', 'EXPIRED', 'REJECTED'],
  CONFIRMED: ['CONFIRMED', 'CHECKED_IN', 'CANCELLED', 'NO_SHOW', 'COMPLETED'],
  CHECKED_IN: ['COMPLETED', 'NO_SHOW'],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
  EXPIRED: [],
  REJECTED: [],
};

export const canTransition = (from: BookingStatus, to: BookingStatus) => TRANSITIONS[from].includes(to);

export function assertTransition(from: BookingStatus, to: BookingStatus): void {
  if (!canTransition(from, to)) throw new Error(`Illegal booking transition ${from} -> ${to}`);
}
