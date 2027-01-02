/**
 * «واتساب مباشر»: the messages the platform writes and a person sends from their own WhatsApp.
 *
 * There is no WhatsApp Business API, no account to open and no message credit: a `wa.me` link opens WhatsApp on the
 * phone that pressed it, with the words already typed, and the person presses send. The clinic reads the message on
 * the number it already uses, so a village clinic with one phone can take a confirmation without buying anything.
 *
 * Every sentence lives here, once, as a template with named holes, and the panel writes the copy that is in force.
 * That is what keeps the same words from being typed into four screens and drifting apart, and what lets the owner
 * change a line without a deploy.
 */

/** The five messages the site and the panel open WhatsApp with. */
export type WhatsappMessageKey = 'clinicIntro' | 'bookingConfirm' | 'bookingShare' | 'deskConfirm' | 'deskReminder';

export const WHATSAPP_MESSAGE_KEYS: readonly WhatsappMessageKey[] = [
  'clinicIntro',
  'bookingConfirm',
  'bookingShare',
  'deskConfirm',
  'deskReminder',
];

/**
 * One message: who sends it, where it is opened from, and the holes its words may use.
 *
 * The holes are declared per message so the panel lists only the ones that message can fill. A hole a message does
 * not declare is left as it was written, which makes a typo in a template visible in the preview instead of silently
 * blank on a patient's phone.
 */
export type WhatsappMessageTemplate = {
  key: WhatsappMessageKey;
  labelAr: string;
  descriptionAr: string;
  /** Who presses send: the patient from a public page, or the desk from the clinic's own screens. */
  sender: 'patient' | 'clinic';
  template: string;
  tokens: readonly { token: string; labelAr: string }[];
};

const PATIENT_TOKENS = [
  { token: '{clinic}', labelAr: 'اسم العيادة أو المكان' },
  { token: '{branch}', labelAr: 'اسم الفرع' },
  { token: '{specialty}', labelAr: 'التخصص' },
  { token: '{village}', labelAr: 'القرية' },
  { token: '{service}', labelAr: 'اسم الخدمة' },
  { token: '{reference}', labelAr: 'رقم الحجز' },
  { token: '{when}', labelAr: 'الميعاد' },
  { token: '{link}', labelAr: 'لينك صفحة المكان' },
] as const;

const DESK_TOKENS = [
  { token: '{clinic}', labelAr: 'اسم العيادة' },
  { token: '{branch}', labelAr: 'اسم الفرع' },
  { token: '{name}', labelAr: 'اسم المريض' },
  { token: '{reference}', labelAr: 'رقم الحجز' },
  { token: '{when}', labelAr: 'الميعاد' },
  { token: '{service}', labelAr: 'اسم الخدمة' },
  { token: '{phone}', labelAr: 'تليفون العيادة' },
  { token: '{link}', labelAr: 'لينك صفحة العيادة' },
] as const;

