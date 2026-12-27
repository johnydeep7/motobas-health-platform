import { BookingStatus } from '../generated/prisma/client';

/**
 * «الطابور الحي»: one day at one branch, read the same way by the desk, the wall screen and the patient's phone.
 *
 * The rules live here, in one pure function, so the three screens cannot disagree about who is next. Nothing here
 * touches the database or the clock: the caller passes today's rows and the moment it is asking about.
 *
 * A patient keeps their place while they are waiting or in the room (`CONFIRMED`, `CHECKED_IN`). The clinic closes a
 * visit with `COMPLETED`, and a patient who never came is `NO_SHOW`; both stay on the board for the day, with the
 * place they had, so the desk can see the whole day instead of only what is left of it.
 */
export const IN_QUEUE: readonly BookingStatus[] = [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN];
export const ON_BOARD: readonly BookingStatus[] = [...IN_QUEUE, BookingStatus.COMPLETED, BookingStatus.NO_SHOW];

/** Where one row stands: waiting, in the room now, finished, or did not come. */
export type QueueState = 'WAITING' | 'NOW' | 'DONE' | 'NO_SHOW';

export type QueueEntry = { id: string; status: BookingStatus; startsAt: Date | null };

/** One booking's place on the board, as the patient's own page reads it. */
export type QueuePlace = { position: number; ahead: number; state: QueueState };

export type QueueRow<T extends QueueEntry> = { entry: T; position: number | null; state: QueueState };

export type QueueView<T extends QueueEntry> = {
  /** The row the clinic is on now, or null when nobody has been seen and no time has come yet. */
  currentId: string | null;
  waiting: number;
  inProgress: number;
  done: number;
  noShow: number;
  rows: QueueRow<T>[];
  /** Where one booking stands, or null when it is not on today's board at all. */
  placeOf(bookingId: string): QueuePlace | null;
};

const stateOf = (status: BookingStatus, isCurrent: boolean): QueueState => {
  if (isCurrent) return 'NOW';
  if (status === BookingStatus.COMPLETED) return 'DONE';
  if (status === BookingStatus.NO_SHOW) return 'NO_SHOW';
  return 'WAITING';
};

/**
 * The board, in the order the clinic will see people: by agreed time, and a row with no time last because it cannot be
 * placed. The one being seen now is the last patient the desk checked in — the room is the only evidence we have — and
 * with nobody checked in it is the earliest waiting time that has already come. Anything else would be a guess about a
 * room we cannot see.
 */
export function buildQueue<T extends QueueEntry>(entries: T[], now: Date): QueueView<T> {
  const ordered = entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const left = a.entry.startsAt?.getTime() ?? Number.POSITIVE_INFINITY;
      const right = b.entry.startsAt?.getTime() ?? Number.POSITIVE_INFINITY;
      return left === right ? a.index - b.index : left - right;
    })
    .map((row) => row.entry);

  const checkedIn = ordered.filter((entry) => entry.status === BookingStatus.CHECKED_IN);
  const current =
    checkedIn.length > 0
      ? checkedIn[checkedIn.length - 1]
      : ([...ordered]
          .reverse()
          .find((entry) => IN_QUEUE.includes(entry.status) && !!entry.startsAt && entry.startsAt.getTime() <= now.getTime()) ?? null);
  const currentId = current?.id ?? null;

  let position = 0;
  const places = new Map<string, QueuePlace>();
  const rows = ordered.map((entry) => {
    const inQueue = IN_QUEUE.includes(entry.status);
    if (inQueue) position += 1;
    const own = inQueue ? position : null;
    const state = stateOf(entry.status, entry.id === currentId);
    if (own !== null) places.set(entry.id, { position: own, ahead: own - 1, state });
    return { entry, position: own, state };
  });

  return {
    currentId,
    waiting: ordered.filter((entry) => entry.status === BookingStatus.CONFIRMED && entry.id !== currentId).length,
    inProgress: checkedIn.length,
    done: ordered.filter((entry) => entry.status === BookingStatus.COMPLETED).length,
    noShow: ordered.filter((entry) => entry.status === BookingStatus.NO_SHOW).length,
    rows,
    placeOf: (bookingId: string) => places.get(bookingId) ?? null,
  };
}

/** The Arabic word the desk and the patient both read for each state. One map, so the screens cannot drift. */
export const QUEUE_STATE_AR: Record<QueueState, string> = {
  WAITING: 'منتظر',
  NOW: 'دورك الآن',
  DONE: 'تم',
  NO_SHOW: 'لم يحضر',
};
