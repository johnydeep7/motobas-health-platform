/**
 * «تاريخ الميلاد» و«النوع»: the two facts the desk writes down about a patient and the reports count.
 *
 * Both are optional everywhere. A booking that carries neither is a normal booking, and the reports say «غير محدد»
 * about it rather than guessing: an age invented from a name is worse than no age at all, and this platform keeps
 * health information only when somebody actually wrote it.
 *
 * The date is a calendar date, not an instant: it is stored as a DATE, read as YYYY-MM-DD, and never shifted by a
 * timezone. That is why nothing here builds a `Date` from a local clock.
 */

export const PATIENT_GENDERS = ['MALE', 'FEMALE'] as const;
export type PatientGenderValue = (typeof PATIENT_GENDERS)[number];

/** The oldest birth date the desk may write: nobody in this district was born before 1900, and a typo must not pass. */
const EARLIEST_BIRTH_YEAR = 1900;

export const isPatientGender = (value: unknown): value is PatientGenderValue =>
  typeof value === 'string' && (PATIENT_GENDERS as readonly string[]).includes(value);

/**
 * Reads a birth date the way the screens send it: `YYYY-MM-DD`, or nothing.
 *
 * Returns `null` for an empty value (the desk cleared it, or never filled it). Throws a short Arabic message for a
 * value that cannot be a birth date, so the screen can show it beside the field instead of failing the whole request
 * with a generic 400.
 */
export function parseBirthDate(value?: string | null, today = new Date()): Date | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (!text) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) throw new Error('تاريخ الميلاد لازم يكون بالشكل سنة-شهر-يوم');
  const [, y, m, d] = match;
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  // A date the calendar does not have (31 February) rolls over; refuse it instead of storing a different day.
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day)
    throw new Error('التاريخ ده مش موجود في التقويم');
  if (year < EARLIEST_BIRTH_YEAR) throw new Error('تاريخ الميلاد أقدم من اللازم');
  // Compare calendar days in Cairo, so a birth date of today is accepted at any hour of today.
  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    today,
  );
  if (text > todayKey) throw new Error('تاريخ الميلاد مش ممكن يكون في المستقبل');
  return parsed;
}

/** The stored date back as `YYYY-MM-DD` for a screen or an export, without a timezone in the way. */
export function birthDateKey(value?: Date | null): string | null {
  if (!value) return null;
  return value.toISOString().slice(0, 10);
}

/**
 * The patient's age in whole years on a given day, or null when the birth date is unknown.
 *
 * Computed from calendar parts rather than from milliseconds, so leap days and month lengths cannot make somebody a
 * year older on the wrong day.
 */
export function ageOn(birthDate: Date | null | undefined, on: Date): number | null {
  if (!birthDate) return null;
  const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(on);
  const [y, m, d] = key.split('-').map(Number);
  let age = y - birthDate.getUTCFullYear();
  const beforeBirthday = m < birthDate.getUTCMonth() + 1 || (m === birthDate.getUTCMonth() + 1 && d < birthDate.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : null;
}

export const GENDER_AR: Record<PatientGenderValue, string> = {
  MALE: 'ذكر',
  FEMALE: 'أنثى',
};
