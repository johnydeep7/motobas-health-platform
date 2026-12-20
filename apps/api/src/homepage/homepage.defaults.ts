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
 * The body sections, in the order the approved page puts them: the answer to «عندك حجز؟» first, then the real
 * appointments, then what is open now, then the numbers. A section key is also the word the panel uses for it, so
 * adding one here is what makes it editable.
 */
export const SECTION_KEYS = ['blocks', 'featured', 'specialties', 'slots', 'widget', 'openNow', 'banner', 'offers', 'stats', 'steps', 'partner', 'faq'] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export const SECTION_LABELS: Record<SectionKey, string> = {
  blocks: 'الأفضل وآراء العملاء',
  featured: 'المتميزين',
  widget: 'عندك حجز؟',
  slots: 'مواعيد متاحة النهاردة',
  openNow: 'مفتوح الآن',
  banner: 'المساحة الإعلانية',
  offers: 'العروض المميزة',
  stats: 'الأرقام الحقيقية',
  specialties: 'التخصصات',
  steps: 'الحجز في ثلاث خطوات',
  partner: 'للعيادات والمعامل',
  faq: 'الأسئلة الشائعة',
};

/** The kinds of place the directory holds, so the panel offers real choices and «مفتوح الآن» filters on real values. */
export const PLACE_KINDS = ['CLINIC', 'DOCTOR', 'LAB', 'RADIOLOGY', 'PHARMACY', 'OPTICS', 'HOSPITAL', 'FAMILY_HEALTH_UNIT', 'MEDICAL_SUPPLIES'] as const;

/**
 * The four figures the strip may show, each one counted from the directory at the moment the page is built. There is
 * deliberately no «برقم هاتف منشور» tile: a count of the places that lack a phone is a gap dressed as a number.
 */
export const STAT_TILE_KEYS = ['places', 'villages', 'hours', 'bookable'] as const;
export type StatTileKey = (typeof STAT_TILE_KEYS)[number];

export const STAT_TILE_LABELS: Record<StatTileKey, string> = {
  places: 'مكانًا في الدليل',
  villages: 'قرية ومنطقة',
  hours: 'مكانًا بمواعيد عمل منشورة',
  bookable: 'عيادات بمواعيد حجز أونلاين',
};

export type StatTile = { key: StatTileKey; enabled: boolean; labelAr?: string };

/** Every tile is on unless the owner switches it off; a tile whose figure is zero is dropped by the page anyway. */
export const DEFAULT_TILES: StatTile[] = STAT_TILE_KEYS.map((key) => ({ key, enabled: true }));

export type HomepageSection = {
  key: SectionKey;
  enabled: boolean;
  /** How many cards or links this section may show. */
  limit: number;
  /** «مفتوح الآن»: the fewest cards before the section hides itself instead of looking thin. */
  minCards?: number;
  /** «الأرقام الحقيقية»: the fewest confirmed bookings a month before the booking figure may appear at all. */
  minBookings?: number;
  /**
   * «الأرقام الحقيقية»: whether the confirmed-bookings line shows at all. It is the one figure on the strip that can be
   * made untrue by the platform's own test bookings, so it has its own switch and starts off; the owner turns it on
   * from «الرئيسية» once the bookings behind it are real.
   */
  showBookings?: boolean;
  /** «مفتوح الآن»: how many hours ahead «تفتح لاحقًا» looks when nothing is open now. */
  laterHours?: number;
  /** «مفتوح الآن»: which kinds of place may enter it. */
  kinds?: string[];
  /** «مواعيد متاحة النهاردة»: how many hours ahead the next free appointment may be. */
  horizonHours?: number;
  /** «الأرقام الحقيقية»: which tiles show, and the words on each one. */
  tiles?: StatTile[];
  /** «الأسئلة الشائعة»: the questions and their answers, written in the panel. */
  faqs?: Array<{ q: string; a: string }>;
  /** «الحجز في ثلاث خطوات»: the three lines, in order. */
  steps?: string[];
  /** «عندك حجز؟» and «للعيادات»: the words on the card. */
  titleAr?: string;
  sublineAr?: string;
  /** «عندك حجز؟»: the line under the subline that says where the booking number and the code come from. */
  hintAr?: string;
  buttonAr?: string;
  href?: string;
};

