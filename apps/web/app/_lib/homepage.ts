import { apiBase } from './api-base';

/**
 * The home page's copy, layout and numbers, as the owner set them in the panel and the API composed them.
 *
 * The page does not hold its own figures: the API counts them from the directory and the bookings at the moment the
 * page is built, and this file only reads the answer. What it does hold is the fallback, which is the copy the owner
 * approved, so a page still renders with its real headline and sections during an API outage instead of collapsing.
 */
export type HomepageSection = {
  key: string;
  enabled: boolean;
  limit: number;
  minCards?: number;
  minBookings?: number;
  /** «الأرقام الحقيقية»: whether the confirmed-bookings line shows. Off until the owner turns it on from the panel. */
  showBookings?: boolean;
  laterHours?: number;
  horizonHours?: number;
  kinds?: string[];
  tiles?: Array<{ key: string; enabled: boolean; labelAr?: string }>;
  faqs?: Array<{ q: string; a: string }>;
  steps?: string[];
  titleAr?: string;
  sublineAr?: string;
  /** «عندك حجز؟»: the line under the subline that says where the booking number and the code come from. */
  hintAr?: string;
  buttonAr?: string;
  href?: string;
};

export type HomepageSettings = {
  greetingAr: string;
  headlineAr: string;
  sublineAr: string;
  /** The directory line «دليل مطوبس الطبي»: the fourth and smallest of the four lines above the field. */
  kickerAr: string;
  searchPlaceholderAr: string;
  quickChips: Array<{ label: string; href: string }>;
  sections: HomepageSection[];
  trustLineAr: string;
  rankingNoteAr: string;
};

/** One figure in the strip, counted and worded by the API: the page draws what it is given. */
export type StatTile = { key: string; labelAr: string; value: number };

export type HomepageStats = {
  places: number;
  villages: number;
  phones: number;
  publishedHours: number;
  bookableClinics: number;
  bookingsThisMonth: number | null;
  minBookings: number;
  tiles: StatTile[];
};

export type OpenNowCard = {
  id: string; nameAr: string; specialtyAr: string; villageNameAr: string; kind: string; clock: string;
  /** The published number, so «اتصل» is a real call. Null when the place never published one. */
  phone: string | null;
};

export type OfferCard = {
  id: string; titleAr: string; details: string | null; placeName: string; kind: string; villageNameAr: string;
  priceBefore: number | null; priceAfter: number | null; endsOn: string; href: string;
};

/** One free appointment, with the service it belongs to: booking needs both. */
export type SlotTime = { slotId: string; serviceId: string; startsAt: string };

/** One clinic with something free to book, and the soonest times it has for that same service. */
export type SlotCard = {
  branchId: string; nameAr: string; kind: string; villageNameAr: string;
  serviceName: string; durationMinutes: number | null; price: number | null; currency: string;
  bookingMode: 'DIRECT' | 'REQUEST';
  times: SlotTime[];
  href: string;
};

export type HomepageSlots = { mode: 'OPEN' | 'NONE'; horizonHours: number; today: boolean; items: SlotCard[] };

export type HomepagePayload = {
  settings: HomepageSettings;
  stats: HomepageStats;
  specialities: Array<{ key: string; nameAr: string; count: number; kind?: string; href: string }>;
  /** «المتميزين»: the places he marked, in his order, with «مميز» on the paid ones. */
  featured: FeaturedCard[];
  /** The managed blocks above everything: «الأفضل» and what customers said. */
  blocks: HomeBlocks;
  openNow: { mode: 'OPEN' | 'LATER' | 'NONE'; publishedHours: number; items: OpenNowCard[] };
  slots: HomepageSlots;
  offers: OfferCard[];
  faqs: Array<{ q: string; a: string }>;
};

