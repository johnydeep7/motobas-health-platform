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
  /**
   * The clinic closed the hour (it changed its working hours, or closed the day). Nothing was taken by anyone: the
   * slot is not offered any more. It used to answer BOOKING_SLOT_TAKEN, which told the patient somebody beat them to a
   * time that is in fact shut, and invited them to try the same hour again.
   */
  BOOKING_SLOT_CLOSED: {
    ar: 'الميعاد ده اتقفل في العيادة. اختار ميعاد تاني.',
    en: 'This time was closed by the clinic. Choose another time.',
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
  SPECIALTY_ALREADY_EXISTS: {
    ar: 'فيه قسم بياخد الكلمة دي بالفعل: «{name}». ضيف الكلمات اللي عايزها على القسم ده بدل ما تعمل قسم جديد.',
    en: 'A section already answers to that word: {name}. Add the words to it instead of creating a new one.',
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

  // ---- the patient's medical file, and the questions the owner writes for it ----
  MEDICAL_RECORD_OFF: {
    ar: 'الملف الطبي مش مفتوح دلوقتي.',
    en: 'The medical record is off right now.',
  },
  MEDICAL_RECORD_VISIT_NOT_YOURS: {
    ar: 'الزيارة دي مش عندك، فمفيش ملف يفتح منها.',
    en: 'This visit is not yours.',
  },
  MEDICAL_RECORD_VISIT_NOT_CONFIRMED: {
    ar: 'الملف الطبي بيتفتح من زيارة مؤكدة بس. الزيارة دي لسه طلب، أو اتلغت، أو المريض مجاش، فمفيش ملف يفتح منها.',
    en: 'The file opens from a confirmed visit only.',
  },
  MEDICAL_RECORD_WINDOW_CLOSED: {
    ar: 'المدة المسموح بيها لفتح الملف بعد ميعاد الزيارة عدّت، فمش بيتفتح من الزيارة دي.',
    en: 'The window for this visit has closed.',
  },
  MEDICAL_RECORD_TOO_MANY_VALUES: {
    ar: 'الإجابات كتير في حفظة واحدة. احفظ وجرّب تاني.',
    en: 'Too many answers in one save.',
  },
  MEDICAL_RECORD_INVALID_VALUE: {
    ar: 'في إجابة مش مناسبة للحقل اللي هي فيه. راجعها وجرّب تاني.',
    en: 'One answer does not fit its field.',
  },
  MEDICAL_RECORD_VALUE_TOO_LONG: {
    ar: 'الإجابة طويلة أكتر من اللازم. اختصرها شوية.',
    en: 'This answer is too long.',
  },
  MEDICAL_RECORD_INVALID_FIELD_TYPE: {
    ar: 'نوع الحقل ده مش معروف. اختار نوع من اللي في القايمة.',
    en: 'Unknown field type.',
  },
  MEDICAL_RECORD_INVALID_LABEL: {
    ar: 'اسم الحقل لازم يكون من حرفين لـ١٢٠ حرف.',
    en: 'A field needs a label of 2 to 120 letters.',
  },
  MEDICAL_RECORD_INVALID_OPTIONS: {
    ar: 'قايمة الاختيارات محتاجة من اختيارين لـ٤٠ اختيار.',
    en: 'A list needs 2 to 40 choices.',
  },
  MEDICAL_RECORD_FIELD_LIMIT: {
    ar: 'وصلت لأقصى عدد حقول في الملف الطبي. امسح حقل قديم الأول.',
    en: 'The medical record has reached its field limit.',
  },
  MEDICAL_RECORD_FIELD_NOT_FOUND: {
    ar: 'الحقل ده مش موجود.',
    en: 'Field not found.',
  },
  MEDICAL_RECORD_KEY_MINT_FAILED: {
    ar: 'مقدرناش نعمل مفتاح للحقل. جرّب تاني.',
    en: 'Could not create a field key.',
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
  // ---- the admin panel and the sections only it writes ----
  ANNOUNCEMENT_ANNOUNCEMENT_NOT_FOUND: {
    ar: 'الإعلان مش موجود.',
    en: 'Announcement not found',
  },
  ANNOUNCEMENT_CONFIRMATION_NAME_DOES_NOT_MATCH: {
    ar: 'الاسم اللي كتبته مش مطابق.',
    en: 'Confirmation name does not match',
  },
  ANNOUNCEMENT_A_BUTTON_NEEDS_BOTH_A_LABEL: {
    ar: 'الزرار محتاج نص ولينك مع بعض.',
    en: 'A button needs both a label and a link',
  },
  ANNOUNCEMENT_STARTSAT_IS_NOT_A_DATE: {
    ar: 'تاريخ البداية مش تاريخ صحيح.',
    en: 'startsAt is not a date',
  },
  ANNOUNCEMENT_ENDSAT_IS_NOT_A_DATE: {
    ar: 'تاريخ النهاية مش تاريخ صحيح.',
    en: 'endsAt is not a date',
  },
  ANNOUNCEMENT_ENDSAT_MUST_BE_AFTER_STARTSAT: {
    ar: 'تاريخ النهاية لازم يكون بعد البداية.',
    en: 'endsAt must be after startsAt',
  },
  AUTH_INVALID_CREDENTIALS: {
    ar: 'بيانات الدخول غلط.',
    en: 'Invalid credentials',
  },
  AUTH_ACCOUNT_NOT_FOUND: {
    ar: 'الحساب مش موجود.',
    en: 'Account not found',
  },
  AUTH_INVALID_REFRESH_TOKEN: {
    ar: 'الجلسة انتهت. سجّل دخول تاني.',
    en: 'Invalid refresh token',
  },
  AUTH_SESSION_EXPIRED_OR_INVALID: {
    ar: 'الجلسة انتهت. سجّل دخول تاني.',
    en: 'Session expired or invalid',
  },
  AUTH_TOO_MANY_FAILED_ATTEMPTS_FROM_THIS: {
    ar: 'محاولات كتير من المكان ده. جرّب تاني بعد شوية دقايق.',
    en: 'Too many failed attempts from this address; retry in a few minutes',
  },
  AUTH_ORGANIZATION_CONTEXT_REQUIRED: {
    ar: 'لازم تحدد العيادة الأول.',
    en: 'Organization context required',
  },
  AUTH_INSUFFICIENT_ORGANIZATION_PERMISSIONS: {
    ar: 'مالكش صلاحية تعمل الحاجة دي.',
    en: 'Insufficient organization permissions',
  },
  AUTH_AUTHENTICATION_REQUIRED: {
    ar: 'لازم تسجل دخول الأول.',
    en: 'Authentication required',
  },
  AUTOMATION_INVALID_DATE_EXPECTED_YYYY_MM_DD: {
    ar: 'التاريخ غير صحيح، لازم يكون بالشكل سنة-شهر-يوم.',
    en: 'Invalid date, expected YYYY-MM-DD',
  },
  COMMON_X_IS_TOO_LARGE_IT_MUST: {
    ar: 'الملف كبير، لازم يكون أصغر من الحد المسموح.',
    en: '{label} is too large; it must be under ${(maxBytes / 1_000_000).toFixed(1)} MB',
  },
  DIRECTORY_PLACE_NOT_FOUND: {
    ar: 'المكان مش موجود.',
    en: 'Place not found',
  },
  DIRECTORY_CLAIM_NOT_FOUND: {
    ar: 'طلب الاستلام مش موجود.',
    en: 'Claim not found',
  },
  DIRECTORY_LISTING_NOT_FOUND: {
    ar: 'المكان مش موجود في ميعادك.',
    en: 'Listing not found',
  },
  DIRECTORY_CLINIC_NOT_FOUND: {
    ar: 'العيادة مش موجودة.',
    en: 'Clinic not found',
  },
  DIRECTORY_DATE_QUERY_PARAMETER_IS_REQUIRED_YYYY: {
    ar: 'التاريخ مطلوب (سنة-شهر-يوم).',
    en: 'date query parameter is required (YYYY-MM-DD)',
  },
  DIRECTORY_WEEKDAY_MUST_BE_0_SUNDAY_TO: {
    ar: 'اليوم لازم يكون من ٠ (الأحد) لـ ٦ (السبت).',
    en: 'weekday must be 0 (Sunday) to 6 (Saturday)',
  },
  DIRECTORY_WEEKDAY_X_WAS_SENT_TWICE: {
    ar: 'نفس اليوم اتبعت مرتين.',
    en: 'weekday ${day.weekday} was sent twice',
  },
  DIRECTORY_A_CLOSED_DAY_CANNOT_CARRY_OPENING: {
    ar: 'اليوم المقفول ما ينفعش يكون فيه مواعيد.',
    en: 'a closed day cannot carry opening times',
  },
  DIRECTORY_AT_MOST_X_OPENING_PERIODS_A: {
    ar: 'أقصى عدد فترات في اليوم اتعدى.',
    en: 'at most {MAX_WINDOWS_PER_DAY} opening periods a day',
  },
  DIRECTORY_TIMES_MUST_BE_WRITTEN_AS_HH: {
    ar: 'الوقت لازم يتكتب بالشكل ساعة:دقيقة.',
    en: 'times must be written as HH:MM',
  },
  DIRECTORY_OPENING_AND_CLOSING_TIME_CANNOT_BE: {
    ar: 'وقت الفتح ووقت القفل ما ينفعوش يكونوا نفس الحاجة.',
    en: 'opening and closing time cannot be the same',
  },
  DIRECTORY_CLOSING_TIME_MUST_BE_AFTER_OPENING: {
    ar: 'وقت القفل لازم يكون بعد الفتح، والفترة اللي بتعدي نص الليل لازم تتحدد كده.',
    en: 'closing time must be after opening time; a period that ends after midnight must say so',
  },
  DIRECTORY_A_PERIOD_THAT_ENDS_THE_NEXT: {
    ar: 'الفترة اللي بتخلص تاني يوم لازم تقفل بعد ما تفتح.',
    en: 'a period that ends the next day must close before it opens',
  },
  DIRECTORY_ONLY_ONE_PERIOD_A_DAY_CAN: {
    ar: 'فترة واحدة بس في اليوم هي اللي تعدي نص الليل.',
    en: 'only one period a day can run past midnight',
  },
  DIRECTORY_A_PERIOD_THAT_RUNS_PAST_MIDNIGHT: {
    ar: 'الفترة اللي بتعدي نص الليل لازم تكون لوحدها في اليوم.',
    en: 'a period that runs past midnight must be the only one that day',
  },
  DIRECTORY_TWO_OPENING_PERIODS_START_AT_THE: {
    ar: 'فترتين بيبدأوا في نفس الوقت.',
    en: 'two opening periods start at the same time',
  },
  GROWTH_AD_NOT_FOUND: {
    ar: 'الإعلان مش موجود.',
    en: 'Ad not found',
  },
  GROWTH_ONE_SPACE_KEEPS_UP_TO_X: {
    ar: 'المساحة الواحدة بتاخد عدد إعلانات محدود، واتعدى.',
    en: 'One space keeps up to {MAX_PER_PLACEMENT} ads',
  },
  GROWTH_ENDSON_MUST_BE_ON_OR_AFTER: {
    ar: 'تاريخ النهاية لازم يكون في يوم البداية أو بعده.',
    en: 'endsOn must be on or after startsOn',
  },
  GROWTH_UNKNOWN_SWITCH: {
    ar: 'المفتاح غير معروف.',
    en: 'Unknown switch',
  },
  GROWTH_PLACEMENT_MUST_BE_SEARCH_TOP_HOME: {
    ar: 'مكان الإعلان غير صحيح.',
    en: 'placement must be SEARCH_TOP, HOME_BANNER or HOME_CHIPS_BANNER',
  },
  GROWTH_PLACEMENT_QUERY_PARAMETER_IS_REQUIRED_SEARCH: {
    ar: 'مكان الإعلان مطلوب.',
    en: 'placement query parameter is required (SEARCH_TOP, HOME_BANNER or HOME_CHIPS_BANNER)',
  },
  HOMEPAGE_ONE_OF_THESE_ROWS_NO_LONGER: {
    ar: 'واحد من السطور دي مابقاش موجود.',
    en: 'One of these rows no longer exists',
  },
  HOMEPAGE_HOME_HIGHLIGHT_NOT_FOUND: {
    ar: 'العنصر المميز في الرئيسية مش موجود.',
    en: 'Home highlight not found',
  },
  HOMEPAGE_HOME_TESTIMONIAL_NOT_FOUND: {
    ar: 'رأي العميل في الرئيسية مش موجود.',
    en: 'Home testimonial not found',
  },
  HOMEPAGE_NOT_FOUND: {
    ar: 'مش موجود.',
    en: 'Not found',
  },
  HOMEPAGE_UNKNOWN_LIST: {
    ar: 'القائمة غير معروفة.',
    en: 'Unknown list',
  },
  INBOX_X_MUST_BE_A_UUID: {
    ar: 'قيمة الحقل غير صحيحة.',
    en: '{field} must be a UUID',
  },
  INBOX_NOT_A_MEMBER_OF_THIS_CLINIC: {
    ar: 'انت مش عضو في العيادة دي.',
    en: 'Not a member of this clinic',
  },
  INBOX_BEFORE_MUST_BE_AN_ISO_TIMESTAMP: {
    ar: 'الوقت غير صحيح.',
    en: 'before must be an ISO timestamp',
  },
  INBOX_NOTIFICATION_NOT_FOUND: {
    ar: 'التنبيه مش موجود.',
    en: 'Notification not found',
  },
  ADMIN_CONFIRMATION_NAME_DOES_NOT_MATCH: {
    ar: 'الاسم اللي كتبته مش مطابق.',
    en: 'Confirmation name does not match',
  },
  ADMIN_CANNOT_DELETE_ORGANIZATION_WITH_BOOKINGS: {
    ar: 'ما ينفعش تتمسح: فيه {bookings} حجز مربوط بالمنشأة دي. علّقها بدل ما تمسحها.',
    en: 'Cannot delete: {bookings} bookings reference this organization. Suspend it instead',
  },
  ADMIN_CANNOT_DELETE_BRANCH_WITH_BOOKINGS: {
    ar: 'ما ينفعش يتمسح: فيه {bookings} حجز مربوط بالفرع ده. أوقفه بدل ما تمسحه.',
    en: 'Cannot delete: {bookings} bookings reference this branch. Deactivate it instead',
  },
  ADMIN_MEDICAL_SERVICE_NOT_FOUND: {
    ar: 'الخدمة الطبية مش موجودة.',
    en: 'Medical service not found',
  },
  ADMIN_CANNOT_DELETE_SERVICE_IN_USE: {
    ar: 'ما ينفعش يتمسح: فيه {offerings} خدمة فرع بتستخدمه. أوقفه بدل ما تمسحه.',
    en: 'Cannot delete: {offerings} branch services use it. Deactivate it instead',
  },
  ADMIN_UNKNOWN_MEDICAL_SERVICE: {
    ar: 'الخدمة الطبية غير معروفة.',
    en: 'Unknown medical service',
  },
  ADMIN_UNKNOWN_DOCTOR: {
    ar: 'الطبيب غير معروف.',
    en: 'Unknown doctor',
  },
  ADMIN_BRANCH_SERVICE_NOT_FOUND: {
    ar: 'خدمة الفرع مش موجودة.',
    en: 'Branch service not found',
  },
  ADMIN_CANNOT_DELETE_SERVICE_WITH_BOOKINGS: {
    ar: 'ما ينفعش يتمسح: فيه {bookings} حجز مربوط بالخدمة دي. أوقفها بدل ما تمسحها.',
    en: 'Cannot delete: {bookings} bookings reference this service. Deactivate it instead',
  },
  ADMIN_UNKNOWN_ORGANIZATION: {
    ar: 'المنشأة غير معروفة.',
    en: 'Unknown organization',
  },
  ADMIN_A_BRANCH_NEEDS_ITS_ORGANIZATION: {
    ar: 'الفرع لازم يكون تابع لمنشأة.',
    en: 'A branch needs its organization',
  },
  ADMIN_THIS_EMAIL_ALREADY_HAS_A_DOCTOR: {
    ar: 'الإيميل ده عنده صفحة طبيب بالفعل.',
    en: 'This email already has a doctor profile',
  },
  ADMIN_DOCTOR_NOT_FOUND: {
    ar: 'الطبيب مش موجود.',
    en: 'Doctor not found',
  },
  ADMIN_LINK_NOT_FOUND: {
    ar: 'اللينك مش موجود.',
    en: 'Link not found',
  },
  ADMIN_SPECIALTY_NOT_FOUND: {
    ar: 'التخصص مش موجود.',
    en: 'Specialty not found',
  },
  ADMIN_ONE_OF_THESE_SECTIONS_NO_LONGER: {
    ar: 'واحد من الأقسام دي مابقاش موجود.',
    en: 'One of these sections no longer exists',
  },
  ADMIN_DIAGNOSIS_TAG_NOT_FOUND: {
    ar: 'وسم التشخيص مش موجود.',
    en: 'Diagnosis tag not found',
  },
  ADMIN_ONE_OF_THESE_TAGS_NO_LONGER: {
    ar: 'واحد من الوسوم دي مابقاش موجود.',
    en: 'One of these tags no longer exists',
  },
  ADMIN_LISTING_NOT_FOUND: {
    ar: 'المكان مش موجود في ميعادك.',
    en: 'Listing not found',
  },
  ADMIN_UNKNOWN_GOVERNORATE: {
    ar: 'المحافظة غير معروفة.',
    en: 'Unknown governorate',
  },
  ADMIN_DISTRICT_NOT_FOUND: {
    ar: 'المركز مش موجود.',
    en: 'District not found',
  },
  ADMIN_GOVERNORATE_NOT_FOUND: {
    ar: 'المحافظة مش موجودة.',
    en: 'Governorate not found',
  },
  ADMIN_CANNOT_DELETE_GOVERNORATE_WITH_DISTRICTS: {
    ar: 'ما ينفعش تتمسح: فيه {districts} مركز تابع للمحافظة دي. امسحهم الأول.',
    en: 'Cannot delete: {districts} districts belong to this governorate. Delete them first',
  },
  ADMIN_CANNOT_DELETE_DISTRICT_WITH_VILLAGES: {
    ar: 'ما ينفعش يتمسح: فيه قرى تابعة للمركز ده.',
    en: 'Cannot delete: {villages} villages belong to this district',
  },
  ADMIN_UNKNOWN_DISTRICT: {
    ar: 'المركز غير معروف.',
    en: 'Unknown district',
  },
  ADMIN_VILLAGE_NOT_FOUND: {
    ar: 'القرية مش موجودة.',
    en: 'Village not found',
  },
  ADMIN_CANNOT_DELETE_VILLAGE_WITH_BRANCHES: {
    ar: 'ما ينفعش تتمسح: فيه {branches} فرع في القرية دي.',
    en: 'Cannot delete: {branches} branches are located in this village',
  },
  ADMIN_USER_NOT_FOUND: {
    ar: 'الحساب مش موجود.',
    en: 'User not found',
  },
  ADMIN_A_NEW_ACCOUNT_NEEDS_A_DISPLAY: {
    ar: 'الحساب الجديد محتاج اسم ظاهر.',
    en: 'A new account needs a display name',
  },
  ADMIN_ALREADY_A_MEMBER_WITH_THIS_ROLE: {
    ar: 'العضو موجود بالفعل بالدور ده.',
    en: 'Already a member with this role',
  },
  ADMIN_EMAIL_ALREADY_USED_BY_ANOTHER_USER: {
    ar: 'الإيميل ده مستخدم لحساب تاني.',
    en: 'Email already used by another user',
  },
  ADMIN_PHONE_ALREADY_USED_BY_ANOTHER_USER: {
    ar: 'الموبايل ده مستخدم لحساب تاني.',
    en: 'Phone already used by another user',
  },
  ADMIN_ADMINISTRATOR_NOT_FOUND: {
    ar: 'حساب الإدارة مش موجود.',
    en: 'Administrator not found',
  },
  ADMIN_CURRENT_PASSWORD_IS_INCORRECT: {
    ar: 'كلمة المرور الحالية غلط.',
    en: 'Current password is incorrect',
  },
  ADMIN_EMAIL_ALREADY_USED_BY_ANOTHER_ADMINISTRATOR: {
    ar: 'الإيميل ده مستخدم لحساب إدارة تاني.',
    en: 'Email already used by another administrator',
  },
  ADMIN_TOO_MANY_FAILED_ATTEMPTS_RETRY_LATER: {
    ar: 'محاولات دخول كتير غلط. جرّب بعد شوية.',
    en: 'Too many failed attempts; retry later',
  },
  ADMIN_INVALID_ADMINISTRATOR_CREDENTIALS: {
    ar: 'بيانات دخول الإدارة غلط.',
    en: 'Invalid administrator credentials',
  },
  ADMIN_SIGN_IN_CHALLENGE_EXPIRED_SIGN_IN: {
    ar: 'وقت التحقق خلص. سجّل دخول تاني.',
    en: 'Sign-in challenge expired; sign in again',
  },
  ADMIN_TOO_MANY_WRONG_CODES_SIGN_IN: {
    ar: 'أكواد غلط كتير. سجّل دخول تاني.',
    en: 'Too many wrong codes; sign in again',
  },
  ADMIN_THAT_CODE_IS_NOT_RIGHT: {
    ar: 'الكود مش صح.',
    en: 'That code is not right',
  },
  ADMIN_TWO_STEP_VERIFICATION_IS_ALREADY_ON: {
    ar: 'التحقق بخطوتين شغال بالفعل.',
    en: 'Two-step verification is already on',
  },
  ADMIN_START_THE_ENROLMENT_FIRST: {
    ar: 'ابدأ التفعيل الأول.',
    en: 'Start the enrolment first',
  },
  ADMIN_THAT_CODE_IS_NOT_RIGHT_CHECK: {
    ar: 'الكود مش صح. اتأكد من ساعة الموبايل وجرّب الكود الحالي.',
    en: 'That code is not right; check the phone clock and try the current code',
  },
  ADMIN_TWO_STEP_VERIFICATION_IS_NOT_ON: {
    ar: 'التحقق بخطوتين مش شغال.',
    en: 'Two-step verification is not on',
  },
  ADMIN_AUDIT_ENTRY_NOT_FOUND: {
    ar: 'السجل مش موجود.',
    en: 'Audit entry not found',
  },
  ADMIN_ORGANIZATION_IS_NOT_IN_A_REVIEWABLE: {
    ar: 'المنشأة مش في حالة تسمح بالمراجعة.',
    en: 'Organization is not in a reviewable state',
  },
  ADMIN_DOCTOR_PROFILE_NOT_FOUND: {
    ar: 'صفحة الطبيب مش موجودة.',
    en: 'Doctor profile not found',
  },
  ADMIN_DOCTOR_PROFILE_IS_NOT_IN_A: {
    ar: 'صفحة الطبيب مش في حالة تسمح بالمراجعة.',
    en: 'Doctor profile is not in a reviewable state',
  },
  ADMIN_BRANCH_NOT_FOUND_OR_ORGANIZATION_IS: {
    ar: 'الفرع مش موجود، أو المنشأة لسه ما اتوثقتش.',
    en: 'Branch not found or organization is not verified',
  },
  ADMIN_SERVICE_CANNOT_BE_ACTIVATED_UNTIL_ITS: {
    ar: 'الخدمة ما تتفعلش قبل ما الفرع والمنشأة والطبيب يتوثقوا.',
    en: 'Service cannot be activated until its branch, organization, and linked doctor are verified',
  },
  ADMIN_PLATFORM_ADMINISTRATOR_AUTHENTICATION_REQUIR: {
    ar: 'لازم تسجل دخول بحساب الإدارة الأول.',
    en: 'Platform administrator authentication required',
  },
  ADMIN_ADMINISTRATOR_SESSION_EXPIRED_OR_INVALID: {
    ar: 'جلسة الإدارة انتهت. سجّل دخول تاني.',
    en: 'Administrator session expired or invalid',
  },
  SUBMISSION_SUBMISSION_NOT_FOUND: {
    ar: 'الطلب مش موجود.',
    en: 'Submission not found',
  },
  SUBMISSION_ONLY_A_PENDING_SUBMISSION_CAN_BE: {
    ar: 'الطلبات اللي تحت المراجعة بس هي اللي تتصحح.',
    en: 'Only a pending submission can be corrected',
  },
  SUBMISSION_THIS_SUBMISSION_WAS_ALREADY_DECIDED: {
    ar: 'الطلب ده اتقرر فيه قبل كده.',
    en: 'This submission was already decided',
  },
  ADMIN_USER_NEEDS_A_LOGIN: {
    ar: 'الحساب ده بيدخل بالموبايل، ومفيش عليه بريد. ضيف بريد الأول قبل ما تفضّي الموبايل، وإلا الحساب هيتقفل على صاحبه.',
    en: 'This account signs in by phone and has no email. Add an email before clearing the phone.',
  },
  // ---- refusals the API sent in English only, so the screen showed its own words (2027-01-01) ----
  ADMIN_BRANCH_NOT_FOUND: {
    ar: 'الفرع ده مش موجود. حدّث الصفحة وجرّب تاني.',
    en: 'Branch not found',
  },
  ADMIN_BRANCH_NOT_IN_ORGANIZATION: {
    ar: 'الفرع ده مش تابع للمنشأة دي.',
    en: 'That branch is not this facility',
  },
  ADMIN_LISTING_VILLAGE_MISSING: {
    ar: 'القرية اللي في الطلب لسه مش مسجلة في القرى. ضيفها من «القرى والمراكز» الأول.',
    en: 'The village in the request has no row yet',
  },
  BOOKING_DOCTOR_NOT_FOUND: {
    ar: 'الدكتور ده مش موجود في المكان ده.',
    en: 'Doctor not found',
  },
  BRANCH_NOT_FOUND: {
    ar: 'الفرع مش موجود.',
    en: 'Branch not found',
  },
  BRANCH_WHATSAPP_INVALID: {
    ar: 'مفيش حاجة اتغيرت: مبعتش أي قيمة.',
    en: 'Nothing to update',
  },
  CASE_NOT_FOUND: {
    ar: 'الحالة دي مش موجودة.',
    en: 'Case not found',
  },
  DOCTOR_FORM_AFTER_VISIT: {
    ar: 'نموذج الزيارة بيتكتب قبل ما الزيارة تخلص، مش بعدها.',
    en: 'A visit form is written after the visit is completed',
  },
  FACILITY_HAS_NO_ITEMS: {
    ar: 'الفرع ده لسه مفيش فيه بنود تتعرض للطلب.',
    en: 'This branch has no items to order yet',
  },
  LAB_BRANCH_NOT_FOUND: {
    ar: 'فرع المعمل ده مش موجود.',
    en: 'Branch not found',
  },
  LAB_NOT_A_LABORATORY: {
    ar: 'المكان ده مش معمل، فمفيش طلبات تحاليل عليه.',
    en: 'This place is not a laboratory, so it has no test requests',
  },
  LAB_ORDER_NOT_FOUND: {
    ar: 'طلب التحليل ده مش موجود.',
    en: 'Request not found',
  },
  MATERIAL_BAD_QUANTITY: {
    ar: 'الكمية لازم تكون رقم أكبر من صفر.',
    en: 'Quantity must be positive',
  },
  MATERIAL_NOT_FOUND: {
    ar: 'المادة دي مش موجودة في مخزون العيادة.',
    en: 'Material not found',
  },
  PACKAGE_BAD_SESSIONS: {
    ar: 'عدد الجلسات في الباكدج لازم يكون ١ على الأقل.',
    en: 'sessionsCount must be at least 1',
  },
  PACKAGE_NOT_FOUND: {
    ar: 'الباكدج ده مش موجود.',
    en: 'Package not found',
  },
  PLAN_BAD_SESSIONS: {
    ar: 'عدد الجلسات في خطة العلاج لازم يكون ١ على الأقل.',
    en: 'totalSessions must be at least 1',
  },
  PLAN_NOT_FOUND: {
    ar: 'خطة العلاج دي مش موجودة.',
    en: 'Plan not found',
  },
  SESSION_BAD_DATE: {
    ar: 'تاريخ الجلسة مش صحيح.',
    en: 'Invalid date',
  },
  SESSION_NOT_FOUND: {
    ar: 'الجلسة دي مش موجودة.',
    en: 'Session not found',
  },
  TEMPLATE_NOT_FOUND: {
    ar: 'القالب ده مش موجود.',
    en: 'Template not found',
  },
  FEATURE_CLOSED: {
    ar: 'الخدمة دي مقفولة دلوقتي. جرّب تاني بعد شوية.',
    en: 'This feature is closed right now',
  },
  WAITLIST_OFFER_NOT_FOUND: {
    ar: 'العرض ده مش موجود.',
    en: 'Offer not found',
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
