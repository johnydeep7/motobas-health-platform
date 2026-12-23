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
export const SECTION_KEYS = [
  'blocks',
  'featured',
  'specialties',
  'slots',
  'widget',
  'openNow',
  'banner',
  'offers',
  'stats',
  'steps',
  'partner',
  'faq',
] as const;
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
export const PLACE_KINDS = [
  'CLINIC',
  'DOCTOR',
  'LAB',
  'RADIOLOGY',
  'PHARMACY',
  'OPTICS',
  'HOSPITAL',
  'FAMILY_HEALTH_UNIT',
  'MEDICAL_SUPPLIES',
] as const;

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

/**
 * A quick word under the search box.
 *
 * It used to be a label and a ready-made address, which is why nobody could say what the four words belonged to: two of
 * them were anchors into this page and two were searches, and the panel could not tell them apart. The words now say
 * what they are, so the panel offers real choices and the page knows where each one lands.
 */
export type QuickChipKind = 'section' | 'search' | 'link';

export type QuickChip = {
  label: string;
  kind: QuickChipKind;
  /** The section's own anchor, the words to search for, or the address a plain link opens. */
  target: string;
  /** Off keeps the word in the panel without drawing it on the page, so hiding one is not the same as losing it. */
  enabled: boolean;
};

/**
 * The parts of the home page a quick word may jump to: the `id` each section already carries. A chip lands on the
 * section itself, and the panel offers this list instead of asking the owner to remember an anchor.
 */
export const CHIP_SECTIONS = [
  'today-slots',
  'open-now',
  'specialties',
  'featured',
  'home-best',
  'offers',
  'steps',
  'partner',
  'faq',
] as const;
export type ChipSection = (typeof CHIP_SECTIONS)[number];

/** How many quick words the panel may hold. Four was the old ceiling and it was the reason a word had to be deleted to try another. */
export const MAX_CHIPS = 8;

/** The address a chip opens. One function decides, so the page, the panel and the API cannot disagree. */
export function chipHref(chip: Pick<QuickChip, 'kind' | 'target'>): string {
  if (chip.kind === 'section') return `#${chip.target}`;
  if (chip.kind === 'search') return `/search?q=${encodeURIComponent(chip.target)}`;
  return chip.target;
}

const chipLabel = (value: unknown): string =>
  String(value ?? '')
    .trim()
    .slice(0, 40);

/**
 * One stored chip, read back in the current shape.
 *
 * Rows written before the panel knew the difference carry a label and an address: an anchor becomes a section, a search
 * address becomes the words it searched for, and anything else stays a plain link. So the four words that were live
 * before this change read exactly as they did, and the page draws the same links until he edits them.
 */
export function normalizeChip(value: unknown): QuickChip | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const label = chipLabel(row.label);
  if (!label) return null;
  const enabled = row.enabled !== false;
  const kind = typeof row.kind === 'string' ? row.kind : '';
  const target = String(row.target ?? '').trim();
  if (kind === 'section') {
    return (CHIP_SECTIONS as readonly string[]).includes(target) ? { label, kind: 'section', target, enabled } : null;
  }
  if (kind === 'search') return target ? { label, kind: 'search', target: target.slice(0, 60), enabled } : null;
  if (kind === 'link') return isSafeHref(target) ? { label, kind: 'link', target, enabled } : null;
  return chipFromHref(label, String(row.href ?? '').trim(), enabled);
}

