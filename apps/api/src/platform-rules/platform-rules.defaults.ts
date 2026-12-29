/**
 * «قواعد المنصة»: the numbers that decide what a patient and a clinic actually meet — how many bookings one phone may
 * hold, how long a request lives before it expires, when a reminder may go out, how long a session lasts, and the rest.
 *
 * They used to be constants in the code, so moving any of them was a deploy. Every rule here is one row in
 * `platform_rules`, written from the panel; a column left null reads as the value below, which is the value the live
 * site runs with today. That is what makes this change invisible on the day it ships: a database that never saved a
 * rule behaves exactly like the code did before the table existed.
 *
 * The bounds are not decoration. Each one is the range inside which the rule still means what it says: a trial of zero
 * bookings, a session of a thousand hours or a reminder window that ends before it starts is a setting that would break
 * the product quietly, so the panel refuses it by name.
 */
export const PLATFORM_RULES_ID = 'rules';

/** How a rule is drawn and checked: what it is called, what it counts, and the range that stays sane. */
export type RuleSpec = {
  key: RuleKey;
  label: string;
  hint?: string;
  unit: string;
  def: number;
  min: number;
  max: number;
  /** A clock rule is a minute of the Cairo day (0–1439) and the panel draws it as a time field. */
  clock?: boolean;
};

export const RULE_KEYS = [
  'maxActiveBookingsPerPhone',
  'maxBookingsPerPhonePerHour',
  'pendingRequestTtlHours',
  'waitlistHoldMinutes',
  'defaultCancelCutoffHours',
  'reminderFromMinute',
  'reminderToMinute',
  'eveningFromMinute',
  'eveningToMinute',
  'reminderMinLeadMinutes',
  'maxLiveAnnouncements',
  'sessionHours',
  'maxFailedLogins',
  'passwordMinLength',
  'patientEntryPerHour',
  'patientGooglePerHour',
  'patientEmailStartPerHour',
  'patientEmailStartPerPhonePerHour',
  'patientEmailConfirmPerHour',
  'patientClinicConfirmPerHour',
] as const;

export type RuleKey = (typeof RULE_KEYS)[number];

