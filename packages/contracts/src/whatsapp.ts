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

/** The four messages the site and the panel open WhatsApp with. */
export type WhatsappMessageKey = 'clinicIntro' | 'bookingConfirm' | 'deskConfirm' | 'deskReminder';

export const WHATSAPP_MESSAGE_KEYS: readonly WhatsappMessageKey[] = ['clinicIntro', 'bookingConfirm', 'deskConfirm', 'deskReminder'];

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
  if ((key === 'bookingConfirm' || key === 'deskConfirm' || key === 'deskReminder') && !text.includes('{reference}')) {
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
 * The number the clinic's WhatsApp buttons open, from the branch's own record.
 *
 * A branch can name the number it uses for WhatsApp; when it does not, its published phone is used if it is a mobile,
 * because that is the number the clinic already answers. A landline never becomes a WhatsApp link: the chat would not
 * open, and a button that cannot work is worse than no button. A branch that switched WhatsApp off has none at all.
 */
export function resolveWhatsappNumber(input: {
  whatsappNumber?: string | null;
  whatsappEnabled?: boolean | null;
  phone?: string | null;
}): string | null {
  if (input.whatsappEnabled === false) return null;
  const explicit = (input.whatsappNumber ?? '').trim();
  if (explicit) {
    const digits = whatsappInternational(explicit);
    // Anything with a country code is taken as given: a clinic outside Egypt is a real future, and its number is valid
    // as long as it is digits. A local number that is not a mobile cannot open a chat, so it is not offered.
    if (
      digits.length >= 10 &&
      (explicit.trim().startsWith('+') ||
        explicit.trim().startsWith('00') ||
        isEgyptianMobile(explicit) ||
        !explicit.trim().startsWith('0'))
    ) {
      return digits;
    }
    return null;
  }
  const phone = (input.phone ?? '').trim();
  if (phone && isEgyptianMobile(phone)) return whatsappInternational(phone);
  return null;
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
