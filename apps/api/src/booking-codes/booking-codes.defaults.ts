/**
 * «كود واتساب للحجز»: the six digits a patient sends to the clinic's own WhatsApp, and the settings behind them.
 *
 * The platform has no paid messaging channel and no WhatsApp Business API, so nothing here sends a message. The patient
 * presses one button, WhatsApp opens on their own phone with the code and the booking number already written, and they
 * press send. The clinic reads the message on the number it already uses and confirms the code in its day screen.
 *
 * Every value below is a default, not a decision: the panel writes the real ones into `booking_code_settings`, and a
 * database that never saved one reads these. That is what keeps a fresh database, a rollback and a row nobody saved
 * behaving exactly like the site did before this file existed.
 */
export const BOOKING_CODE_SETTINGS_ID = 'booking-code';

/** Ten minutes: long enough for a patient to open WhatsApp and send, short enough that a leaked code is worthless. */
export const BOOKING_CODE_TTL_MINUTES_DEFAULT = 10;
export const BOOKING_CODE_TTL_MINUTES_MIN = 2;
export const BOOKING_CODE_TTL_MINUTES_MAX = 120;

/** Five tries for the desk, which is the one typing. A wrong code is a typo, not an attack, but a loop must stop. */
export const BOOKING_CODE_MAX_ATTEMPTS_DEFAULT = 5;
export const BOOKING_CODE_MAX_ATTEMPTS_MIN = 1;
export const BOOKING_CODE_MAX_ATTEMPTS_MAX = 20;

export const BOOKING_CODE_MESSAGE_MAX = 600;
export const BOOKING_CODE_REASON_MAX = 300;

/**
 * The message the patient sends. It is written for WhatsApp, so it is short, and it carries the two things the desk
 * needs to match a message to a booking: the code and the booking number. The clinic's name is there so a patient who
 * has three clinic chats open can see which one this belongs to.
 */
export const BOOKING_CODE_MESSAGE_DEFAULT = 'تأكيد حجز {reference} في {clinic}\nالكود: {code}\n{service} — {when}';

/** The placeholders the panel may use, in the order it lists them. */
export const BOOKING_CODE_PLACEHOLDERS = [
  '{code}',
  '{reference}',
  '{clinic}',
  '{branch}',
  '{service}',
  '{name}',
  '{when}',
  '{minutes}',
] as const;
export type BookingCodePlaceholder = (typeof BOOKING_CODE_PLACEHOLDERS)[number];

/** A code that replaces an older one cannot be asked for faster than this, and no more than this many per window. */
export const BOOKING_CODE_RESEND_GAP_MS = 60_000;
export const BOOKING_CODE_WINDOW_MS = 30 * 60_000;
export const BOOKING_CODE_MAX_PER_WINDOW = 4;

/** Six digits, and the leading zero is part of it: the panel and the desk both see a string, never a number. */
export const BOOKING_CODE_LENGTH = 6;

export const BOOKING_CODE_AR: Record<BookingCodePlaceholder, string> = {
  '{code}': 'الكود',
  '{reference}': 'رقم الحجز',
  '{clinic}': 'اسم العيادة',
  '{branch}': 'اسم الفرع',
  '{service}': 'الخدمة',
  '{name}': 'اسم المريض',
  '{when}': 'الميعاد',
  '{minutes}': 'مدة الصلاحية بالدقايق',
};

/** What the panel shows when nothing was saved: the words, the numbers and where the code goes. */
export type BookingCodeSettingsView = {
  messageTemplate: string;
  ttlMinutes: number;
  maxAttempts: number;
  receivingPhone: string | null;
};

export type BookingCodeSettingsRow = {
  messageTemplate?: string | null;
  ttlMinutes?: number | null;
  maxAttempts?: number | null;
  receivingPhone?: string | null;
};

const text = (value: string | null | undefined): string => (typeof value === 'string' ? value.trim() : '');

/**
 * One saved row, read field by field. A half-filled row keeps the shipped value for everything it did not write, so a
 * panel save that touched only the phone cannot blank the message the patient sends.
 */
export function buildBookingCodeSettings(row?: BookingCodeSettingsRow | null): BookingCodeSettingsView {
  const ttl = row?.ttlMinutes;
  const attempts = row?.maxAttempts;
  return {
    messageTemplate: text(row?.messageTemplate) || BOOKING_CODE_MESSAGE_DEFAULT,
    ttlMinutes:
      typeof ttl === 'number' && ttl >= BOOKING_CODE_TTL_MINUTES_MIN && ttl <= BOOKING_CODE_TTL_MINUTES_MAX
        ? ttl
        : BOOKING_CODE_TTL_MINUTES_DEFAULT,
    maxAttempts:
      typeof attempts === 'number' && attempts >= BOOKING_CODE_MAX_ATTEMPTS_MIN && attempts <= BOOKING_CODE_MAX_ATTEMPTS_MAX
        ? attempts
        : BOOKING_CODE_MAX_ATTEMPTS_DEFAULT,
    receivingPhone: text(row?.receivingPhone) || null,
  };
}

/**
 * The message with the booking's own facts in it. A placeholder the template does not use is simply not replaced, and a
 * template that somehow lost a value still reads as words rather than as a broken sentence.
 */
export function renderBookingCodeMessage(
  template: string,
  values: { code: string; reference: string; clinic: string; branch: string; service: string; name: string; when: string; minutes: number },
): string {
  return template.replace(/\{(code|reference|clinic|branch|service|name|when|minutes)\}/g, (_match, key: string) => {
    if (key === 'minutes') return String(values.minutes);
    return values[key as 'code' | 'reference' | 'clinic' | 'branch' | 'service' | 'name' | 'when'] ?? '';
  });
}

/** A template is only useful if the desk can match it to a booking: the code and the reference must both be in it. */
export function messageTemplateProblem(template: string): string | null {
  if (!template.includes('{code}')) return 'نص الرسالة لازم يكون فيه {code}، وإلا العيادة مش هتعرف الكود.';
  if (!template.includes('{reference}')) return 'نص الرسالة لازم يكون فيه {reference}، وإليه بتربط الكود بالحجز.';
  return null;
}

/** WhatsApp wants the number as digits only, country code first, with no plus and no spaces. */
export function whatsappDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** The link the patient's phone opens: WhatsApp itself, on the clinic's number, with the message already written. */
export function bookingCodeWhatsappUrl(phone: string, message: string): string {
  return `https://wa.me/${whatsappDigits(phone)}?text=${encodeURIComponent(message)}`;
}
