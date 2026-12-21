/**
 * One rule, in one place: whether a slot still has a seat a stranger may take.
 *
 * A slot that came free can be kept for a short while for the person at the front of that day's waiting list. While that
 * hold is live the seat is not the public's to take: it belongs to the request the clinic is about to call about. Every
 * surface that offers a time — the booking page's day list, the clinic page, the directory's cards, the home page's free
 * appointments — and every surface that takes one counts the live holds, so a time is never offered on one screen and
 * refused on the next.
 *
 * A hold ends in three ways, and only the first is a query: it is released early (the clinic confirmed the request, or
 * the request was cancelled), or its deadline passes, which every caller checks by comparing `expiresAt` with its own
 * clock. Nothing has to run for a hold to end, so a stopped sweeper can never keep a slot away from patients.
 */

/** The holds that still keep their slot: not released, and not past their deadline. */
export function liveHold(now: Date) {
  return { releasedAt: null, expiresAt: { gt: now } } as const;
}

/** A slot's live holds as a filtered relation count, so a listing counts them in the same query it already makes. */
export function liveHoldCount(now: Date) {
  return { select: { holds: { where: liveHold(now) } } } as const;
}

/** A slot as any listing reads it: what it holds, and how many seats the holds are keeping. */
export type SlotSeats = { capacity: number; bookedCount: number; _count?: { holds: number } | null };

/** True when a seat is still free once the holds keeping seats are counted. */
export function slotHasRoom(slot: SlotSeats): boolean {
  return slot.bookedCount + (slot._count?.holds ?? 0) < slot.capacity;
}

/** The seats a patient can take right now: capacity minus bookings minus the seats a hold is keeping. */
export function slotSeatsLeft(slot: SlotSeats): number {
  return Math.max(slot.capacity - slot.bookedCount - (slot._count?.holds ?? 0), 0);
}

/**
 * The same rule in SQL, for the two statements that take a seat. Written once so the public booking and the desk's
 * confirmation cannot disagree about whether a held slot is available, and expressed against the clock so a hold that
 * has run out stops counting the moment it does.
 */
export function liveHoldSeatsSql(slotAlias: string, holdTable: string) {
  return `(SELECT count(*) FROM ${holdTable} h WHERE h.slot_id = ${slotAlias}.id AND h.released_at IS NULL AND h.expires_at > NOW())`;
}
