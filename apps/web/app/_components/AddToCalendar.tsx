'use client';

import { buildIcs, downloadIcs } from '../_lib/ics';

/**
 * "Add to calendar" for one appointment, with no third-party service: the button builds the .ics in the browser and the
 * phone or the desktop opens it in whichever calendar the patient already uses.
 *
 * The event is the appointment itself, with the booking reference as its identifier so pressing the button twice
 * updates the same entry instead of adding a second one. A visit has no published length here, so the entry runs the
 * default quarter of an hour plus a little: it is a reminder on the right day and hour, and the clinic's own record
 * stays the authority on the visit.
 */
export default function AddToCalendar({
  reference,
  start,
  end,
  summary,
  location,
  description,
}: {
  reference: string;
  /** The confirmed appointment instant. A pending request has none, and then there is nothing to add. */
  start: string | null | undefined;
  end?: string | null;
  summary: string;
  location?: string;
  description?: string;
}) {
  if (!start) return null;
  const press = () => {
    const from = new Date(start);
    if (Number.isNaN(from.getTime())) return;
    const to = end ? new Date(end) : new Date(from.getTime() + 30 * 60_000);
    downloadIcs(
      reference,
      buildIcs({
        uid: reference,
        start: from,
        end: Number.isNaN(to.getTime()) ? new Date(from.getTime() + 30 * 60_000) : to,
        summary,
        location,
        description,
      }),
    );
  };
  return (
    <button type="button" className="chip" onClick={press}>
      أضف للتقويم
    </button>
  );
}
