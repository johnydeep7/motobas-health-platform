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
  laterHours?: number;
  kinds?: string[];
  steps?: string[];
  titleAr?: string;
  sublineAr?: string;
  buttonAr?: string;
  href?: string;
};

export type HomepageSettings = {
  headlineAr: string;
  sublineAr: string;
  searchPlaceholderAr: string;
  quickChips: Array<{ label: string; href: string }>;
  sections: HomepageSection[];
  trustLineAr: string;
  rankingNoteAr: string;
};

export type HomepageStats = {
  places: number;
  villages: number;
  phones: number;
  bookingsThisMonth: number | null;
  minBookings: number;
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

export type HomepagePayload = {
  settings: HomepageSettings;
  stats: HomepageStats;
  specialities: Array<{ key: string; nameAr: string; count: number; href: string }>;
  openNow: { mode: 'OPEN' | 'LATER' | 'NONE'; publishedHours: number; items: OpenNowCard[] };
  offers: OfferCard[];
  faqs: Array<{ q: string; a: string }>;
};

/** The approved wording. Used only when the API cannot answer, so the page keeps its own headline through an outage. */
export const FALLBACK_HOMEPAGE: HomepagePayload = {
  settings: {
    headlineAr: 'وقتك محفوظ ودورك معروف',
    sublineAr: 'دليل مطوبس الطبي: مواعيد العمل، وأرقام التواصل، والمواعيد المتاحة للحجز، دون إنشاء حساب.',
    searchPlaceholderAr: 'أسنان، معمل تحاليل، صيدلية',
    quickChips: [
      { label: 'مفتوح الآن', href: '#open-now' },
      { label: 'أشعة', href: '/search?q=أشعة' },
      { label: 'معامل التحاليل', href: '/search?q=معامل التحاليل' },
    ],
    sections: [
      { key: 'stats', enabled: true, limit: 3, minBookings: 5 },
      { key: 'specialties', enabled: true, limit: 12 },
      { key: 'openNow', enabled: true, limit: 4, minCards: 1, laterHours: 6 },
      { key: 'banner', enabled: true, limit: 1 },
      { key: 'offers', enabled: true, limit: 3 },
      { key: 'steps', enabled: true, limit: 3 },
      { key: 'widget', enabled: true, limit: 1 },
      { key: 'partner', enabled: true, limit: 1 },
      { key: 'faq', enabled: true, limit: 5 },
    ],
    trustLineAr: 'الأرقام محسوبة من بيانات الدليل وقت فتح الصفحة.',
    rankingNoteAr: 'المواضع المدفوعة تُعلَّم بكلمة «إعلان» أو «مميز». الترتيب بعد المواضع المعلَّمة يعتمد على اكتمال البيانات ونشاط الحجز، لا على الدفع.',
  },
  stats: { places: 0, villages: 0, phones: 0, bookingsThisMonth: null, minBookings: 5 },
  specialities: [],
  openNow: { mode: 'NONE', publishedHours: 0, items: [] },
  offers: [],
  faqs: [
    { q: 'هل يلزم حساب للحجز؟', a: 'لا. الحجز برقم موبايلك فقط، وتأخذ رقم حجز ورمز متابعة بعد الحجز.' },
    { q: 'هل الحجز مؤكد فورًا؟', a: 'إذا كانت المنشأة تؤكد الحجز مباشرة يتأكد فورًا. وإذا كانت تراجع الطلبات، ترسل لك المنشأة التأكيد وتظهر حالة الحجز في صفحة المتابعة.' },
    { q: 'كيف ألغي الحجز؟', a: 'من صفحة إدارة الحجز، برقم الحجز ورمز المتابعة. الإلغاء يظهر للمنشأة في الحال ويحرر الموعد لغيره.' },
    { q: 'ما البيانات المحفوظة عني؟', a: 'الاسم ورقم الموبايل ووقت الحجز، ولا شيء غير ذلك. لا تُعرض بياناتك لأي جهة غير المنشأة التي حجزت فيها.' },
    { q: 'هل يشمل الدليل القرى؟', a: 'نعم. الدليل يغطي مطوبس وقراها، وكل مكان مكتوب عليه قريته أو شارعه.' },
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
        headlineAr: str(settings.headlineAr, FALLBACK_HOMEPAGE.settings.headlineAr),
        sublineAr: str(settings.sublineAr, FALLBACK_HOMEPAGE.settings.sublineAr),
        searchPlaceholderAr: str(settings.searchPlaceholderAr, FALLBACK_HOMEPAGE.settings.searchPlaceholderAr),
        quickChips: Array.isArray(settings.quickChips) && settings.quickChips.length ? settings.quickChips : FALLBACK_HOMEPAGE.settings.quickChips,
        sections,
        trustLineAr: str(settings.trustLineAr, FALLBACK_HOMEPAGE.settings.trustLineAr),
        rankingNoteAr: str(settings.rankingNoteAr, FALLBACK_HOMEPAGE.settings.rankingNoteAr),
      },
      stats: { ...FALLBACK_HOMEPAGE.stats, ...(data.stats ?? {}) },
      specialities: Array.isArray(data.specialities) ? data.specialities : [],
      openNow: data.openNow && Array.isArray(data.openNow.items) ? data.openNow : FALLBACK_HOMEPAGE.openNow,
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