export const WHATSAPP_MESSAGES: Record<WhatsappMessageKey, WhatsappMessageTemplate> = {
  clinicIntro: {
    key: 'clinicIntro',
    labelAr: 'رسالة المريض للمكان من صفحة العيادة',
    descriptionAr: 'بتتكتب جاهزة لما المريض يدوس «واتساب» على صفحة المكان. المريض بيبعتها بنفسه، فمفيش رسالة بتتبعت من غير ما يدوس إرسال.',
    sender: 'patient',
    template: ['السلام عليكم، عايز أحجز موعد.', '{clinic}', '{specialty}', '{village}', '{link}'].join('\n'),
    tokens: PATIENT_TOKENS,
  },
  bookingConfirm: {
    key: 'bookingConfirm',
    labelAr: 'تأكيد الحجز من المريض للعيادة',
    descriptionAr: 'بتتكتب جاهزة على صفحة تأكيد الحجز وصفحة متابعة الحجز، وفيها رقم الحجز والميعاد عشان العيادة تربط الرسالة بالحجز.',
    sender: 'patient',
    template: ['تأكيد حجز في {clinic}', 'رقم الحجز: {reference}', 'الخدمة: {service}', 'الميعاد: {when}'].join('\n'),
    tokens: PATIENT_TOKENS,
  },
  bookingShare: {
    key: 'bookingShare',
    labelAr: 'مشاركة رقم الحجز من غير رقم العيادة',
    descriptionAr:
      'بتتكتب جاهزة على صفحة تأكيد الحجز لما الفرع ميكونش مسجّل رقم واتساب. الزرار بيبقى «شارك رقم الحجز»: المريض بيختار هو يبعتها لمين، فالرسالة فيها رقم الحجز بس ومفيش فيها اسم العيادة ولا الميعاد.',
    sender: 'patient',
    template: 'حجزي في ميعاد. رقم الحجز: {reference}',
    tokens: PATIENT_TOKENS,
  },
  deskConfirm: {
    key: 'deskConfirm',
    labelAr: 'تأكيد الحجز من الاستقبال للمريض',
    descriptionAr:
      'زرار «ابعت تأكيد واتساب» جنب كل حجز في شاشة اليوم. الاستقبال بيدوس، وواتساب العيادة بيفتح برسالة فيها رقم الحجز والميعاد، وهو اللي بيبعت.',
    sender: 'clinic',
    template: ['أهلاً {name}، حجزك في {clinic} اتأكد.', 'رقم الحجز: {reference}', 'الميعاد: {when}', 'للاستفسار: {phone}'].join('\n'),
    tokens: DESK_TOKENS,
  },
  deskReminder: {
    key: 'deskReminder',
    labelAr: 'تذكير المريض قبل الميعاد',
    descriptionAr: 'زرار «تذكير» في شاشة اليوم. نفس الطريقة: الاستقبال بيبعت من واتساب العيادة بنفسه.',
    sender: 'clinic',
    template: ['تذكير بميعادك في {clinic}.', 'رقم الحجز: {reference}', 'الميعاد: {when}', 'للاستفسار: {phone}'].join('\n'),
    tokens: DESK_TOKENS,
  },
};

/** The templates in force when nothing was saved: what a fresh database and a rollback both read. */
export const WHATSAPP_TEMPLATE_DEFAULTS: Record<WhatsappMessageKey, string> = {
  clinicIntro: WHATSAPP_MESSAGES.clinicIntro.template,
  bookingConfirm: WHATSAPP_MESSAGES.bookingConfirm.template,
  bookingShare: WHATSAPP_MESSAGES.bookingShare.template,
  deskConfirm: WHATSAPP_MESSAGES.deskConfirm.template,
  deskReminder: WHATSAPP_MESSAGES.deskReminder.template,
};

/** A saved template is only used when it is a sentence: empty or whitespace keeps the shipped one. */
export function whatsappTemplatesFrom(
  saved?: Partial<Record<WhatsappMessageKey, string | null>> | null,
): Record<WhatsappMessageKey, string> {
  const out = { ...WHATSAPP_TEMPLATE_DEFAULTS };
  for (const key of WHATSAPP_MESSAGE_KEYS) {
    const value = saved?.[key];
    if (typeof value === 'string' && value.trim()) out[key] = value.trim();
  }
  return out;
}

/**
 * Fill a message's holes and drop the lines that end up empty.
 *
 * A message is written as one sentence per line, and a value the booking does not have (a service name, a village, a
 * page link) must not leave a blank line or a stray label on a patient's phone. A line that lost all its words is
 * removed; a line that kept words keeps them exactly as written.
 */
export function renderWhatsappMessage(template: string, values: Record<string, string | number | null | undefined>): string {
  const filled = template.replace(/\{([a-zA-Z][a-zA-Z0-9]*)\}/g, (_whole, name: string) => {
    const value = values[name];
    if (value === null || value === undefined) return '';
    return typeof value === 'number' ? String(value) : value.trim();
  });
  return (
    filled
      .split('\n')
      .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
      // A line that is only a label left without its value («الخدمة:») is noise on a phone, so it goes with the value.
      .filter((line) => line && !/^[^:]{1,20}:$/.test(line))
      .join('\n')
  );
}

