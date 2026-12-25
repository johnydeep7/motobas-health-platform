// The words the admin panel prints for codes that come from the API.
// They lived at the top of page.tsx, where every tab could read them and none could own them.

export const ORG_TYPES: Record<string, string> = {
  CLINIC: 'عيادة',
  LABORATORY: 'معمل',
  RADIOLOGY: 'أشعة',
  INDIVIDUAL_PRACTICE: 'عيادة فردية',
  PHARMACY: 'صيدلية',
  HOSPITAL: 'مستشفى',
  MEDICAL_COMPLEX: 'مجمع طبي',
  OPTICS: 'نظارات وبصريات',
  MEDICAL_SUPPLIES: 'مستلزمات طبية',
};
export const ORG_STATUS: Record<string, string> = {
  UNVERIFIED: 'غير موثقة',
  PENDING: 'قيد المراجعة',
  VERIFIED: 'موثقة',
  REJECTED: 'مرفوضة',
  SUSPENDED: 'موقوفة',
};
/** Where a facility in «المنشآت» came from: the panel added it, it signed itself up, or it claimed its place. */
export const ORG_SOURCE: Record<string, string> = {
  ADMIN: 'ضافها الأدمن',
  SELF: 'سجلت بنفسها',
  CLAIM: 'استلمت صفحتها بطلب استلام',
  UNKNOWN: 'مصدرها مش متسجل',
};

/** The ways the owner asked to cut the facilities list. */
export const ORG_FILTERS: [string, string][] = [
  ['NEWEST', 'الأحدث إضافة'],
  ['MOST_BOOKED', 'الأكثر حجزًا'],
  ['INACTIVE', 'غير النشطة'],
  ['PENDING', 'المستنية موافقة'],
];

export const CATEGORIES: Record<string, string> = { CONSULTATION: 'كشف', LAB_TEST: 'تحليل', RADIOLOGY_EXAM: 'أشعة', OTHER: 'خدمة' };
export const ROLES: Record<string, string> = { OWNER: 'مالك', MANAGER: 'مدير', DOCTOR: 'طبيب', RECEPTION: 'استقبال', STAFF: 'موظف' };
export const CHANNEL_AR: Record<string, string> = {
  WHATSAPP: 'واتساب',
  FACEBOOK: 'فيسبوك',
  INSTAGRAM: 'انستجرام',
  TIKTOK: 'تيك توك',
  GOOGLE: 'جوجل',
  DIRECT: 'مباشر',
  OTHER: 'مصدر تاني',
  UNKNOWN: 'مش متسجل',
};
export const KINDS: Record<string, string> = {
  HOSPITAL: 'مستشفى',
  CLINIC: 'عيادة',
  PHARMACY: 'صيدلية',
  DOCTOR: 'طبيب',
  LAB: 'معمل',
  RADIOLOGY: 'أشعة',
  FAMILY_HEALTH_UNIT: 'وحدة صحية',
  OPTICS: 'نظارات وبصريات',
  MEDICAL_SUPPLIES: 'مستلزمات طبية',
};
export const BOOKING_STATUS: Record<string, string> = {
  PENDING: 'قيد المراجعة',
  CONFIRMED: 'مؤكد',
  CHECKED_IN: 'وصل',
  COMPLETED: 'تمت الزيارة',
  CANCELLED: 'ملغي',
  NO_SHOW: 'لم يحضر',
  EXPIRED: 'منتهي',
};
export const BOOKING_SOURCE: Record<string, string> = {
  WEBSITE: 'الموقع',
  APP: 'التطبيق',
  PHONE: 'تليفون',
  WALK_IN: 'حضور شخصي',
  ADMIN: 'إدارة',
  UNKNOWN: 'عميل ما قالش',
};
export const WEEKDAYS: string[] = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/** What the owner's review of a place says. Whether it is online is the switch beside it, a separate answer. */
export const LISTING_STATUS: Record<string, string> = {
  VERIFIED: 'متأكد منه',
  UNVERIFIED: 'لسه مش متأكد',
  REJECTED: 'مرفوض',
  SUSPENDED: 'موقوف',
};

export const LISTING_STATUS_FILTERS: [string, string][] = [
  ['ALL', 'الكل'],
  ['VERIFIED', 'متأكد منه'],
  ['UNVERIFIED', 'غير متأكد'],
  ['REJECTED', 'مرفوض'],
  ['SUSPENDED', 'موقوف'],
];

/** The online switch as a filter, so a long list can be read one side at a time. */
export const LISTING_VISIBILITY_FILTERS: [string, string][] = [
  ['ALL', 'الظاهر والمخفي'],
  ['ON', 'ظاهر أونلاين'],
  ['OFF', 'مخفي'],
];

export const CLAIM_STATUS: Record<string, string> = { PENDING: 'تحت المراجعة', APPROVED: 'مقبولة', REJECTED: 'مرفوضة' };
