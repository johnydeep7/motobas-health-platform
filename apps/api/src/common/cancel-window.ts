/**
 * «الإلغاء قبل الميعاد»: the window a patient cancels their own booking inside.
 *
 * The owner's rule, stated 23 December: a patient cannot cancel online later than two hours before the appointment; the
 * window is the clinic's, editable per clinic from the admin panel, and the clinic itself can always cancel. The window
 * therefore lives on the organisation (`cancel_cutoff_hours`), and this file is the one place that reads it, so the
 * booking endpoint, the patient's page and the panel cannot disagree about what it is.
 *
 * Null on the clinic means it never chose one, and the platform default applies. `CHANGE_CUTOFF_HOURS` is the
 * deployment's fallback, kept because the server already read it before the window became the clinic's.
 */
export const DEFAULT_CANCEL_CUTOFF_HOURS = 2;
/** The widest window the panel accepts, so a typed 2000 cannot lock a clinic's patients out of cancelling. */
export const MAX_CANCEL_CUTOFF_HOURS = 168;

/**
 * The clinic's window in hours: its own value when it has one, else the platform rule the owner set in the panel, else
 * the deployment's environment default, else two.
 */
export function cancelCutoffHours(value: number | null | undefined, platformDefault?: number | null): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.min(Math.floor(value), MAX_CANCEL_CUTOFF_HOURS);
  if (typeof platformDefault === 'number' && Number.isFinite(platformDefault) && platformDefault >= 0)
    return Math.min(Math.floor(platformDefault), MAX_CANCEL_CUTOFF_HOURS);
  const raw = (process.env.CHANGE_CUTOFF_HOURS ?? '').trim();
  const fallback = raw === '' ? Number.NaN : Number(raw);
  return Number.isFinite(fallback) && fallback >= 0 ? Math.min(Math.floor(fallback), MAX_CANCEL_CUTOFF_HOURS) : DEFAULT_CANCEL_CUTOFF_HOURS;
}

/** «ساعتين» is not written «2 ساعات»: the patient reads the window in Arabic, in Arabic digits. */
export function hoursInArabic(hours: number): string {
  if (hours <= 0) return 'قبل الميعاد مباشرة';
  if (hours === 1) return 'ساعة واحدة';
  if (hours === 2) return 'ساعتين';
  const n = hours.toLocaleString('ar-EG');
  if (hours <= 10) return `${n} ساعات`;
  return `${n} ساعة`;
}

/**
 * Why a late cancel is refused, in the patient's language: the window this clinic chose, and how to reach it anyway.
 * One sentence for the screen and for the API, so the page can never say something the server would not do.
 */
export function lateCancelReason(hours: number, clinicPhone: string | null | undefined): string {
  const reach = clinicPhone ? `كلم العيادة على ${clinicPhone}.` : 'كلم العيادة وهي تلغي لك.';
  return `الإلغاء أو تغيير الميعاد من الموقع بيقفل قبل الزيارة بـ${hoursInArabic(hours)}. ${reach}`;
}
