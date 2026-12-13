/**
 * The home page's own copy and layout, as the owner approved it.
 *
 * Nothing here is a guess about the design: every string is the wording in the proposal he signed off, and every
 * section key is one of the sections in it. The panel starts from these values, and a settings row that is missing or
 * half-filled falls back to them, so the page renders the approved design on a fresh database and after a rollback
 * instead of failing because a field was never saved.
 */

/** The one row. A fixed id means there is never a second set of home page settings to wonder about. */
export const HOMEPAGE_ID = 'home';

/**
 * The body sections, in the order the proposal puts them. The header and the search hero are not in this list: the
 * headline belongs to the page and the search box is how the page works, so neither is something to switch off.
 */
export const SECTION_KEYS = ['stats', 'specialties', 'openNow', 'banner', 'offers', 'steps', 'widget', 'partner', 'faq'] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export const SECTION_LABELS: Record<SectionKey, string> = {
  stats: 'الأرقام الحقيقية',
  specialties: 'التخصصات',
  openNow: 'مفتوح الآن',
  banner: 'المساحة الإعلانية',
  offers: 'العروض المميزة',
  steps: 'الحجز في ثلاث خطوات',
  widget: 'اعرف دورك',
  partner: 'للعيادات والمعامل',
  faq: 'الأسئلة الشائعة',
};

/** The kinds of place the directory holds, so the panel offers real choices and «مفتوح الآن» filters on real values. */
export const PLACE_KINDS = ['CLINIC', 'DOCTOR', 'LAB', 'RADIOLOGY', 'PHARMACY', 'OPTICS', 'HOSPITAL', 'FAMILY_HEALTH_UNIT', 'MEDICAL_SUPPLIES'] as const;

export type HomepageSection = {
  key: SectionKey;
  enabled: boolean;
  /** How many cards or links this section may show. */
  limit: number;
  /** «مفتوح الآن»: the fewest cards before the section hides itself instead of looking thin. */
  minCards?: number;
  /** «الأرقام الحقيقية»: the fewest confirmed bookings a month before the booking figure may appear at all. */
  minBookings?: number;
  /** «مفتوح الآن»: how many hours ahead «تفتح لاحقًا» looks when nothing is open now. */
  laterHours?: number;
  /** «مفتوح الآن»: which kinds of place may enter it. */
  kinds?: string[];
  /** «الحجز في ثلاث خطوات»: the three lines, in order. */
  steps?: string[];
  /** «اعرف دورك» and «للعيادات»: the words on the card. */
  titleAr?: string;
  sublineAr?: string;
  buttonAr?: string;
  href?: string;
};

export const DEFAULT_HEADLINE = 'وقتك محفوظ ودورك معروف';

export const DEFAULT_SUBLINE = 'دليل مطوبس الطبي: مواعيد العمل، وأرقام التواصل، والمواعيد المتاحة للحجز، دون إنشاء حساب.';

/** Three examples of what a visitor can type, which is what the box is for. Not a sentence about the site. */
export const DEFAULT_SEARCH_PLACEHOLDER = 'أسنان، معمل تحاليل، صيدلية';

/** Where the numbers came from, under the strip. The page never shows a figure without saying what it counts. */
export const DEFAULT_TRUST_LINE = 'الأرقام محسوبة من بيانات الدليل وقت فتح الصفحة.';

/** The footer's one line of transparency, in the proposal's own words. */
export const DEFAULT_RANKING_NOTE =
  'المواضع المدفوعة تُعلَّم بكلمة «إعلان» أو «مميز». الترتيب بعد المواضع المعلَّمة يعتمد على اكتمال البيانات ونشاط الحجز، لا على الدفع.';

export const DEFAULT_CHIPS: Array<{ label: string; href: string }> = [
  { label: 'مفتوح الآن', href: '#open-now' },
  { label: 'أشعة', href: '/search?q=أشعة' },
  { label: 'معامل التحاليل', href: '/search?q=معامل التحاليل' },
];

export const DEFAULT_SECTIONS: HomepageSection[] = [
  { key: 'stats', enabled: true, limit: 3, minBookings: 5 },
  { key: 'specialties', enabled: true, limit: 12 },
  {
    key: 'openNow', enabled: true, limit: 4, minCards: 1, laterHours: 6,
    kinds: ['CLINIC', 'LAB', 'PHARMACY', 'OPTICS', 'RADIOLOGY', 'HOSPITAL', 'FAMILY_HEALTH_UNIT'],
  },
  { key: 'banner', enabled: true, limit: 1 },
  { key: 'offers', enabled: true, limit: 3 },
  {
    key: 'steps', enabled: true, limit: 3,
    steps: [
      '«ابحث»: اكتب التخصص أو اسم المنشأة أو نوع التحليل، أو اختر التخصص من القائمة.',
      '«اختر الموعد»: المواعيد المتاحة تظهر مباشرة، وبعض المنشآت ترسل طلب حجز تؤكده خلال ساعات العمل.',
      '«احجز دون إنشاء حساب»: تحصل على رقم حجز ورمز متابعة، وتتابع حالة الحجز من صفحة المتابعة.',
    ],
  },
  {
    key: 'widget', enabled: true, limit: 1,
    titleAr: 'اعرف دورك',
    sublineAr: 'أدخل رقم الحجز ورمز المتابعة لمعرفة ترتيبك في قائمة اليوم والوقت المتوقع لوصول دورك.',
    buttonAr: 'اعرض الدور',
    href: '/manage-booking',
  },
  {
    key: 'partner', enabled: true, limit: 1,
    titleAr: 'أضف منشأتك إلى الدليل',
    sublineAr: 'التسجيل مجاني. تراجع الإدارة كل طلب قبل النشر، وتُدار المواعيد والحجوزات من شاشة موظفين واحدة.',
    buttonAr: 'تقديم طلب',
    href: '/register-clinic',
  },
  { key: 'faq', enabled: true, limit: 5 },
];

/** The five questions the proposal keeps, in its own words. */
export const DEFAULT_FAQS: Array<{ q: string; a: string }> = [
  { q: 'هل يلزم حساب للحجز؟', a: 'لا. الحجز برقم موبايلك فقط، وتأخذ رقم حجز ورمز متابعة بعد الحجز.' },
  { q: 'هل الحجز مؤكد فورًا؟', a: 'إذا كانت المنشأة تؤكد الحجز مباشرة يتأكد فورًا. وإذا كانت تراجع الطلبات، ترسل لك المنشأة التأكيد وتظهر حالة الحجز في صفحة المتابعة.' },
  { q: 'كيف ألغي الحجز؟', a: 'من صفحة إدارة الحجز، برقم الحجز ورمز المتابعة. الإلغاء يظهر للمنشأة في الحال ويحرر الموعد لغيره.' },
  { q: 'ما البيانات المحفوظة عني؟', a: 'الاسم ورقم الموبايل ووقت الحجز، ولا شيء غير ذلك. لا تُعرض بياناتك لأي جهة غير المنشأة التي حجزت فيها.' },
  { q: 'هل يشمل الدليل القرى؟', a: 'نعم. الدليل يغطي مطوبس وقراها، وكل مكان مكتوب عليه قريته أو شارعه.' },
];

/** A chip is a link the owner writes, so only a site path or an https address is accepted. */
export function isSafeHref(value: string): boolean {
  const href = value.trim();
  if (!href) return false;
  if (href.startsWith('#')) return true;
  if (href.startsWith('/') && !href.startsWith('//')) return true;
  return /^https:\/\/[^\s]+$/i.test(href);
}