/** The approved wording. Used only when the API cannot answer, so the page keeps its own headline through an outage. */
export const FALLBACK_HOMEPAGE: HomepagePayload = {
  settings: {
    greetingAr: 'كن حامدا فقد سمع الله لمن حمده',
    headlineAr: 'من البيت للعيادة على ميعاد',
    sublineAr: 'وقتك محفوظ ودورك معروف',
    kickerAr: 'دليل مطوبس الطبي',
    searchPlaceholderAr: 'أسنان، معمل تحاليل، صيدلية',
    quickChips: [
      { label: 'مواعيد النهاردة', href: '#today-slots' },
      { label: 'مفتوح الآن', href: '#open-now' },
      { label: 'أسنان', href: '/search?q=أسنان' },
      { label: 'معامل التحاليل', href: '/search?q=معامل التحاليل' },
    ],
    sections: [
      { key: 'blocks', enabled: true, limit: 0 },
      { key: 'featured', enabled: true, limit: 6 },
      { key: 'specialties', enabled: true, limit: 0 },
      { key: 'widget', enabled: true, limit: 1 },
      { key: 'slots', enabled: true, limit: 3, horizonHours: 72 },
      { key: 'openNow', enabled: true, limit: 4, minCards: 1, laterHours: 6 },
      { key: 'banner', enabled: true, limit: 1 },
      { key: 'offers', enabled: true, limit: 3 },
      { key: 'stats', enabled: true, limit: 4, minBookings: 5, showBookings: false },
      { key: 'steps', enabled: true, limit: 3 },
      { key: 'partner', enabled: true, limit: 1 },
      { key: 'faq', enabled: true, limit: 6 },
    ],
    trustLineAr: 'الأرقام محسوبة من بيانات الدليل وقت فتح الصفحة، والخانة اللي عددها صفر مش بتتعرض.',
    rankingNoteAr: 'المواضع المدفوعة تُعلَّم بكلمة «إعلان» أو «مميز». الترتيب بعد المواضع المعلَّمة يعتمد على اكتمال البيانات ونشاط الحجز، لا على الدفع.',
  },
  stats: { places: 0, villages: 0, phones: 0, publishedHours: 0, bookableClinics: 0, bookingsThisMonth: null, minBookings: 5, tiles: [] },
  specialities: [],
  featured: [],
  blocks: { highlights: [], testimonials: [] },
  openNow: { mode: 'NONE', publishedHours: 0, items: [] },
  slots: { mode: 'NONE', horizonHours: 72, today: false, items: [] },
  offers: [],
  faqs: [
    { q: 'هل يلزم حساب للحجز؟', a: 'لا. الحجز برقم موبايلك فقط، وتأخذ رقم حجز ورمز متابعة بعد الحجز.' },
    { q: 'هل الحجز مؤكد فورًا؟', a: 'إذا كانت المنشأة تؤكد الحجز مباشرة يتأكد فورًا. وإذا كانت تراجع الطلبات، ترسل لك المنشأة التأكيد وتظهر حالة الحجز في صفحة المتابعة.' },
    { q: 'كيف ألغي الحجز؟', a: 'من صفحة إدارة الحجز، برقم الحجز ورمز الإدارة. الإلغاء يظهر للمنشأة في الحال ويحرر الموعد لغيره.' },
    { q: 'ما البيانات المحفوظة عني؟', a: 'الاسم ورقم الموبايل ووقت الحجز، ولا شيء غير ذلك. لا تُعرض بياناتك لأي جهة غير المنشأة التي حجزت فيها.' },
    { q: 'هل يشمل الدليل القرى؟', a: 'نعم. الدليل يغطي مطوبس وقراها، وكل مكان مكتوب عليه قريته أو شارعه.' },
    {
      q: 'المواعيد دي محدَّثة إمتى؟',
      a: 'المواعيد المتاحة تُحسب لحظة فتح الصفحة من جدول كل عيادة، فأول ما حد يحجز موعدًا يختفي من هنا. أما مواعيد العمل نفسها فتُحدَّث لما المكان يبعتها، واللي مش منشور بنكتب عليه «مش معروف» بدل ما نخمّنه.',
    },
  ],
};

const str = (value: unknown, fallback: string) => (typeof value === 'string' && value.trim() ? value.trim() : fallback);

