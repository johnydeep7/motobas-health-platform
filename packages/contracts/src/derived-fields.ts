/**
 * The fields the visit screen works out for itself.
 *
 * A derived field is never typed and never stored: it is read from one other field on the same visit and shown beside
 * it. The arithmetic lives here, in one file both apps read, so the number the doctor sees on the screen is the same
 * number the API would compute — there is no second copy of the rule to drift.
 *
 * The rules are deliberately few and named. A specialty the owner writes tomorrow can use any of them; a new rule is a
 * line here, not a new screen.
 */
export const DERIVED_RULES = ['EDD_FROM_LMP', 'GESTATIONAL_AGE_FROM_LMP'] as const;
export type DerivedRule = (typeof DERIVED_RULES)[number];

/** What each rule is called in the panel, and what it reads. */
export const DERIVED_RULE_AR: Record<DerivedRule, { labelAr: string; needsAr: string }> = {
  EDD_FROM_LMP: { labelAr: 'موعد الولادة المتوقع (من آخر دورة)', needsAr: 'تاريخ آخر دورة' },
  GESTATIONAL_AGE_FROM_LMP: { labelAr: 'عمر الحمل (من آخر دورة)', needsAr: 'تاريخ آخر دورة' },
};

export const isDerivedRule = (value: unknown): value is DerivedRule =>
  typeof value === 'string' && (DERIVED_RULES as readonly string[]).includes(value);

/**
 * A pregnancy is dated from the first day of the last period and runs 280 days — Naegele's rule, the one every clinic
 * in Egypt writes on the card. It is written once, here, and nowhere else in the code.
 */
export const PREGNANCY_DAYS = 280;

const DAY_MS = 86_400_000;

/** A YYYY-MM-DD key as a UTC noon moment, so adding days never crosses a timezone and lands on another date. */
const keyToUtc = (key: string): number => Date.parse(`${key}T12:00:00Z`);

const isDayKey = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** The date 280 days after the last period, as YYYY-MM-DD. Null when the source date is missing or unreadable. */
export function eddFromLmp(lmp: string): string | null {
  if (!isDayKey(lmp)) return null;
  const start = keyToUtc(lmp);
  if (Number.isNaN(start)) return null;
  return new Date(start + PREGNANCY_DAYS * DAY_MS).toISOString().slice(0, 10);
}

/** How far along the pregnancy is on a given day: 24 weeks and 3 days, counted from the last period. */
export function gestationalAge(lmp: string, on: string): { weeks: number; days: number } | null {
  if (!isDayKey(lmp) || !isDayKey(on)) return null;
  const start = keyToUtc(lmp);
  const now = keyToUtc(on);
  if (Number.isNaN(start) || Number.isNaN(now)) return null;
  const total = Math.floor((now - start) / DAY_MS);
  if (total < 0) return null;
  return { weeks: Math.floor(total / 7), days: total % 7 };
}

/** The Arabic word for a count of days: 1 يوم, 2 يومين, 3–10 أيام, and يومًا after that. */
function daysWord(days: number): string {
  if (days === 1) return 'يوم';
  if (days === 2) return 'يومين';
  if (days <= 10) return 'أيام';
  return 'يومًا';
}

/** "24 أسبوع و3 أيام" as Arabic text, for the line beside the field and the printed card. */
export function gestationalAgeAr(age: { weeks: number; days: number } | null): string | null {
  if (!age) return null;
  const weeks = String(age.weeks);
  if (!age.days) return `${weeks} أسبوع`;
  // A pregnancy in its first days is "3 أيام", not "0 أسبوع و3 أيام".
  if (age.weeks === 0) return `${age.days} ${daysWord(age.days)}`;
  return `${weeks} أسبوع و${age.days} ${daysWord(age.days)}`;
}

/**
 * The value a derived field shows, given the answer written in the field it reads. Returns null when the source is
 * empty, which is what keeps an empty visit from printing a due date nobody gave.
 */
export function derivedValue(rule: string, source: unknown, on: string): string | null {
  const lmp = typeof source === 'string' ? source.trim() : '';
  if (!isDerivedRule(rule)) return null;
  if (rule === 'EDD_FROM_LMP') return eddFromLmp(lmp);
  return gestationalAgeAr(gestationalAge(lmp, on));
}
