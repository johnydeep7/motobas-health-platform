/**
 * The Arabic words a panel shows for a booking and for a place.
 *
 * Both apps read this one file. The booking status map used to live in four web files and two of them had already
 * drifted, and the place kind map was declared six times, so a place could be named one way on the site and
 * another way on the phone.
 */

/** A booking's status, in the words the panel shows. «تمت الزيارة» says what happened to the patient. */
export const BOOKING_STATUS_AR: Record<string, string> = {
  PENDING: 'قيد المراجعة',
  CONFIRMED: 'مؤكد',
  CHECKED_IN: 'وصل',
  COMPLETED: 'تمت الزيارة',
  CANCELLED: 'ملغي',
  NO_SHOW: 'لم يحضر',
  EXPIRED: 'منتهي',
  REJECTED: 'مرفوض',
};

/** How a patient gets an appointment, in the words the facility page and the service panel both use. */
export const BOOKING_MODE_AR: Record<string, string> = {
  DIRECT: 'حجز مباشر بميعاد',
  REQUEST: 'طلب حجز يأكده الاستقبال',
  CONTACT_ONLY: 'تواصل مع العيادة',
};

/** An organization's verification state, which shares a status chart with the bookings but not its words. */
export const VERIFICATION_AR: Record<string, string> = { VERIFIED: 'موثقة', UNVERIFIED: 'غير موثقة' };

/** How each kind of place is named to a patient. */
export const PLACE_KIND_AR: Record<string, string> = {
  DOCTOR: 'طبيب',
  CLINIC: 'عيادة',
  PHARMACY: 'صيدلية',
  LAB: 'معمل تحاليل',
  RADIOLOGY: 'مركز أشعة',
  HOSPITAL: 'مستشفى',
  FAMILY_HEALTH_UNIT: 'وحدة صحية',
  OPTICS: 'نظارات وبصريات',
  MEDICAL_SUPPLIES: 'مستلزمات طبية',
};