/** Reads the composed page. A failed read returns the approved copy and no figures, which the page renders as "no section". */
export async function getHomepage(): Promise<HomepagePayload> {
  try {
    // A minute: short enough that a place he adds shows up while he is still looking, long enough to spare the API.
    const response = await fetch(`${apiBase}/public/homepage`, { next: { revalidate: 60 } });
    if (!response.ok) return FALLBACK_HOMEPAGE;
    const data = (await response.json()) as Partial<HomepagePayload>;
    const settings = (data.settings ?? {}) as Partial<HomepageSettings>;
    const sections = Array.isArray(settings.sections) && settings.sections.length ? settings.sections : FALLBACK_HOMEPAGE.settings.sections;
    return {
      settings: {
        // A greeting he cleared stays cleared; only a setting that was never saved falls back to the approved line.
        greetingAr: typeof settings.greetingAr === 'string' ? settings.greetingAr : FALLBACK_HOMEPAGE.settings.greetingAr,
        headlineAr: str(settings.headlineAr, FALLBACK_HOMEPAGE.settings.headlineAr),
        sublineAr: str(settings.sublineAr, FALLBACK_HOMEPAGE.settings.sublineAr),
        kickerAr: str(settings.kickerAr, FALLBACK_HOMEPAGE.settings.kickerAr),
        searchPlaceholderAr: str(settings.searchPlaceholderAr, FALLBACK_HOMEPAGE.settings.searchPlaceholderAr),
        quickChips: Array.isArray(settings.quickChips) && settings.quickChips.length ? settings.quickChips : FALLBACK_HOMEPAGE.settings.quickChips,
        sections,
        trustLineAr: str(settings.trustLineAr, FALLBACK_HOMEPAGE.settings.trustLineAr),
        rankingNoteAr: str(settings.rankingNoteAr, FALLBACK_HOMEPAGE.settings.rankingNoteAr),
      },
      stats: { ...FALLBACK_HOMEPAGE.stats, ...(data.stats ?? {}) },
      specialities: Array.isArray(data.specialities) ? data.specialities : [],
      featured: Array.isArray(data.featured) ? data.featured : [],
      blocks: data.blocks && Array.isArray(data.blocks.highlights) && Array.isArray(data.blocks.testimonials)
        ? data.blocks
        : { highlights: [], testimonials: [] },
      openNow: data.openNow && Array.isArray(data.openNow.items) ? data.openNow : FALLBACK_HOMEPAGE.openNow,
      slots: data.slots && Array.isArray(data.slots.items) ? data.slots : FALLBACK_HOMEPAGE.slots,
      offers: Array.isArray(data.offers) ? data.offers : [],
      faqs: Array.isArray(data.faqs) && data.faqs.length ? data.faqs : FALLBACK_HOMEPAGE.faqs,
    };
  } catch {
    return FALLBACK_HOMEPAGE;
  }
}

/** The section as the owner arranged it, or the approved default when the key is missing. */
export function sectionOf(page: HomepagePayload, key: string): HomepageSection {
  return page.settings.sections.find((s) => s.key === key)
    ?? FALLBACK_HOMEPAGE.settings.sections.find((s) => s.key === key)
    ?? { key, enabled: false, limit: 0 };
}

/** «الأفضل» and what customers said, from the same rows the app reads. Empty lists draw nothing at all. */
export type FeaturedCard = { id: string; nameAr: string; kind: string; specialtyAr: string; villageNameAr: string; href: string; labelAr: string | null };

export type HomeBlocks = {
  highlights: Array<{ id: string; titleAr: string; bodyAr: string | null; imageUrl: string | null; linkUrl: string | null; paidLabelAr: string | null }>;
  testimonials: Array<{ id: string; nameAr: string; quoteAr: string; sourceAr: string | null; rating: number | null }>;
};

export async function getHomeBlocks(): Promise<HomeBlocks> {
  try {
    const response = await fetch(`${apiBase}/public/home/blocks`, { cache: 'no-store' });
    if (!response.ok) return { highlights: [], testimonials: [] };
    const data = (await response.json()) as Partial<HomeBlocks>;
    return { highlights: data.highlights ?? [], testimonials: data.testimonials ?? [] };
  } catch { return { highlights: [], testimonials: [] }; }
}
