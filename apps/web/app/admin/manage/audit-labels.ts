// The words the change log prints for what the API stores.
//
// A row holds a code ("ORGANIZATION_STATUS_SUSPENDED") and a table name ("Organization"). Neither is something the
// owner should have to read, so every screen of the log says what happened in Arabic and keeps the code for the
// detail view, where it is useful and where it is labelled as a code.

/** What kind of thing a row touched. Both the camel-case and the shouting spellings appear in the table. */
const ENTITY_AR: Record<string, string> = {
  Organization: 'منشأة', ORGANIZATION: 'منشأة',
  Branch: 'فرع', BRANCH: 'فرع',
  MedicalService: 'خدمة', BRANCH_SERVICE: 'خدمة في فرع', BranchService: 'خدمة في فرع',
  DoctorProfile: 'طبيب', DOCTOR_PROFILE: 'طبيب',
  Specialty: 'تخصص', SPECIALTY: 'تخصص',
  DirectoryListing: 'مكان في الدليل', DIRECTORY_LISTING: 'مكان في الدليل',
  Booking: 'حجز', BOOKING: 'حجز',
  User: 'مستخدم', USER: 'مستخدم',
  PlatformAdmin: 'إدارة المنصة', PLATFORM: 'المنصة',
  Village: 'قرية', District: 'مركز', Governorate: 'محافظة',
  AdSlot: 'مساحة إعلان', InboundMessage: 'رسالة', OrganizationMembership: 'عضو فريق',
  FacilitySubmission: 'طلب تعديل صفحة', ScheduleRule: 'جدول عمل', ScheduleException: 'إجازة أو استثناء',
  HomepageSettings: 'الصفحة الرئيسية', HomeBlock: 'بلوك الرئيسية', FeatureSwitch: 'مفتاح ميزة',
  Announcement: 'إعلان', SiteContactSettings: 'بيانات التواصل', GrowthCard: 'كارت نمو',
  // The tables the panel's own screens and the doctor and patient screens write to. They were reaching the log
  // untranslated, so the owner read «تعديل ReportSettings» in the middle of an Arabic sentence.
  ReportSettings: 'تقارير المؤسسة', SiteAppearanceSettings: 'شكل الموقع', SiteNavSettings: 'روابط الناف بار',
  FacilityItem: 'عنصر في صفحة المنشأة', FacilityOffer: 'عرض في صفحة المنشأة', BranchPhoto: 'صورة فرع',
  PatientAccount: 'حساب مريض', VisitNote: 'ملاحظة زيارة', VisitReview: 'تقييم زيارة',
  WaitlistEntry: 'قايمة انتظار', AuditLog: 'سطر في السجل',
};

/** What the thing is, in the owner's words. An unknown table name is shown as it is rather than hidden. */
export function auditEntityAr(entityType: string): string {
  return ENTITY_AR[entityType] ?? entityType;
}

/**
 * The actions worth their own sentence. The rest are built from their two halves below, so a new action added to the
 * API reads sensibly without a change here.
 */
