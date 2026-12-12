/**
 * The words a panel shows for a booking. One copy, because four panels used to carry their own and
 * two of them had already drifted: the same completed booking read «اكتمل» to the manager and
 * «تمت الزيارة» to reception.
 *
 * «تمت الزيارة» is the one we keep: it says what happened to the patient rather than that the
 * record is closed.
 */
export const BOOKING_STATUS_AR: Record<string, string> = {
  PENDING: 'قيد المراجعة', CONFIRMED: 'مؤكد', CHECKED_IN: 'وصل', COMPLETED: 'تمت الزيارة',
  CANCELLED: 'ملغي', NO_SHOW: 'لم يحضر', EXPIRED: 'منتهي', REJECTED: 'مرفوض',
};

/** How a patient gets an appointment, in the words the facility page and the service panel both use. */
export const BOOKING_MODE_AR: Record<string, string> = {
  DIRECT: 'حجز مباشر بميعاد', REQUEST: 'طلب حجز يأكده الاستقبال', CONTACT_ONLY: 'تواصل مع العيادة',
};

/** An organization's verification state, which shares a status chart with the bookings but not its words. */
export const VERIFICATION_AR: Record<string, string> = { VERIFIED: 'موثقة', UNVERIFIED: 'غير موثقة' };