/** A row from the older panel: the address it stored is turned back into a section, a search or a link. */
function chipFromHref(label: string, href: string, enabled: boolean): QuickChip | null {
  if (!isSafeHref(href)) return null;
  if (href.startsWith('#')) {
    const anchor = href.slice(1);
    if ((CHIP_SECTIONS as readonly string[]).includes(anchor)) return { label, kind: 'section', target: anchor, enabled };
    return { label, kind: 'link', target: href, enabled };
  }
  const search = /^\/search\?(?:[^#]*&)?q=([^&#]*)/.exec(href);
  if (search) {
    try {
      const words = decodeURIComponent(search[1]).trim();
      if (words) return { label, kind: 'search', target: words, enabled };
    } catch {
      // A malformed escape is not a search anybody can read, so the address is kept as the link it is.
    }
  }
  return { label, kind: 'link', target: href, enabled };
}

/**
 * The quick words the page opens with: the answer for right now first, then the two commonest searches.
 *
 * These are the four that were live before he could arrange them, in the same order and pointing at the same places, so
 * the page is unchanged until he edits it in the panel.
 */
export const DEFAULT_CHIPS: QuickChip[] = [
  { label: 'مواعيد النهاردة', kind: 'section', target: 'today-slots', enabled: true },
  { label: 'مفتوح الآن', kind: 'section', target: 'open-now', enabled: true },
  { label: 'أسنان', kind: 'search', target: 'أسنان', enabled: true },
  { label: 'معامل التحاليل', kind: 'search', target: 'معامل التحاليل', enabled: true },
];

export const DEFAULT_SECTIONS: HomepageSection[] = [
  {
    key: 'widget',
    enabled: true,
    limit: 1,
    titleAr: 'عندك حجز؟',
    sublineAr: 'اكتب رقم الحجز ورمز الإدارة، وشوف ترتيبك في قائمة اليوم والوقت المتوقع لدورك.',
    hintAr:
      'الرقم والرمز تجدهما في صفحة تأكيد الحجز التي تظهر بعد إتمام الحجز، ورقم الحجز يبدأ بـ MTB-. ورمز الإدارة يثبت أن الحجز لك، فلا يكفي الرقم وحده لفتح حجز شخص آخر.',
    buttonAr: 'اعرض الدور',
    href: '/manage-booking',
  },
  // The order he settled: the managed blocks, then المتميزين, then the sections, then the nearest appointment card.
  { key: 'blocks', enabled: true, limit: 0 },
  { key: 'featured', enabled: true, limit: 6 },
  { key: 'specialties', enabled: true, limit: 0 },
  { key: 'slots', enabled: true, limit: 3, horizonHours: 72 },
  {
    key: 'openNow',
    enabled: true,
    limit: 4,
    minCards: 1,
    laterHours: 6,
    kinds: ['CLINIC', 'LAB', 'PHARMACY', 'OPTICS', 'RADIOLOGY', 'HOSPITAL', 'FAMILY_HEALTH_UNIT'],
  },
  { key: 'banner', enabled: true, limit: 1 },
  { key: 'offers', enabled: true, limit: 3 },
  // The booking figure starts hidden: on 18 December 2026 the count was test bookings made by review agents, and a
  // public page must not advertise activity that is not real. The four directory figures are unaffected by this switch.
  { key: 'stats', enabled: true, limit: 4, minBookings: 5, showBookings: false, tiles: DEFAULT_TILES.map((tile) => ({ ...tile })) },
  {
    key: 'steps',
    enabled: true,
    limit: 3,
    steps: [
      '«ابحث»: اكتب التخصص أو اسم المنشأة أو نوع التحليل، أو اختر التخصص من القائمة.',
      '«اختر الموعد»: المواعيد المتاحة تظهر في الرئيسية وفي صفحة كل عيادة، وبعض العيادات تراجع الطلب وتؤكده خلال ساعات العمل.',
      '«احجز دون إنشاء حساب»: تحصل على رقم حجز ورمز متابعة، وتتابع حالة الحجز وترتيبك من صفحة المتابعة.',
    ],
  },
  {
    key: 'partner',
    enabled: true,
    limit: 1,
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
  {
    q: 'هل الحجز مؤكد فورًا؟',
    a: 'إذا كانت المنشأة تؤكد الحجز مباشرة يتأكد فورًا. وإذا كانت تراجع الطلبات، ترسل لك المنشأة التأكيد وتظهر حالة الحجز في صفحة المتابعة.',
  },
  { q: 'كيف ألغي الحجز؟', a: 'من صفحة إدارة الحجز، برقم الحجز ورمز الإدارة. الإلغاء يظهر للمنشأة في الحال ويحرر الموعد لغيره.' },
  {
    q: 'ما البيانات المحفوظة عني؟',
    a: 'الاسم ورقم الموبايل ووقت الحجز، ولا شيء غير ذلك. لا تُعرض بياناتك لأي جهة غير المنشأة التي حجزت فيها.',
  },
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