export const RULES: Record<RuleKey, RuleSpec> = {
  maxActiveBookingsPerPhone: {
    key: 'maxActiveBookingsPerPhone',
    label: 'أقصى حجوزات نشطة لنفس رقم الموبايل',
    hint: 'الحجز النشط هو اللي لسه ما اتمّش ولا اتلغى. الحماية من التكرار بتقف عنده.',
    unit: 'حجز',
    def: 5,
    min: 1,
    max: 50,
  },
  maxBookingsPerPhonePerHour: {
    key: 'maxBookingsPerPhonePerHour',
    label: 'أقصى حجوزات لنفس الرقم في الساعة',
    unit: 'حجز',
    def: 5,
    min: 1,
    max: 50,
  },
  pendingRequestTtlHours: {
    key: 'pendingRequestTtlHours',
    label: 'صلاحية طلب الحجز قبل ما ينتهي',
    hint: 'الطلب اللي العيادة ما ردّتش عليه بينتهي بعد المدة دي، أو في ميعاد الزيارة لو أقرب.',
    unit: 'ساعة',
    def: 48,
    min: 1,
    max: 168,
  },
  waitlistHoldMinutes: {
    key: 'waitlistHoldMinutes',
    label: 'مدة تثبيت الموعد من قايمة الانتظار',
    unit: 'دقيقة',
    def: 15,
    min: 5,
    max: 120,
  },
  defaultCancelCutoffHours: {
    key: 'defaultCancelCutoffHours',
    label: 'آخر وقت يقدر المريض يلغي فيه — للعيادة اللي ملهاش إعداد',
    hint: 'كل عيادة تقدر تحدد رقمها من كارت العيادة. ده اللي بيمشي على اللي ما حددش.',
    unit: 'ساعة',
    def: 2,
    min: 0,
    max: 72,
  },
  reminderFromMinute: {
    key: 'reminderFromMinute',
    label: 'بداية نافذة تذكيرات المرضى',
    unit: 'الساعة',
    def: 9 * 60 + 5,
    min: 0,
    max: 1439,
    clock: true,
  },
  reminderToMinute: {
    key: 'reminderToMinute',
    label: 'نهاية نافذة تذكيرات المرضى',
    unit: 'الساعة',
    def: 20 * 60,
    min: 0,
    max: 1439,
    clock: true,
  },
  eveningFromMinute: {
    key: 'eveningFromMinute',
    label: 'بداية نافذة تذكير «بكرة»',
    unit: 'الساعة',
    def: 17 * 60,
    min: 0,
    max: 1439,
    clock: true,
  },
  eveningToMinute: {
    key: 'eveningToMinute',
    label: 'نهاية نافذة تذكير «بكرة»',
    unit: 'الساعة',
    def: 19 * 60 + 30,
    min: 0,
    max: 1439,
    clock: true,
  },
  reminderMinLeadMinutes: {
    key: 'reminderMinLeadMinutes',
    label: 'أقل مدة متبقية للموعد عشان يتقال تذكير',
    hint: 'تذكير قبل الموعد بأقل من كده ملوش لازمة، فبيتبعتش.',
    unit: 'دقيقة',
    def: 30,
    min: 5,
    max: 240,
  },
  maxLiveAnnouncements: {
    key: 'maxLiveAnnouncements',
    label: 'أقصى إعلانات شغالة تظهر للزائر في نفس الوقت',
    unit: 'إعلان',
    def: 5,
    min: 1,
    max: 20,
  },
  sessionHours: {
    key: 'sessionHours',
    label: 'مدة جلسة الدخول',
    unit: 'ساعة',
    def: 12,
    min: 1,
    max: 72,
  },
  maxFailedLogins: {
    key: 'maxFailedLogins',
    label: 'محاولات دخول الإدارة الغلط قبل القفل',
    unit: 'محاولة',
    def: 10,
    min: 3,
    max: 50,
  },
  passwordMinLength: {
    key: 'passwordMinLength',
    label: 'أقل طول لكلمة المرور',
    hint: 'بتمشي على كل كلمة مرور في المنصة: اللي الإدارة بتديها للعيادة، واللي العيادة بتعملها لنفسها، واللي صاحب الحساب بيغيّرها.',
    unit: 'حرف',
    def: 12,
    min: 8,
    max: 64,
  },
  patientEntryPerHour: {
    key: 'patientEntryPerHour',
    label: 'محاولات دخول ملف المريض في الساعة (لكل عنوان)',
    hint: 'حد أمان: بيقفل المحاولة المتكررة من نفس العنوان قبل ما تتحول لتخمين.',
    unit: 'محاولة',
    def: 30,
    min: 1,
    max: 500,
  },
  patientGooglePerHour: {
    key: 'patientGooglePerHour',
    label: 'دخول المريض بجوجل في الساعة (لكل عنوان)',
    unit: 'محاولة',
    def: 20,
    min: 1,
    max: 500,
  },
  patientEmailStartPerHour: {
    key: 'patientEmailStartPerHour',
    label: 'طلبات كود الإيميل في الساعة (لكل عنوان)',
    unit: 'طلب',
    def: 10,
    min: 1,
    max: 500,
  },
  patientEmailStartPerPhonePerHour: {
    key: 'patientEmailStartPerPhonePerHour',
    label: 'طلبات كود الإيميل في الساعة لنفس الرقم',
    hint: 'حد تاني على نفس الرقم، عشان رقم واحد مايتحولش لآلة إرسال.',
    unit: 'طلب',
    def: 5,
    min: 1,
    max: 500,
  },
  patientEmailConfirmPerHour: {
    key: 'patientEmailConfirmPerHour',
    label: 'تأكيد كود الإيميل في الساعة (لكل عنوان)',
    unit: 'محاولة',
    def: 20,
    min: 1,
    max: 500,
  },
  patientClinicConfirmPerHour: {
    key: 'patientClinicConfirmPerHour',
    label: 'تأكيد كود العيادة في الساعة (لكل عنوان)',
    unit: 'محاولة',
    def: 20,
    min: 1,
    max: 500,
  },
};