/**
 * The four lines above the search field, in the order he set on 20 December 2026: the slogan first and biggest, because
 * it is the one thing a visitor should read, then the promise it makes, then the greeting the app opens with, then the
 * directory line as the smallest of the four. The city is not in the slogan and does not need to be: it is in the
 * directory line, the note under the search box, the page title, the description and the structured data.
 */
export const DEFAULT_HEADLINE = 'من البيت للعيادة على ميعاد';

/** The promise under the slogan. The brand tagline lives in the header, so this line says what the page itself offers. */
export const DEFAULT_SUBLINE = 'وقتك محفوظ ودورك معروف';

/** The greeting he chose for the app, mirrored here word for word. Clearing it in the panel removes it from the page. */
export const DEFAULT_GREETING = 'كن حامدا فقد سمع الله لمن حمده';

/** The directory line, the smallest of the four: it says what the page is before the field asks for a search. */
export const DEFAULT_KICKER = 'دليل مطوبس الطبي';

/** Three examples of what a visitor can type, which is what the box is for. Not a sentence about the site. */
export const DEFAULT_SEARCH_PLACEHOLDER = 'أسنان، معمل تحاليل، صيدلية';

/** Where the numbers came from, under the strip. The page never shows a figure without saying what it counts. */
export const DEFAULT_TRUST_LINE = 'الأرقام محسوبة من بيانات الدليل وقت فتح الصفحة، والخانة اللي عددها صفر مش بتتعرض.';

/** The footer's one line of transparency, in the proposal's own words. */
export const DEFAULT_RANKING_NOTE =
  'المواضع المدفوعة تُعلَّم بكلمة «إعلان» أو «مميز». الترتيب بعد المواضع المعلَّمة يعتمد على اكتمال البيانات ونشاط الحجز، لا على الدفع.';

/** The quick words under the box: the answer for right now first, then the two commonest searches. */
export const DEFAULT_CHIPS: Array<{ label: string; href: string }> = [
  { label: 'مواعيد النهاردة', href: '#today-slots' },
  { label: 'مفتوح الآن', href: '#open-now' },
  { label: 'أسنان', href: '/search?q=أسنان' },
  { label: 'معامل التحاليل', href: '/search?q=معامل التحاليل' },
];

