/**
 * What a refused request says, in the reader's language.
 *
 * The API names the refusal with a stable code and carries the values the sentence needs, so the words live here and
 * the screen writes them in the language the visitor chose. The API keeps its own English message for the logs and for
 * the integration tests; nothing on a screen reads it when a code is present.
 *
 * One list for the site and the app: both read this file, so a message cannot be Arabic on one and English on the other.
 * A code with no entry falls through to the API's own message, which is the only English a screen may show, and only
 * until that code is added here.
 */

export type ErrorLang = 'ar' | 'en';
export type ErrorParams = Record<string, unknown>;
type Entry = { ar: string; en: string };

/** Every refusal the site or the app can show, by code. */
export const API_ERRORS: Record<string, Entry> = {
  // ---- the booking the patient makes ----
  CONSENT_REQUIRED: {
    ar: 'لازم توافق على ملخص البيانات قبل الحجز.',
    en: 'You need to agree to the booking notice before booking.',
  },
  CONSENT_VERSION_MISMATCH: {
    ar: 'نص الموافقة اتحدث. اقرأ النص الجديد ووافق عليه من جديد.',
    en: 'The booking notice changed. Read the current text and agree again.',
  },
  BOOKING_SLOT_REQUIRED: {
    ar: 'اختار الميعاد الأول.',
    en: 'Choose a time first.',
  },
  BOOKING_SLOT_NOT_ALLOWED: {
    ar: 'طلب الحجز مش بيحجز ميعاد. ابعت الوقت اللي يناسبك.',
    en: 'A request booking does not reserve a time. Send the time you prefer.',
  },
  BOOKING_PREFERRED_TIME_REQUIRED: {
    ar: 'اكتب الوقت اللي يناسبك.',
    en: 'Send the time that suits you.',
  },
  BOOKING_PREFERRED_TIME_PAST: {
    ar: 'الوقت اللي اخترته عدّى. اختار وقت جاي.',
    en: 'That time has passed. Choose a time in the future.',
  },
  BOOKING_PREFERRED_TIME_TOO_FAR: {
    ar: 'الوقت اللي اخترته بعيد. أقصى مدة {days} يوم.',
    en: 'That time is too far ahead. The limit is {days} days.',
  },
  BOOKING_TOO_MANY_FOR_PHONE: {
    ar: 'حجوزات كتير على الرقم ده. كلم العيادة مباشرة.',
    en: 'Too many bookings for this phone number. Contact the clinic directly.',
  },
  BOOKING_SERVICE_UNAVAILABLE: {
    ar: 'الخدمة دي مش متاحة للحجز من الموقع.',
    en: 'This service is not available for online booking.',
  },
  BOOKING_SERVICE_CONTACT_ONLY: {
    ar: 'الخدمة دي بتتحجز بالتواصل مع العيادة، مش من الموقع.',
    en: 'This service is booked by contacting the clinic, not online.',
  },
  BOOKING_SERVICE_MODE_ONLY: {
    ar: 'الخدمة دي بتاخد نوع حجز واحد بس، مش النوع المطلوب.',
    en: 'This service accepts one kind of booking only.',
  },
  BOOKING_SLOT_TAKEN: {
    ar: 'الميعاد ده اتحجز. اختار ميعاد تاني.',
    en: 'That time was taken. Choose another one.',
  },
  ONLINE_PAYMENT_UNAVAILABLE: {
    ar: 'الدفع الأونلاين مش متاح للخدمة دي. اختار الدفع كاش في العيادة.',
    en: 'Online payment is not available for this service. Choose cash at the clinic.',
  },
  BOOKING_ONLY_PENDING_CONFIRMABLE: {
    ar: 'طلبات الحجز اللي تحت المراجعة بس هي اللي تتأكد.',
    en: 'Only pending request bookings can be confirmed.',
  },
  BOOKING_CONCURRENT_CHANGE: {
    ar: 'الحجز اتغير في نفس اللحظة. حدّث الصفحة وجرّب تاني.',
    en: 'The booking changed at the same moment. Reload and try again.',
  },
  BOOKING_ONLY_CONFIRMED_CLOSABLE: {
    ar: 'الحجز لازم يكون مؤكد عشان يتقفل.',
    en: 'Only a confirmed booking can be closed.',
  },
  BOOKING_VISIT_NOT_STARTED: {
    ar: 'الزيارة لسه ما بدأتش.',
    en: 'The visit has not started yet.',
  },
  BOOKING_ONLY_CONFIRMED_CHECKIN: {
    ar: 'الحجز لازم يكون مؤكد عشان يتسجل وصول.',
    en: 'Only a confirmed booking can be checked in.',
  },
  BOOKING_ONLY_CONFIRMED_RESCHEDULE: {
    ar: 'الحجز لازم يكون مؤكد عشان يتغير ميعاده.',
    en: 'Only a confirmed booking can be rescheduled.',
  },
  BOOKING_NO_ALLOCATED_SLOT: {
    ar: 'الحجز ده مالوش ميعاد محدد.',
    en: 'This booking has no allocated time.',
  },
  BOOKING_SAME_SLOT: {
    ar: 'الميعاد الجديد لازم يختلف عن الحالي.',
    en: 'The new time must differ from the current one.',
  },
  BOOKING_TOKEN_NOT_REISSUABLE: {
    ar: 'الرابط بيتجدد للحجوزات النشطة بس.',
    en: 'The link can only be renewed for active bookings.',
  },
  BOOKING_REFERENCE_MISMATCH: {
    ar: 'رقم الحجز اللي كتبته مش مطابق.',
    en: 'The booking reference does not match.',
  },
  BOOKING_STATUS_NOT_CANCELLABLE: {
    ar: 'الحجز في حالته دي ما ينفعش يتلغي.',
    en: 'A booking in this status cannot be cancelled.',
  },
  BOOKING_DAY_KEY_INVALID: {
    ar: 'اليوم المطلوب غير صحيح.',
    en: 'The requested day is not valid.',
  },
  BOOKING_PHONE_REQUIRED: {
    ar: 'لازم تكتب رقم الموبايل.',
    en: 'A phone number is required.',
  },
  BOOKING_NAME_REQUIRED: {
    ar: 'لازم تكتب الاسم.',
    en: 'A name is required.',
  },
  BOOKING_SERVICE_INACTIVE: {
    ar: 'الخدمة دي مش متاحة دلوقتي.',
    en: 'This service is not available now.',
  },
  BOOKING_SLOT_RELEASE_FAILED: {
    ar: 'مقدرناش نفضي الميعاد بأمان. جرّب تاني.',
    en: 'The time could not be released safely. Try again.',
  },
  TOO_LATE_TO_CHANGE: {
    ar: 'الإلغاء أو تغيير الميعاد من الموقع بيقفل قبل الزيارة بـ {hours} ساعة. تواصل مع العيادة.',
    en: 'Cancelling or rescheduling online closes {hours} hours before the visit. Contact the clinic.',
  },
  VISIT_NOT_FINISHED: {
    ar: 'الزيارة لسه ما خلصتش.',
    en: 'The visit has not finished yet.',
  },
  ALREADY_REVIEWED: {
    ar: 'الزيارة دي اتقيّمت قبل كده.',
    en: 'This visit already has a review.',
  },
  BOOKING_MANAGE_CREDENTIALS_INVALID: {
    ar: 'رقم الحجز أو رمز الإدارة غلط، أو انتهت صلاحيته. راجعهم وجرّب تاني.',
    en: 'The booking reference or management code is wrong or expired.',
  },
  BOOKING_PHONE_FORMAT: {
    ar: 'اكتب رقم دولي أو موبايل مصري.',
    en: 'Use an international number or an Egyptian mobile number.',
  },
  BOOKING_IDEMPOTENCY_KEY_INVALID: {
    ar: 'الطلب اتبعت بشكل غير صحيح. حدّث الصفحة وجرّب تاني.',
    en: 'The request was not formed correctly. Reload and try again.',
  },
  BOOKING_INVALID_DATE: {
    ar: 'التاريخ غير صحيح.',
    en: 'The date is not valid.',
  },
  BOOKING_UNKNOWN_STATUS: {
    ar: 'حالة الحجز غير معروفة.',
    en: 'Unknown booking status.',
  },
  BOOKING_INVALID_ORGANIZATION: {
    ar: 'المنشأة غير صحيحة.',
    en: 'The facility is not valid.',
  },
  BOOKING_INVALID_BRANCH: {
    ar: 'الفرع غير صحيح.',
    en: 'The branch is not valid.',
  },
  BOOKING_NOT_FOUND: {
    ar: 'الحجز مش موجود.',
    en: 'Booking not found.',
  },
  BOOKING_NOT_IN_BRANCH: {
    ar: 'الحجز مش موجود في الفرع ده.',
    en: 'Booking not found in this branch.',
  },
  BOOKING_SERVICE_NOT_FOUND: {
    ar: 'الخدمة مش موجودة.',
    en: 'Service not found.',
  },
  BOOKING_SERVICE_NOT_IN_BRANCH: {
    ar: 'الخدمة مش موجودة في الفرع ده.',
    en: 'Service not found in this branch.',
  },
  BOOKING_BRANCH_NOT_FOUND: {
    ar: 'الفرع مش موجود.',
    en: 'Branch not found.',
  },
  BOOKING_DOCTOR_NOT_IN_BRANCH: {
    ar: 'الطبيب ده مش بيعمل في الفرع ده.',
    en: 'This doctor does not work in this branch.',
  },
  BOOKING_DOCTOR_BUSY: {
    ar: 'عند الطبيب مريض في الوقت ده بالفعل.',
    en: 'This doctor already has a patient at that time.',
  },
  BOOKING_VISIT_LOG_OFF: {
    ar: 'سجل الزيارات مقفول.',
    en: 'The visit log is off.',
  },
  BOOKING_PRICE_REQUIRED_FOR_ONLINE: {
    ar: 'حدد السعر واتأكد منه قبل ما تشغّل الدفع الأونلاين.',
    en: 'Set and verify the price before turning on online payment.',
  },

  // ---- the phone code that guards a booking ----
  OTP_TOO_MANY_REQUESTS: {
    ar: 'طلبات كود كتير. استنى شوية وجرّب تاني.',
    en: 'Too many code requests. Wait a moment and try again.',
  },
  OTP_SEND_FAILED: {
    ar: 'مقدرناش نبعت الكود. جرّب بعد شوية.',
    en: 'The code could not be sent. Try again shortly.',
  },
  OTP_INVALID_CODE: {
    ar: 'الكود مش صح أو انتهى. اطلب كود جديد.',
    en: 'The code is wrong or expired. Ask for a new one.',
  },
  OTP_TOKEN_REQUIRED: {
    ar: 'أكد رقم الموبايل الأول.',
    en: 'Verify the phone number first.',
  },
  OTP_TOKEN_USED: {
    ar: 'تأكيد الموبايل انتهى أو اتستخدم. اعمله من جديد.',
    en: 'The phone verification is expired or already used. Do it again.',
  },
  TELEGRAM_NOT_LINKED: {
    ar: 'افتح بوت تليجرام وشارك رقمك الأول، وبعدها اطلب الكود تاني.',
    en: 'Open the Telegram bot and share your number first, then ask for the code again.',
  },
  RECIPIENT_NOT_REACHABLE: {
    ar: 'مقدرناش نوصل للرقم ده. اتأكد منه وجرّب تاني.',
    en: 'That number could not be reached. Check it and try again.',
  },

  SPECIALTY_NAME_LOOKS_LIKE_CODE: {
    ar: 'اسم التخصص لازم يكون كلام واضح، مش كود. اكتب الاسم اللي المريض يقراه.',
    en: 'A specialty name must be readable words, not a code.',
  },

  // ---- the patient's own account ----
  PATIENT_ACCOUNTS_OFF: {
    ar: 'حسابات المرضى متقفلة دلوقتي.',
    en: 'Patient accounts are off right now.',
  },
  PATIENT_NOT_FOUND: {
    ar: 'حساب المريض مش موجود.',
    en: 'Patient account not found.',
  },

  // ---- messages sent from the contact and partner forms ----
  INBOUND_MESSAGE_NOT_FOUND: {
    ar: 'الرسالة مش موجودة.',
    en: 'Message not found.',
  },
  INBOUND_TRACKING_MISMATCH: {
    ar: 'رقم المتابعة مش مطابق، ومفيش حاجة اتمسحت.',
    en: 'The tracking number does not match. Nothing was deleted.',
  },

  // ---- codes the panel and the clinic pages already read ----
  SOLE_OWNER: {
    ar: 'العيادة محتاجة مالك نشط واحد على الأقل.',
    en: 'The clinic needs at least one active owner.',
  },
  SOLE_OWNER_WITH_LIVE_BOOKINGS: {
    ar: 'صاحب الحساب ده عنده حجوزات شغالة، فما ينفعش يتشال دلوقتي.',
    en: 'This owner has live bookings and cannot be removed now.',
  },
  ADMIN_ONLY: {
    ar: 'الحاجة دي لحساب الإدارة بس.',
    en: 'Only the platform administrator can do this.',
  },
  PAYMENT_PROVIDER_ERROR: {
    ar: 'بوابة الدفع ما ردتش صح. جرّب تاني، أو ادفع كاش في العيادة.',
    en: 'The payment provider did not answer properly. Try again, or pay cash at the clinic.',
  },
  PAYMENT_MODE_OFF: {
    ar: 'الدفع الأونلاين مقفول على السيرفر ده.',
    en: 'Online payment is off on this server.',
  },
  PLATFORM_ACCOUNT_NOT_CONFIGURED: {
    ar: 'حساب الدفع بتاع المنصة مش متضبط.',
    en: 'The platform payment account is not configured.',
  },
  DATABASE_DOWN: {
    ar: 'قاعدة البيانات مش متاحة دلوقتي.',
    en: 'The database is not reachable right now.',
  },
  NO_MESSAGING_CHANNEL: {
    ar: 'مفيش قناة رسائل متضبطة.',
    en: 'No messaging channel is configured.',
  },
  OUTBOX_FAILED: {
    ar: 'فيه رسائل فشلت في الإرسال.',
    en: 'Some messages failed to send.',
  },
  OUTBOX_DEAD: {
    ar: 'فيه رسائل وقفت ومش هتتبعت لوحدها.',
    en: 'Some messages are stuck and will not be sent on their own.',
  },
  NO_PUSH_DEVICES: {
    ar: 'مفيش جهاز متسجل للتنبيهات.',
    en: 'No device is registered for alerts.',
  },
  DIGEST_MISSING: {
    ar: 'التقرير اليومي ما اتبعتش.',
    en: 'The daily report was not sent.',
  },
  // ---- the clinic, its branches and its team ----
  ORG_NOT_FOUND: {
    ar: 'المنشأة مش موجودة.',
    en: 'Organization not found.',
  },
  ORG_BRANCH_NOT_FOUND: {
    ar: 'الفرع مش تابع للمنشأة دي.',
    en: 'Branch not found in this organization.',
  },
  ORG_UNKNOWN_BRANCH: {
    ar: 'الفرع غير معروف.',
    en: 'Unknown branch.',
  },
  ORG_UNKNOWN_VILLAGE: {
    ar: 'القرية غير معروفة.',
    en: 'Unknown village.',
  },
  ORG_SERVICE_NOT_IN_BRANCH: {
    ar: 'الخدمة مش موجودة في الفرع ده.',
    en: 'Service not found in this branch.',
  },
  ORG_SERVICE_UNAVAILABLE: {
    ar: 'الخدمة الطبية مش متاحة.',
    en: 'The medical service is unavailable.',
  },
  ORG_CHOOSE_SERVICE: {
    ar: 'اختار خدمة أو اكتب اسمها.',
    en: 'Choose a service or type its name.',
  },
  ORG_SPECIALTIES_MISSING: {
    ar: 'فيه تخصص أو أكتر مش موجود.',
    en: 'One or more specialties do not exist.',
  },
  ORG_DOCTOR_NOT_IN_BRANCH: {
    ar: 'الطبيب مش مربوط بالفرع ده.',
    en: 'The doctor is not linked to this branch.',
  },
  ORG_LOCATION_PAIR: {
    ar: 'ابعت خط الطول والعرض مع بعض، أو امسح الاتنين.',
    en: 'Send latitude and longitude together, or clear both.',
  },
  ORG_ADDRESS_TOO_SHORT: {
    ar: 'العنوان لازم يكون حرفين على الأقل.',
    en: 'The address must be at least 2 characters.',
  },
  ORG_HOURS_CLOSE_AFTER_OPEN: {
    ar: 'مواعيد {opensAt} إلى {closesAt} لازم تقفل بعد ما تفتح.',
    en: 'The hours {opensAt} to {closesAt} must close after they open.',
  },
  ORG_HOURS_DUPLICATE: {
    ar: 'نفس وقت الفتح اتبعت مرتين في نفس اليوم.',
    en: 'The same opening time was sent twice for one day.',
  },
  ORG_NOT_MEMBER: {
    ar: 'انت مش عضو في المنشأة دي.',
    en: 'You are not a member of this organization.',
  },
  ORG_ONLY_OWNER_ADDS_MANAGER: {
    ar: 'المالك بس هو اللي يضيف مدير.',
    en: 'Only the owner can add a manager.',
  },
  ORG_ONLY_OWNER_CHANGES_MANAGER: {
    ar: 'المالك بس هو اللي يعدل صلاحيات المدير.',
    en: 'Only the owner can change a manager’s access.',
  },
  ORG_ONLY_OWNER_CHANGES_OWNER: {
    ar: 'المالك بس هو اللي يعدل صلاحيات المالك.',
    en: 'Only the owner can change the owner’s access.',
  },
  ORG_CANNOT_CHANGE_OWN_ACCESS: {
    ar: 'مش مسموح تعدل صلاحياتك انت.',
    en: 'You cannot change your own access.',
  },
  ORG_NEEDS_OWNER: {
    ar: 'العيادة محتاجة مالك نشط واحد على الأقل.',
    en: 'The clinic needs at least one active owner.',
  },
  ORG_NEW_ACCOUNT_FIELDS: {
    ar: 'الحساب الجديد محتاج اسم وكلمة مرور مؤقتة.',
    en: 'A new account needs a name and a temporary password.',
  },
  ORG_ALREADY_MEMBER: {
    ar: 'العضو موجود بالفعل في العيادة دي.',
    en: 'Already a member of this clinic.',
  },
  ORG_MEMBER_NOT_FOUND: {
    ar: 'العضو مش موجود في العيادة دي.',
    en: 'Member not found in this clinic.',
  },

  // ---- a clinic that signs itself up ----
  SIGNUP_INVALID_EMAIL: {
    ar: 'الإيميل غير صحيح.',
    en: 'The email is not valid.',
  },
  SIGNUP_WEAK_PASSWORD: {
    ar: 'كلمة المرور لازم فيها حروف وأرقام.',
    en: 'The password must mix letters and digits.',
  },
  SIGNUP_UNKNOWN_VILLAGE: {
    ar: 'اختار القرية من القايمة.',
    en: 'Choose a village from the list.',
  },
  SIGNUP_UNKNOWN_PLACE: {
    ar: 'المكان اللي بتحاول تستلمه مش موجود.',
    en: 'The place being claimed was not found.',
  },

  // ---- the doctor's own screens ----
  DOCTOR_PROFILE_MISSING: {
    ar: 'مفيش صفحة طبيب مربوطة بالحساب ده. كلم الإدارة.',
    en: 'No doctor profile is linked to this account.',
  },
  DOCTOR_VISIT_NOT_YOURS: {
    ar: 'الزيارة دي مش بتاعتك.',
    en: 'This visit is not yours.',
  },
  DOCTOR_REVIEW_NOT_YOURS: {
    ar: 'التقييم ده مش عنك.',
    en: 'This review is not about you.',
  },
  DOCTOR_REVIEW_NOT_FOUND: {
    ar: 'التقييم مش موجود.',
    en: 'Review not found.',
  },
  DOCTOR_NOTE_AFTER_VISIT: {
    ar: 'الملاحظة بتتكتب بعد ما الزيارة تخلص.',
    en: 'A note is written after the visit is completed.',
  },
  DOCTOR_SERVICE_NOT_YOURS: {
    ar: 'الخدمة دي مش مربوطة بحسابك.',
    en: 'This service is not attached to your account.',
  },
  DOCTOR_BOOKING_NOT_FOUND: {
    ar: 'الحجز مش موجود.',
    en: 'Booking not found.',
  },
  NOTHING_TO_UPDATE: {
    ar: 'مفيش حاجة اتغيرت.',
    en: 'Nothing to update.',
  },

  // ---- the schedule a clinic sets ----
  SCHEDULE_RANGE_OR_DATE: {
    ar: 'ابعت التاريخ، أو «من» و«إلى».',
    en: 'Send a date, or from and to.',
  },
  SCHEDULE_DURATION_REQUIRED: {
    ar: 'حدد مدة خدمة صحيحة قبل ما تضبط المواعيد.',
    en: 'Set a valid service duration before configuring a schedule.',
  },
  SCHEDULE_END_BEFORE_START: {
    ar: 'وقت النهاية لازم يكون بعد وقت البداية، والوردية الليلية تتقسم على يومين.',
    en: 'The end time must be after the start time; overnight shifts are split across days.',
  },
  SCHEDULE_EFFECTIVE_RANGE: {
    ar: 'تاريخ الانتهاء ما ينفعش يكون قبل تاريخ البداية.',
    en: 'The end date cannot be before the start date.',
  },
  SCHEDULE_RULE_OVERLAPS: {
    ar: 'القاعدة دي متداخلة مع قاعدة مواعيد شغالة.',
    en: 'This rule overlaps an active schedule rule.',
  },
  SCHEDULE_RULE_DUPLICATE: {
    ar: 'القاعدة دي مكررة أو متداخلة مع قاعدة شغالة.',
    en: 'This rule duplicates or overlaps an active rule.',
  },
  SCHEDULE_RULE_NOT_FOUND: {
    ar: 'قاعدة المواعيد مش موجودة.',
    en: 'Schedule rule not found.',
  },
  SCHEDULE_EXCEPTION_TIMES: {
    ar: 'الاستثناء المفتوح محتاج وقت بداية ووقت نهاية بعده.',
    en: 'An open exception needs a start time and a later end time.',
  },
  SCHEDULE_CLOSED_EXCEPTION_HOURS: {
    ar: 'الاستثناء المقفول ما ينفعش يكون فيه مواعيد عمل.',
    en: 'A closed exception cannot carry working hours.',
  },
  SCHEDULE_GENERATION_RANGE: {
    ar: 'مدى توليد المواعيد لازم يكون من يوم لـ ٦٠ يوم.',
    en: 'The generation range must be between 1 and 60 days.',
  },
  SCHEDULE_SLOT_LIMIT: {
    ar: 'عدد المواعيد المولّدة تعدى الحد الآمن (٥٠٠٠). قلّل المدى.',
    en: 'The generated slot count passes the 5,000 safety limit.',
  },
  SCHEDULE_DOCTOR_OVERLAP: {
    ar: 'الطبيب عنده مواعيد متداخلة في خدمة تانية.',
    en: 'This doctor already has an overlapping schedule in another service.',
  },
  SCHEDULE_QUERY_RANGE: {
    ar: 'مدى البحث عن المواعيد لازم يكون من يوم لـ ٣١ يوم.',
    en: 'The slot query range must be between 1 and 31 days.',
  },
  SCHEDULE_DATE_FORMAT: {
    ar: 'التاريخ لازم يكون بالشكل سنة-شهر-يوم.',
    en: 'The date must use the YYYY-MM-DD format.',
  },
  SCHEDULE_INVALID_DATE: {
    ar: 'التاريخ غير صحيح.',
    en: 'The calendar date is not valid.',
  },
  SCHEDULE_TIME_NOT_IN_ZONE: {
    ar: 'الوقت ده مش موجود في التوقيت المضبوط. اختار وقت تاني.',
    en: 'That local time does not exist in the configured timezone.',
  },

  // ---- the facility's own page: photos, items, offers ----
  FACILITY_BRANCH_NOT_FOUND: {
    ar: 'الفرع مش موجود.',
    en: 'Branch not found.',
  },
  FACILITY_INVALID_DATE: {
    ar: 'التاريخ غير صحيح.',
    en: 'The date is not valid.',
  },
  FACILITY_OFFER_END_BEFORE_START: {
    ar: 'العرض ما ينفعش يخلص قبل ما يبدأ.',
    en: 'An offer cannot end before it starts.',
  },
  FACILITY_ITEMS_LIMIT: {
    ar: 'صفحة المكان بتاخد {max} عنصر كحد أقصى.',
    en: 'A facility can keep up to {max} items.',
  },
  FACILITY_OFFERS_LIMIT: {
    ar: 'صفحة المكان بتاخد {max} عرض كحد أقصى.',
    en: 'A facility can keep up to {max} offers.',
  },
  FACILITY_PHOTOS_LIMIT: {
    ar: 'صفحة المكان بتاخد {max} صورة كحد أقصى.',
    en: 'A facility can keep up to {max} photos.',
  },
  FACILITY_ITEM_NOT_FOUND: {
    ar: 'العنصر مش موجود في الفرع ده.',
    en: 'Item not found in this branch.',
  },
  FACILITY_OFFER_NOT_FOUND: {
    ar: 'العرض مش موجود في الفرع ده.',
    en: 'Offer not found in this branch.',
  },
  FACILITY_PHOTO_NOT_FOUND: {
    ar: 'الصورة مش موجودة.',
    en: 'Photo not found.',
  },
  FACILITY_PHOTO_TYPE: {
    ar: 'الصور المسموحة JPG أو PNG أو WebP.',
    en: 'Only JPEG, PNG or WebP photos are accepted.',
  },
  FACILITY_PHOTO_TOO_LARGE: {
    ar: 'الصورة كبيرة، لازم تكون أقل من ١.٤ ميجا.',
    en: 'The photo is too large; it must be under 1.4 MB.',
  },
  FACILITY_PHOTO_BASE64: {
    ar: 'بيانات الصورة مش صحيحة. جرّب ترفعها تاني.',
    en: 'The photo data is not valid base64.',
  },
  FACILITY_PHOTO_EMPTY: {
    ar: 'ملف الصورة فاضي.',
    en: 'The photo data is empty.',
  },
  FACILITY_PHOTO_MISMATCH: {
    ar: 'بيانات الصورة مش مطابقة لنوعها.',
    en: 'The photo data does not match its type.',
  },

  // ---- the clinic's money ----
  PAYMENT_NO_PRICE: {
    ar: 'الخدمة دي مالها سعر محدد، فما ينفعش الدفع الأونلاين.',
    en: 'This service has no price, so online payment is not available.',
  },

  // ---- a change the clinic sends for review ----
  SUBMISSION_REVIEW_OFF: {
    ar: 'مراجعة صفحة المنشأة مقفولة، فالحفظ بيتم على طول.',
    en: 'Facility review is off; save the profile directly.',
  },
  SUBMISSION_NOTHING: {
    ar: 'مفيش حاجة تتبعت.',
    en: 'Nothing to submit.',
  },
};

/** The sentence for a code, with its values filled in, or null when the code is not known here yet. */
export function errorText(code: string | null | undefined, params: ErrorParams = {}, lang: ErrorLang = 'ar'): string | null {
  if (!code) return null;
  const entry = API_ERRORS[code];
  if (!entry) return null;
  const line = entry[lang] ?? entry.ar;
  return line.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = params[name];
    return value === undefined || value === null || value === '' ? whole : String(value);
  });
}

/** True when every placeholder in the sentence got a value, so the screen can show it instead of a half-filled line. */
export function errorTextIsComplete(text: string | null): boolean {
  return !!text && !/\{\w+\}/.test(text);
}
