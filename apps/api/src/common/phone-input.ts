/**
 * What a phone field in a request body may look like, before anything normalises it.
 *
 * Four DTOs had this same rule copied into them, so a change to what a phone may contain had to be
 * made four times. This is deliberately loose: it accepts the spaces, dashes and plus sign people
 * type, and the length bounds are wide enough for a local number and an international one. The
 * strict check that turns a number into the form we store is normalizePhone in booking/phone.ts,
 * which understands Egyptian mobile numbers.
 */
export const PHONE_INPUT = /^[0-9+ ]{6,20}$/;

/**
 * The same field, where an empty value is a real answer: «clear it and go back to the phone this branch already has».
 * A WhatsApp number is the one phone field a clinic may want to empty on purpose, and a rule that only accepts digits
 * would answer a clear with a validation error instead of doing what was asked.
 */
export const PHONE_INPUT_OR_EMPTY = /^(?:[0-9+ ]{6,20})?$/;