const ACTION_AR: Record<string, string> = {
  ORGANIZATION_CREATED: 'إنشاء منشأة', ORGANIZATION_UPDATED: 'تعديل بيانات منشأة', ORGANIZATION_DELETED: 'حذف منشأة',
  ORGANIZATION_PROFILE_UPDATED: 'تعديل ملف منشأة', ORGANIZATION_VERIFIED: 'توثيق منشأة', ORGANIZATION_REJECTED: 'رفض منشأة',
  ORGANIZATION_SUSPENDED: 'إيقاف منشأة', ORGANIZATION_STATUS_VERIFIED: 'توثيق منشأة', ORGANIZATION_STATUS_REJECTED: 'رفض منشأة',
  ORGANIZATION_STATUS_SUSPENDED: 'إيقاف منشأة', ORGANIZATION_STATUS_UNVERIFIED: 'إرجاع منشأة لقيد المراجعة',
  ORGANIZATION_BOOKING_ACCEPTANCE_UPDATED: 'تغيير طريقة استقبال الحجوزات',
  CLINIC_SELF_SIGNUP: 'عيادة سجّلت بنفسها',
  BRANCH_CREATED: 'إضافة فرع', BRANCH_UPDATED: 'تعديل فرع', BRANCH_DELETED: 'حذف فرع',
  BRANCH_ACTIVATED: 'تفعيل فرع', BRANCH_DEACTIVATED: 'إيقاف فرع',
  BRANCH_PROFILE_UPDATED: 'تعديل بيانات فرع', BRANCH_HOURS_UPDATED: 'تعديل مواعيد فرع',
  MEDICAL_SERVICE_CREATED: 'إضافة خدمة', MEDICAL_SERVICE_UPDATED: 'تعديل خدمة', MEDICAL_SERVICE_DELETED: 'حذف خدمة',
  BRANCH_SERVICE_CREATED: 'إضافة خدمة لفرع', BRANCH_SERVICE_CREATED_INACTIVE: 'إضافة خدمة لفرع (مقفولة)',
  BRANCH_SERVICE_UPDATED: 'تعديل خدمة في فرع', BRANCH_SERVICE_DELETED: 'حذف خدمة من فرع',
  BRANCH_SERVICE_ACTIVATED: 'تفعيل خدمة', BRANCH_SERVICE_DEACTIVATED: 'إيقاف خدمة',
  DOCTOR_CREATED: 'إضافة طبيب', DOCTOR_PROFILE_CREATED: 'إضافة طبيب', DOCTOR_UPDATED: 'تعديل طبيب',
  DOCTOR_PUBLIC_PROFILE_UPDATED: 'تعديل صفحة الطبيب للمرضى',
  DOCTOR_BIO_UPDATED: 'تعديل نبذة طبيب', DOCTOR_DELETED: 'حذف طبيب', DOCTOR_VERIFIED: 'توثيق طبيب',
  DOCTOR_REJECTED: 'رفض طبيب', DOCTOR_SUSPENDED: 'إيقاف طبيب', DOCTOR_LINKED: 'ربط طبيب بفرع', DOCTOR_UNLINKED: 'فك ربط طبيب',
  SPECIALTY_CREATED: 'إضافة تخصص', SPECIALTY_UPDATED: 'تعديل تخصص', SPECIALTY_DELETED: 'حذف تخصص', SPECIALTY_REORDERED: 'ترتيب التخصصات',
  DIRECTORY_LISTING_CREATED: 'إضافة مكان', DIRECTORY_LISTING_UPDATED: 'تعديل مكان', DIRECTORY_LISTING_DELETED: 'حذف مكان',
  DIRECTORY_LISTING_VERIFIED: 'توثيق مكان', DIRECTORY_LISTING_REJECTED: 'رفض مكان', DIRECTORY_LISTING_SUSPENDED: 'إخفاء مكان',
  DIRECTORY_LISTING_ACTIVATED: 'ظهور المكان على الموقع', DIRECTORY_LISTING_DEACTIVATED: 'إخفاء المكان من الموقع',
  DIRECTORY_CLAIM_SUBMITTED: 'طلب استلام صفحة', DIRECTORY_CLAIM_APPROVED: 'قبول طلب استلام', DIRECTORY_CLAIM_REJECTED: 'رفض طلب استلام',
  USER_STATUS_ACTIVE: 'تفعيل حساب', USER_STATUS_SUSPENDED: 'إيقاف حساب', USER_ACCOUNT_DELETED: 'حذف حساب',
  USER_PASSWORD_SET: 'تغيير كلمة مرور حساب', USER_UPDATED: 'تعديل حساب',
  BOOKING_CREATED: 'حجز جديد', BOOKING_CONFIRMED: 'تأكيد حجز', BOOKING_CANCELLED: 'إلغاء حجز', BOOKING_COMPLETED: 'إتمام زيارة',
  BOOKING_NO_SHOW: 'تسجيل عدم حضور', BOOKING_RESCHEDULED: 'تغيير ميعاد حجز', BOOKING_EXPIRED: 'انتهاء حجز غير مؤكد',
  BOOKING_DELETED: 'حذف حجز', BOOKING_DOCTOR_ASSIGNED: 'تحويل حجز لدكتور', BOOKINGS_DAY_VIEWED: 'عرض حجوزات يوم', BOOKINGS_ADMIN_VIEWED: 'عرض الحجوزات', ANALYTICS_VIEWED: 'عرض الإحصائيات',
  VISIT_REVIEW_CREATED: 'تقييم زيارة', VISIT_REVIEW_REPLIED: 'رد على تقييم', VISIT_REVIEW_HIDDEN: 'إخفاء تقييم', VISIT_REVIEW_UNHIDDEN: 'إرجاع تقييم', DOCTOR_PHOTO_UPDATED: 'تغيير صورة طبيب',
  HOURLY_REPORT_VIEWED: 'عرض تقرير الساعات',
  PAYMENT_ACCOUNT_SET: 'ضبط حساب دفع', PAYMENT_ACCOUNT_REMOVED: 'إزالة حساب دفع', PAYMENT_DESTINATION_SET: 'تغيير جهة التحويل',
  PAYMENT_PAID: 'دفع أونلاين مكتمل', PAYMENT_REFUND_DUE: 'دفع محتاج استرداد', ONLINE_PAYMENT_SETTING_CHANGED: 'تغيير إعداد الدفع الأونلاين',
  HOMEPAGE_UPDATED: 'تعديل الصفحة الرئيسية', SITE_CONTACT_UPDATED: 'تعديل بيانات التواصل',
  INBOUND_MESSAGE_STATUS: 'تغيير حالة رسالة', INBOUND_MESSAGE_NOTE: 'ملاحظة على رسالة', INBOUND_MESSAGE_DELETED: 'حذف رسالة',
  FACILITY_SUBMISSION_SENT: 'طلب تعديل من منشأة', FACILITY_SUBMISSION_APPROVED: 'قبول تعديل صفحة',
  FACILITY_SUBMISSION_REJECTED: 'رفض تعديل صفحة', FACILITY_SUBMISSION_CORRECTED: 'تعديل على طلب تعديل',
  SCHEDULE_RULE_CREATED: 'إضافة جدول عمل', SCHEDULE_RULE_DEACTIVATED: 'إيقاف جدول عمل', SCHEDULE_EXCEPTION_SET: 'تسجيل إجازة أو استثناء',
  AVAILABILITY_SLOTS_GENERATED: 'توليد مواعيد متاحة',
  ADMIN_TOTP_ENABLED: 'تشغيل التحقق بخطوتين', ADMIN_TOTP_DISABLED: 'إيقاف التحقق بخطوتين',
  ADMIN_TOTP_ENROLMENT_STARTED: 'بدء تسجيل التحقق بخطوتين', ADMIN_RECOVERY_CODES_REGENERATED: 'توليد أكواد استرجاع جديدة',
  ADMIN_RECOVERY_CODE_USED: 'استخدام كود استرجاع', ADMIN_PROFILE_UPDATED: 'تعديل بيانات حساب الإدارة',
  MANAGE_TOKEN_REISSUED: 'إعادة إصدار رمز إدارة الحجز',
  VISIT_NOTE_SAVED: 'حفظ ملاحظة زيارة', VISIT_NOTE_CLEARED: 'مسح ملاحظة زيارة',
  BOOKING_CHECKED_IN: 'تسجيل وصول المريض',
  PATIENT_ACCOUNT_VERIFIED: 'توثيق حساب مريض', PATIENT_ACCOUNT_UNVERIFIED: 'إلغاء توثيق حساب مريض',
  PATIENT_ACCOUNT_PASSWORD_RESET: 'إعادة تعيين كلمة مرور حساب مريض', PATIENT_ACCOUNT_DELETED: 'حذف حساب مريض',
  REPORT_SWITCHES_UPDATED: 'تعديل التقارير اللي تظهر للمؤسسات',
  ORG_REPORT_SWITCHES_UPDATED: 'تعديل التقارير اللي تظهر لمؤسسة',
  ORG_REPORT_LOCKS_UPDATED: 'قفل تقارير مؤسسة',
  SITE_APPEARANCE_UPDATED: 'تعديل شكل الموقع', SITE_NAV_UPDATED: 'تعديل روابط الناف بار',
  BRANCH_PHOTO_ADDED: 'إضافة صورة فرع', BRANCH_PHOTO_COVER_SET: 'اختيار صورة الغلاف',
  BRANCH_PHOTO_DELETED: 'حذف صورة فرع',
  DIRECTORY_LISTING_HIDDEN_WITH_FACILITY: 'إخفاء مكان مع منشأته',
  DIRECTORY_LISTING_HOURS_UPDATED: 'تعديل مواعيد مكان', DIRECTORY_LISTING_LINKED: 'ربط مكان بمنشأة',
  DIRECTORY_LISTING_UNLINKED: 'فك ربط مكان بمنشأة',
  WAITLIST_HOLD_RELEASED: 'تحرير ميعاد محجوز مؤقتًا', WAITLIST_SLOT_HANDED_OVER: 'تسليم ميعاد لصاحب القايمة',
  FACILITY_ITEM_CREATED: 'إضافة عنصر في صفحة المنشأة', FACILITY_ITEM_UPDATED: 'تعديل عنصر في صفحة المنشأة',
  FACILITY_ITEM_DELETED: 'حذف عنصر من صفحة المنشأة', FACILITY_OFFER_CREATED: 'إضافة عرض في صفحة المنشأة',
  FACILITY_OFFER_UPDATED: 'تعديل عرض في صفحة المنشأة', FACILITY_OFFER_DELETED: 'حذف عرض من صفحة المنشأة',
  ADMIN_PASSWORD_CHANGED: 'تغيير كلمة مرور حساب الإدارة',
};