/** A message is only useful if the clinic can match it to a booking: a confirmation needs the reference. */
export function whatsappTemplateProblem(key: WhatsappMessageKey, template: string): string | null {
  const text = template.trim();
  if (!text) return 'الرسالة فاضية. اكتب نص أو ارجع للافتراضي.';
  if (text.length > 900) return 'الرسالة طويلة. خليها أقل من ٩٠٠ حرف عشان توصل كرسالة واحدة.';
  if (
    (key === 'bookingConfirm' || key === 'bookingShare' || key === 'deskConfirm' || key === 'deskReminder') &&
    !text.includes('{reference}')
  ) {
    return 'لازم يكون فيها {reference}، وإلا العيادة مش هتعرف الرسالة بتاعة أنهي حجز.';
  }
  return null;
}

/** WhatsApp wants the number as digits only, country code first, with no plus and no spaces. */
export function whatsappDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** Egyptian numbers arrive local (01004419520) and international (+20 10 04419520); both must dial the same chat. */
export function whatsappInternational(phone: string): string {
  const digits = whatsappDigits(phone);
  if (digits.startsWith('0020')) return digits.slice(2);
  if (digits.startsWith('20')) return digits;
  if (digits.startsWith('0')) return `20${digits.slice(1)}`;
  return digits;
}

/** A mobile in local form: the only kind of number WhatsApp itself can open a chat with. */
export const isEgyptianMobile = (phone: string): boolean =>
  /^01[0125]\d{8}$/.test(phone.replace(/\D/g, '').replace(/^0020/, '0').replace(/^20/, '0'));

/**
 * The number the clinic's WhatsApp buttons open, from the branch's own record — and only that number.
 *
 * There is no guess: a branch shows a WhatsApp button only when it named the number to open. Falling back to the phone
 * on the record looked helpful and was not: a landline is a valid phone number and an impossible WhatsApp chat, so a
 * patient pressed a button that could not work. A number that is not one WhatsApp can open is refused here rather than
 * drawn as a button, and the panel says why in words the clinic can act on.
 *
 * An Egyptian landline (20 + an area code) never passes. An Egyptian mobile does, in either form the clinic types. A
 * number with a country code other than Egypt is taken as given: a clinic outside Egypt is a real future, and nothing
 * here can know its mobile ranges.
 */
export function resolveWhatsappNumber(input: { whatsappNumber?: string | null; whatsappEnabled?: boolean | null }): string | null {
  if (input.whatsappEnabled === false) return null;
  const typed = (input.whatsappNumber ?? '').trim();
  if (!typed) return null;
  if (whatsappNumberProblem(typed)) return null;
  return whatsappInternational(typed);
}

/**
 * Why a number cannot open a WhatsApp chat, in the clinic's words — or null when it can.
 *
 * The panel shows this beside the field, so a clinic that typed its landline is told what to type instead of saving a
 * button that does nothing.
 */
export function whatsappNumberProblem(value: string): string | null {
  const typed = (value ?? '').trim();
  if (!typed) return null;
  if (!/^[0-9+ ]{6,20}$/.test(typed)) return 'الرقم لازم يكون أرقام بس، من غير حروف.';
  const digits = whatsappInternational(typed);
  if (digits.startsWith('20')) {
    // Egyptian: only a mobile can open a WhatsApp chat. «20 1[0125]» and eight more digits is a mobile; anything else
    // under Egypt's country code is a landline or a short code, and neither can be messaged.
    if (!/^201[0125]\d{8}$/.test(digits)) return 'ده رقم أرضي. واتساب بيفتح على أرقام الموبايل بس (010، 011، 012، 015).';
    return null;
  }
  if (digits.length >= 10) return null;
  return 'الرقم قصير. اكتبه كامل مع كود الدولة، أو كموبايل مصري زي 01012345678.';
}

