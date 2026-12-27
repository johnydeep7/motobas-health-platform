/**
 * What a patient is told, as plain data.
 *
 * The dispatcher owns when a message goes out and which booking it is about; the words live here, so a wording change
 * is a change to a table and not to the queue. Placeholders are filled by the dispatcher: {ref} is the public booking
 * reference, {when} is the appointment time in Cairo (empty when the booking has no confirmed time yet).
 */
export const PATIENT_TEMPLATES: Record<string, string> = {
  BOOKING_CREATED: 'استلمنا حجزك في مطوبس. رقم الحجز: {ref}.',
  BOOKING_CONFIRMED: 'حجزك {ref} اتأكد. {when}',
  BOOKING_RESCHEDULED: 'تم تغيير ميعاد حجزك {ref}. الميعاد الجديد: {when}',
  BOOKING_CANCELLED: 'حجزك {ref} اتلغى.',
  BOOKING_REMINDER: 'تذكير بميعادك في مطوبس. رقم الحجز: {ref}. {when}',
  BOOKING_EXPIRED: 'طلب الحجز {ref} خلص وقته لأن محدش رد عليه. تقدر تبعت طلب جديد.',
  QUEUE_SOON: 'دورك قرّب. رقم الحجز: {ref}.',
};