/** The verb in the last part of an action code, and the thing in the rest of it. */
const VERB_AR: Record<string, string> = {
  CREATED: 'إضافة', UPDATED: 'تعديل', DELETED: 'حذف', VERIFIED: 'توثيق', REJECTED: 'رفض', SUSPENDED: 'إيقاف',
  ACTIVATED: 'تفعيل', DEACTIVATED: 'إيقاف', CONFIRMED: 'تأكيد', CANCELLED: 'إلغاء', COMPLETED: 'إتمام',
  EXPIRED: 'انتهاء', RESCHEDULED: 'تغيير ميعاد', LINKED: 'ربط', UNLINKED: 'فك ربط', REORDERED: 'ترتيب',
  VIEWED: 'عرض', SET: 'ضبط', REMOVED: 'إزالة', GENERATED: 'توليد', STARTED: 'بدء', USED: 'استخدام',
  REGENERATED: 'توليد جديد لـ', SENT: 'إرسال', APPROVED: 'قبول', CORRECTED: 'تعديل', NOTE: 'ملاحظة على',
  STATUS: 'تغيير حالة', CHANGED: 'تغيير', SAVED: 'حفظ', CLEARED: 'مسح', RELEASED: 'تحرير',
  HANDED_OVER: 'تسليم', HIDDEN: 'إخفاء', LOCKED: 'قفل',
};

