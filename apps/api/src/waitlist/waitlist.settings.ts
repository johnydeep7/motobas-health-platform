import type { PrismaClient } from '../generated/prisma/client';

/**
 * «إعدادات قايمة الانتظار»: the switch, how many people hear about one freed time at once, and the words of the
 * notification they hear it with.
 *
 * One row with a fixed id, like the other settings rows in this project: a column he never saved reads as the value the
 * code shipped with, so a fresh database, a rollback and the live site behave the same way. The offer window itself is
 * not here — it is «مدة تثبيت الموعد» in «قواعد المنصة», so the number that decides how long a time is kept has one home
 * and one writer, and the panel that shows it here writes that same row.
 */
export const WAITLIST_SETTINGS_ID = 'waitlist';

/** How many people in line may be told about one freed time at the same moment. The first to answer takes it. */
export const NOTIFY_COUNT_MIN = 1;
export const NOTIFY_COUNT_MAX = 5;

export const PUSH_TITLE_MAX = 120;
export const PUSH_BODY_MAX = 300;

/** What a fresh database runs with. The switch is on because he asked for the feature and approved it on 2026-12-27. */
export const WAITLIST_DEFAULTS = {
  enabled: true,
  notifyCount: 3,
  pushTitleAr: 'الميعاد اللي كنت مستنيه فتح',
  pushBodyAr: '{clinic} · {service}\n{when}\nعندك {minutes} دقيقة تحجزه من هنا.',
};

export type WaitlistSettingsValues = {
  enabled: boolean;
  notifyCount: number;
  pushTitleAr: string;
  pushBodyAr: string;
};

/** A saved row (or a missing one) as the values the platform runs with. A null or a nonsense value reads as the default. */
export function effectiveWaitlistSettings(
  row: { enabled: boolean | null; notifyCount: number | null; pushTitleAr: string | null; pushBodyAr: string | null } | null | undefined,
): WaitlistSettingsValues {
  const count = row?.notifyCount;
  return {
    enabled: row?.enabled ?? WAITLIST_DEFAULTS.enabled,
    notifyCount:
      typeof count === 'number' && Number.isFinite(count) && count >= NOTIFY_COUNT_MIN && count <= NOTIFY_COUNT_MAX
        ? Math.trunc(count)
        : WAITLIST_DEFAULTS.notifyCount,
    pushTitleAr: (row?.pushTitleAr ?? '').trim() || WAITLIST_DEFAULTS.pushTitleAr,
    pushBodyAr: (row?.pushBodyAr ?? '').trim() || WAITLIST_DEFAULTS.pushBodyAr,
  };
}

/** What every reader gets: the row, with the shipped value behind every column nobody saved. */
export async function readWaitlistSettings(prisma: Pick<PrismaClient, 'waitlistSettings'>): Promise<WaitlistSettingsValues> {
  const row = await prisma.waitlistSettings.findUnique({ where: { id: WAITLIST_SETTINGS_ID } });
  return effectiveWaitlistSettings(row);
}

/**
 * The notification's words with the facts of this offer filled in. Only the four names the panel promises are replaced:
 * anything else he types stays exactly as he typed it, so a stray brace is shown, never swallowed.
 */
export function fillOfferText(template: string, vars: Record<'clinic' | 'service' | 'when' | 'minutes', string>): string {
  return template.replace(/\{(clinic|service|when|minutes)\}/g, (whole, key: keyof typeof vars) => vars[key] ?? whole);
}