export const DEFAULT_SECTIONS: HomepageSection[] = [
  {
    key: 'widget', enabled: true, limit: 1,
    titleAr: 'عندك حجز؟',
    sublineAr: 'اكتب رقم الحجز ورمز الإدارة، وشوف ترتيبك في قائمة اليوم والوقت المتوقع لدورك.',
    hintAr: 'الرقم والرمز تجدهما في صفحة تأكيد الحجز التي تظهر بعد إتمام الحجز، ورقم الحجز يبدأ بـ MTB-. ورمز الإدارة يثبت أن الحجز لك، فلا يكفي الرقم وحده لفتح حجز شخص آخر.',
    buttonAr: 'اعرض الدور',
    href: '/manage-booking',
  },
  // The order he settled: the managed blocks, then المتميزين, then the sections, then the nearest appointment card.
  { key: 'blocks', enabled: true, limit: 0 },
  { key: 'featured', enabled: true, limit: 6 },
  { key: 'specialties', enabled: true, limit: 0 },
  { key: 'slots', enabled: true, limit: 3, horizonHours: 72 },
  {
    key: 'openNow', enabled: true, limit: 4, minCards: 1, laterHours: 6,
    kinds: ['CLINIC', 'LAB', 'PHARMACY', 'OPTICS', 'RADIOLOGY', 'HOSPITAL', 'FAMILY_HEALTH_UNIT'],
  },
  { key: 'banner', enabled: true, limit: 1 },
  { key: 'offers', enabled: true, limit: 3 },
  // The booking figure starts hidden: on 18 December 2026 the count was test bookings made by review agents, and a
  // public page must not advertise activity that is not real. The four directory figures are unaffected by this switch.
  { key: 'stats', enabled: true, limit: 4, minBookings: 5, showBookings: false, tiles: DEFAULT_TILES.map((tile) => ({ ...tile })) },
  {
    key: 'steps', enabled: true, limit: 3,
    steps: [
      '«ابحث»: اكتب التخصص أو اسم المنشأة أو نوع التحليل، أو اختر التخصص من القائمة.',
      '«اختر الموعد»: المواعيد المتاحة تظهر في الرئيسية وفي صفحة كل عيادة، وبعض العيادات تراجع الطلب وتؤكده خلال ساعات العمل.',
      '«احجز دون إنشاء حساب»: تحصل على رقم حجز ورمز متابعة، وتتابع حالة الحجز وترتيبك من صفحة المتابعة.',
    ],
  },
  {
    key: 'partner', enabled: true, limit: 1,
    titleAr: 'أضف منشأتك إلى الدليل',
    sublineAr: 'التسجيل مجاني. تراجع الإدارة كل طلب قبل النشر، وتُدار المواعيد والحجوزات من شاشة موظفين واحدة.',
    buttonAr: 'تقديم طلب',
    href: '/register-clinic',
  },
  { key: 'faq', enabled: true, limit: 6, faqs: [] },
];

/**
 * The questions the page answers, in the proposal's own words. The last one is the honesty the page owes a visitor:
 * the times on it are counted at load, while the opening hours are only as fresh as the last time a place sent them.
 */
export const DEFAULT_FAQS: Array<{ q: string; a: string }> = [
  { q: 'هل يلزم حساب للحجز؟', a: 'لا. الحجز برقم موبايلك فقط، وتأخذ رقم حجز ورمز متابعة بعد الحجز.' },
  { q: 'هل الحجز مؤكد فورًا؟', a: 'إذا كانت المنشأة تؤكد الحجز مباشرة يتأكد فورًا. وإذا كانت تراجع الطلبات، ترسل لك المنشأة التأكيد وتظهر حالة الحجز في صفحة المتابعة.' },
  { q: 'كيف ألغي الحجز؟', a: 'من صفحة إدارة الحجز، برقم الحجز ورمز الإدارة. الإلغاء يظهر للمنشأة في الحال ويحرر الموعد لغيره.' },
  { q: 'ما البيانات المحفوظة عني؟', a: 'الاسم ورقم الموبايل ووقت الحجز، ولا شيء غير ذلك. لا تُعرض بياناتك لأي جهة غير المنشأة التي حجزت فيها.' },
  { q: 'هل يشمل الدليل القرى؟', a: 'نعم. الدليل يغطي مطوبس وقراها، وكل مكان مكتوب عليه قريته أو شارعه.' },
  {
    q: 'المواعيد دي محدَّثة إمتى؟',
    a: 'المواعيد المتاحة تُحسب لحظة فتح الصفحة من جدول كل عيادة، فأول ما حد يحجز موعدًا يختفي من هنا. أما مواعيد العمل نفسها فتُحدَّث لما المكان يبعتها، واللي مش منشور بنكتب عليه «مش معروف» بدل ما نخمّنه.',
  },
];

/** A chip is a link the owner writes, so only a site path or an https address is accepted. */
export function isSafeHref(value: string): boolean {
  const href = value.trim();
  if (!href) return false;
  if (href.startsWith('#')) return true;
  if (href.startsWith('/') && !href.startsWith('//')) return true;
  return /^https:\/\/[^\s]+$/i.test(href);
}