const NOUN_AR: Record<string, string> = {
  ORGANIZATION: 'منشأة', BRANCH: 'فرع', DOCTOR: 'طبيب', USER: 'حساب', BOOKING: 'حجز', PAYMENT: 'دفع',
  SPECIALTY: 'تخصص', DIRECTORY_LISTING: 'مكان', DIRECTORY_CLAIM: 'طلب استلام', FACILITY_SUBMISSION: 'طلب تعديل صفحة',
  INBOUND_MESSAGE: 'رسالة', SCHEDULE_RULE: 'جدول عمل', SCHEDULE_EXCEPTION: 'استثناء', ADMIN: 'حساب الإدارة',
  MEDICAL_SERVICE: 'خدمة', BRANCH_SERVICE: 'خدمة في فرع', HOMEPAGE: 'الصفحة الرئيسية', SITE_CONTACT: 'بيانات التواصل',
  ANNOUNCEMENT: 'إعلان', FEATURE: 'ميزة', AVAILABILITY_SLOTS: 'مواعيد متاحة',
  VILLAGE: 'قرية', DISTRICT: 'مركز', GOVERNORATE: 'محافظة', PATIENT_ACCOUNT: 'حساب مريض',
  VISIT_NOTE: 'ملاحظة زيارة', VISIT_REVIEW: 'تقييم زيارة', FACILITY_ITEM: 'عنصر في صفحة المنشأة',
  FACILITY_OFFER: 'عرض في صفحة المنشأة', BRANCH_PHOTO: 'صورة فرع', SITE_APPEARANCE: 'شكل الموقع',
  SITE_NAV: 'روابط الناف بار', REPORT: 'تقارير المؤسسة', ORG_REPORT: 'تقارير المؤسسة',
  WAITLIST: 'قايمة انتظار', ORG_REPORT_LOCKS: 'إعداد تقارير المؤسسة',
};

