/**
 * «تذكير المتابعة»: the numbers and the words, and the small amount of arithmetic behind them.
 *
 * Kept pure so the rule can be read and tested without a database: the doctor picks a number of days, the visit's day
 * in Cairo decides the day the reminder goes out, and the panel decides the default, the range and the sentence.
 */
export const FOLLOW_UP_SETTINGS_ID = 'follow-up';

export const DEFAULT_INTERVAL_DAYS = 14;
export const MIN_INTERVAL_DAYS = 1;
export const MAX_INTERVAL_DAYS = 365;

export const DEFAULT_TITLE_AR = 'متابعتك قربت';
export const DEFAULT_BODY_AR = 'فكرتك إنك متابع في {clinic}. تحب تحجز متابعتك على {service}؟';

export interface FollowUpSettings {
  defaultIntervalDays: number;
  minIntervalDays: number;
  maxIntervalDays: number;
  titleAr: string;
  bodyAr: string;
}

export const SHIPPED_SETTINGS: FollowUpSettings = {
  defaultIntervalDays: DEFAULT_INTERVAL_DAYS,
  minIntervalDays: MIN_INTERVAL_DAYS,
  maxIntervalDays: MAX_INTERVAL_DAYS,
  titleAr: DEFAULT_TITLE_AR,
  bodyAr: DEFAULT_BODY_AR,
};

const clampInt = (value: unknown, fallback: number, min: number, max: number): number => {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  const rounded = Math.round(n);
  return rounded < min ? fallback : rounded > max ? fallback : rounded;
};

/**
 * A stored row read as settings. A missing row, a null column and a value outside the allowed range all read as what
 * the code ships with, so a half-written row can never widen a limit or promise a reminder nobody asked for.
 */
export function buildFollowUpSettings(row: Partial<Record<keyof FollowUpSettings, unknown>> | null | undefined): FollowUpSettings {
  const min = clampInt(row?.minIntervalDays, SHIPPED_SETTINGS.minIntervalDays, 1, 365);
  const maxRaw = clampInt(row?.maxIntervalDays, SHIPPED_SETTINGS.maxIntervalDays, 1, 365);
  const max = maxRaw < min ? SHIPPED_SETTINGS.maxIntervalDays : maxRaw;
  const def = clampInt(row?.defaultIntervalDays, SHIPPED_SETTINGS.defaultIntervalDays, min, max);
  const title = typeof row?.titleAr === 'string' && row.titleAr.trim() ? row.titleAr.trim().slice(0, 120) : SHIPPED_SETTINGS.titleAr;
  const body = typeof row?.bodyAr === 'string' && row.bodyAr.trim() ? row.bodyAr.trim().slice(0, 400) : SHIPPED_SETTINGS.bodyAr;
  return { defaultIntervalDays: def, minIntervalDays: min, maxIntervalDays: max, titleAr: title, bodyAr: body };
}

/** Why an interval the doctor picked is refused, in the words the screen shows. Null means it is accepted. */
export function intervalProblem(days: unknown, settings: FollowUpSettings): string | null {
  const n = typeof days === 'number' ? days : Number(days);
  if (!Number.isInteger(n)) return 'اكتب عدد أيام صحيح.';
  if (n < settings.minIntervalDays) return `أقل مدة متابعة ${settings.minIntervalDays} يوم.`;
  if (n > settings.maxIntervalDays) return `أطول مدة متابعة ${settings.maxIntervalDays} يوم.`;
  return null;
}

/** The Cairo calendar day of an instant, as YYYY-MM-DD: the day every clinic in Mutubas runs on. */
export function cairoDayKey(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** One calendar day plus a number of days, on the calendar and not on the clock, so a DST week cannot shift it. */
export function addDaysToKey(key: string, days: number): string {
  const [year, month, day] = key.split('-').map(Number);
  const base = new Date(Date.UTC(year, month - 1, day));
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

/** The day the reminder goes out, stored as the date column the panel lists and the job compares against. */
export function dueDateFrom(visitAt: Date, days: number): Date {
  return new Date(`${addDaysToKey(cairoDayKey(visitAt), days)}T00:00:00.000Z`);
}

/** The reminder as the patient reads it. A placeholder the owner left in place is replaced, never printed. */
export function renderFollowUpMessage(
  settings: Pick<FollowUpSettings, 'titleAr' | 'bodyAr'>,
  facts: { clinic: string; service: string; days: number },
): { title: string; body: string } {
  const fill = (text: string) =>
    text
      .replace(/\{clinic\}/g, facts.clinic)
      .replace(/\{service\}/g, facts.service)
      .replace(/\{days\}/g, String(facts.days));
  return { title: fill(settings.titleAr), body: fill(settings.bodyAr) };
}