/** The link that opens WhatsApp on this number with the words already typed. */
export function whatsappLink(number: string, message: string): string {
  const digits = whatsappInternational(number);
  const text = message.trim();
  return text ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : `https://wa.me/${digits}`;
}

/**
 * The five texts a clinic copies into WhatsApp Business once and then reuses.
 *
 * WhatsApp Business' own greeting, away message, quick replies and templates are typed by hand in the app; these are
 * the words to type, already carrying the clinic's name, address, hours and booking link. Nothing here sends
 * anything, and nothing here needs a Business account: a clinic that keeps the normal WhatsApp can paste them too.
 */
export type ClinicWhatsappTextKey = 'welcome' | 'away' | 'quickReply' | 'confirm' | 'reminder';

export type ClinicWhatsappText = {
  key: ClinicWhatsappTextKey;
  labelAr: string;
  /** Where in WhatsApp Business this text goes, in the words the app uses. */
  whereAr: string;
  template: string;
};

export const CLINIC_WHATSAPP_TEXT_DEFAULTS: readonly ClinicWhatsappText[] = [
  {
    key: 'welcome',
    labelAr: 'رسالة الترحيب',
    whereAr: 'إعدادات النشاط ← رسالة الترحيب (Greeting message)',
    template: [
      'أهلاً بيك في {clinic} 👋',
      'العنوان: {address}',
      'المواعيد: {hours}',
      'عشان نحجزلك، ابعتلنا اسمك واليوم اللي يناسبك، أو احجز من ميعاد: {link}',
    ].join('\n'),
  },
  {
    key: 'away',
    labelAr: 'رسالة خارج المواعيد',
    whereAr: 'إعدادات النشاط ← الرسالة خارج أوقات العمل (Away message)',
    template: [
      'شكرًا لرسالتك. إحنا برّه العيادة دلوقتي، وهنرد عليك أول ما نفتح.',
      'مواعيد العمل: {hours}',
      'وتقدر تحجز في أي وقت من هنا: {link}',
    ].join('\n'),
  },
  {
    key: 'quickReply',
    labelAr: 'رد سريع',
    whereAr: 'الردود السريعة (Quick replies) ← إنشاء رد جديد',
    template: [
      'السلام عليكم، {clinic} معاك.',
      'للحجز ابعت: الاسم + اليوم اللي يناسبك.',
      'مواعيد العمل: {hours}',
      'أو احجز بنفسك من ميعاد: {link}',
    ].join('\n'),
  },
  {
    key: 'confirm',
    labelAr: 'تأكيد موعد',
    whereAr: 'رسالة جاهزة تبعتها بعد ما تثبّت الميعاد',
    template: ['حجزك في {clinic} اتأكد ✅', 'رقم الحجز: {reference}', 'الميعاد: {when}', 'العنوان: {address}', 'للاستفسار: {phone}'].join(
      '\n',
    ),
  },
  {
    key: 'reminder',
    labelAr: 'تذكير قبل الميعاد',
    whereAr: 'رسالة جاهزة تبعتها قبل الميعاد بيوم',
    template: ['تذكير بميعادك في {clinic} بكرة.', 'رقم الحجز: {reference}', 'الميعاد: {when}', 'للاستفسار: {phone}'].join('\n'),
  },
];

/** The holes the five texts fill, with the words the panel shows beside the copy button. */
export const CLINIC_WHATSAPP_TEXT_TOKENS: readonly { token: string; labelAr: string }[] = [
  { token: '{clinic}', labelAr: 'اسم المكان' },
  { token: '{address}', labelAr: 'العنوان' },
  { token: '{hours}', labelAr: 'مواعيد العمل' },
  { token: '{phone}', labelAr: 'التليفون' },
  { token: '{link}', labelAr: 'لينك صفحة المكان على ميعاد' },
  { token: '{reference}', labelAr: 'رقم الحجز' },
  { token: '{when}', labelAr: 'الميعاد' },
];