/**
 * What happened, in Arabic. The code is kept beside it in the detail view, so a row that reads oddly can still be
 * traced back to the line that wrote it.
 */
export function auditActionAr(action: string): string {
  const exact = ACTION_AR[action];
  if (exact) return exact;
  const parts = action.split('_').filter(Boolean);
  const verb = VERB_AR[parts[parts.length - 1] ?? ''];
  const noun = NOUN_AR[parts.slice(0, -1).join('_')] ?? NOUN_AR[parts[0] ?? ''];
  if (verb && noun) return `${verb} ${noun}`;
  if (verb) return verb;
  return action;
}

/** The metadata keys that show up often enough to deserve Arabic. Anything else is shown as the code it is. */
const FIELD_AR: Record<string, string> = {
  platformAdminId: 'رقم حساب الإدارة', adminId: 'رقم حساب الإدارة', previousStatus: 'الحالة قبل', newStatus: 'الحالة بعد',
  previousPublished: 'ظاهر أونلاين قبل', newPublished: 'ظاهر أونلاين بعد', isPublished: 'ظاهر أونلاين',
  changes: 'اللي اتغير', fields: 'الحقول اللي اتغيرت', name: 'الاسم', nameAr: 'الاسم', fullName: 'الاسم',
  type: 'النوع', status: 'الحالة', reason: 'السبب', organizationId: 'رقم المنشأة', branchId: 'رقم الفرع',
  branchesRemoved: 'فروع اتمسحت', withBranch: 'بفرع', withOwner: 'بحساب مالك', withLogin: 'بحساب دخول',
  serviceId: 'رقم الخدمة', medicalServiceId: 'رقم الخدمة', doctorId: 'رقم الطبيب', listingName: 'اسم المكان',
  count: 'العدد', source: 'المصدر', clientApp: 'التطبيق', date: 'اليوم', days: 'عدد الأيام', from: 'من', to: 'لحد',
  by: 'بواسطة', provider: 'مزوّد الدفع', destination: 'جهة التحويل', enabled: 'مفعّل', blocks: 'عدد الفترات',
  bookingId: 'رقم الحجز', paymentId: 'رقم الدفع', decision: 'القرار', note: 'ملاحظة', phone: 'التليفون',
  previousName: 'الاسم قبل', email: 'الإيميل', role: 'الدور', branchName: 'الفرع', titleAr: 'العنوان',
  branch: 'الفرع', clinic: 'العيادة', service: 'الخدمة', createdAt: 'اتعمل في', appointmentAt: 'الميعاد',
  patientName: 'اسم المريض', patientPhone: 'تليفون المريض', publicReference: 'رقم الحجز',
  bookings: 'عدد الحجوزات', items: 'عدد العناصر', rows: 'عدد السطور', total: 'الإجمالي', channel: 'القناة',
  adminEmail: 'إيميل الإدارة', userId: 'رقم الحساب', deviceId: 'الجهاز', ip: 'عنوان الشبكة',
};

export function auditFieldAr(key: string): string {
  return FIELD_AR[key] ?? key;
}