/** The rules as one object: what every reader gets, with a saved column winning over the shipped value. */
export type RuleValues = Record<RuleKey, number>;

export const RULE_DEFAULTS: RuleValues = Object.fromEntries(RULE_KEYS.map((key) => [key, RULES[key].def])) as RuleValues;

export const isRuleKey = (value: unknown): value is RuleKey =>
  typeof value === 'string' && (RULE_KEYS as readonly string[]).includes(value);

/** A saved row (or a missing one) as the values the platform runs with. A null or a nonsense value reads as the default. */
export function effectiveRules(row: Partial<Record<RuleKey, number | null>> | null | undefined): RuleValues {
  const out = { ...RULE_DEFAULTS };
  if (!row) return out;
  for (const key of RULE_KEYS) {
    const value = row[key];
    const spec = RULES[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= spec.min && value <= spec.max) out[key] = value;
  }
  return out;
}

/**
 * The one pair of windows that must hold together: a window whose end is not after its start would close every reminder
 * for good, and an evening window outside the warm window would never fire. Returns the reason, in his words, or null.
 */
export function windowProblem(values: RuleValues): string | null {
  if (values.reminderFromMinute >= values.reminderToMinute) return 'نافذة التذكيرات: البداية لازم تكون قبل النهاية.';
  if (values.eveningFromMinute >= values.eveningToMinute) return 'نافذة تذكير «بكرة»: البداية لازم تكون قبل النهاية.';
  if (values.eveningFromMinute < values.reminderFromMinute || values.eveningToMinute > values.reminderToMinute)
    return 'نافذة تذكير «بكرة» لازم تكون جوّه نافذة التذكيرات.';
  return null;
}

/** A minute of the day as the panel's time field shows it: 545 → «09:05». */
export function minuteToClock(minute: number): string {
  const hour = Math.floor(minute / 60);
  const rest = minute % 60;
  return `${String(hour).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

/** «09:05» → 545. Anything else is null, so a half-typed time is refused instead of stored as zero. */
export function clockToMinute(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

/**
 * «المنشأة الجديدة تبدأ إزاي»: the booking policy a facility opens with when it is created, from any of the three
 * doors that create one (the panel, the public sign-up, an owner opening their own organisation).
 *
 * AUTO is the promise the product makes: the patient picks a published time and leaves with a confirmed appointment.
 * CONFIRM is a request the clinic has to accept, which means the patient chooses a day and no time, so it is a choice
 * the owner makes on purpose and not a default anyone falls into. It is stored in `platform_rules` beside the other
 * numbers he writes, so changing it is a save in the panel rather than a deploy, and a column that was never saved
 * reads as AUTO.
 */
export const NEW_FACILITY_BOOKING_ACCEPTANCE_VALUES = ['AUTO', 'CONFIRM'] as const;
export type NewFacilityBookingAcceptance = (typeof NEW_FACILITY_BOOKING_ACCEPTANCE_VALUES)[number];
export const NEW_FACILITY_BOOKING_ACCEPTANCE_DEFAULT: NewFacilityBookingAcceptance = 'AUTO';

/** What the panel calls each choice, in the words the facility's own «قبول الحجز» switch uses. */
export const NEW_FACILITY_BOOKING_ACCEPTANCE_AR: Record<NewFacilityBookingAcceptance, string> = {
  AUTO: 'حجز مباشر (الميعاد بيتأكد على طول)',
  CONFIRM: 'طلب حجز (العيادة بتأكد الميعاد)',
};

/** A saved value as the policy in force: anything that is not a known choice reads as the default. */
export function effectiveNewFacilityBookingAcceptance(value: unknown): NewFacilityBookingAcceptance {
  return value === 'CONFIRM' ? 'CONFIRM' : NEW_FACILITY_BOOKING_ACCEPTANCE_DEFAULT;
}
