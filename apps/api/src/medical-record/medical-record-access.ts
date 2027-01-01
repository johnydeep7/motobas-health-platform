/**
 * «الملف الطبي»: when a visit opens the file, in one place.
 *
 * The doctor's read on the server and the button on his screen ask this same function, so the rule cannot drift into
 * two versions of itself. A visit that nobody confirmed, a cancellation, a no-show and a request that expired are not
 * visits: the file does not open from them. A visit that happened opens it for a while and then stops, because a file
 * that stays open for ever is a file every doctor a patient ever met can read years later.
 */

/** How long a visit keeps the file open, counted from the visit's own time. */
export const MEDICAL_RECORD_WINDOW_DAYS = 30;

/** A visit that is happening or happened. Everything else is a request or a visit that never took place. */
export const MEDICAL_RECORD_OPEN_STATUSES = ['CONFIRMED', 'CHECKED_IN', 'COMPLETED'] as const;

export type MedicalRecordClosedReason = 'PENDING' | 'CANCELLED' | 'NO_SHOW' | 'EXPIRED' | 'REJECTED' | 'WINDOW_CLOSED' | 'ERASED';

export type MedicalRecordAccess = {
  open: boolean;
  reason: MedicalRecordClosedReason | null;
  /** When the window closes, or null when there is no visit to count from. */
  closesAt: Date | null;
  /** The window itself, so a screen can say "٣٠ يوم" from the server instead of keeping its own copy of the number. */
  windowDays: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The rule, as a value. `erased` is a booking whose patient took their details off it: there is nobody left to open a
 * file for, whatever its status says.
 */
export function medicalRecordAccess(input: {
  status: string;
  erased: boolean;
  confirmedStartAt: Date | null;
  preferredStartAt: Date | null;
  createdAt: Date;
  now?: Date;
}): MedicalRecordAccess {
  const now = input.now ?? new Date();
  const visitAt = input.confirmedStartAt ?? input.preferredStartAt ?? input.createdAt;
  const closesAt = new Date(visitAt.getTime() + MEDICAL_RECORD_WINDOW_DAYS * DAY_MS);
  const base = { closesAt, windowDays: MEDICAL_RECORD_WINDOW_DAYS };
  if (input.erased) return { ...base, open: false, reason: 'ERASED', closesAt: null };
  if (!(MEDICAL_RECORD_OPEN_STATUSES as readonly string[]).includes(input.status))
    return { ...base, open: false, reason: input.status as MedicalRecordClosedReason };
  if (now.getTime() > closesAt.getTime()) return { ...base, open: false, reason: 'WINDOW_CLOSED' };
  return { ...base, open: true, reason: null };
}
